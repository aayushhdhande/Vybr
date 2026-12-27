use std::sync::{
    atomic::{AtomicU64, Ordering},
    Mutex,
};

use futures_util::{SinkExt, StreamExt};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};
use tokio::{
    net::{TcpListener, TcpStream},
    sync::{broadcast, mpsc},
};
use tokio_tungstenite::{accept_async, tungstenite::Message};

const WS_BIND_ADDR: &str = "127.0.0.1:47291";
const EVENT_CONNECTION: &str = "vybr:connection";
const EVENT_PLAYBACK: &str = "vybr:playback";

fn default_playback_rate() -> f64 {
    1.0
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WsPlaybackPayload {
    pub video_id: Option<String>,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub artist: String,
    #[serde(default)]
    pub album: Option<String>,
    pub artwork_url: Option<String>,
    #[serde(default)]
    pub current_time: f64,
    #[serde(default)]
    pub duration: f64,
    #[serde(default)]
    pub is_playing: bool,
    #[serde(default = "default_playback_rate")]
    pub playback_rate: f64,
    #[serde(default)]
    pub sent_at: u64,
    #[serde(default)]
    pub is_video_mode: Option<bool>,
    #[serde(default)]
    pub first_vocal_sec: Option<f64>,
}

#[derive(Debug, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
enum IncomingMessage {
    Ping,
    Idle,
    Playback { payload: WsPlaybackPayload },
}

pub struct WsBridgeState {
    active_conn_id: AtomicU64,
    status: Mutex<String>,
    last_playback: Mutex<Option<WsPlaybackPayload>>,
    active_tx: Mutex<Option<mpsc::UnboundedSender<String>>>,
    relay_tx: broadcast::Sender<String>,
}

impl Default for WsBridgeState {
    fn default() -> Self {
        let (relay_tx, _) = broadcast::channel(64);
        Self {
            active_conn_id: AtomicU64::new(0),
            status: Mutex::new("disconnected".to_string()),
            last_playback: Mutex::new(None),
            active_tx: Mutex::new(None),
            relay_tx,
        }
    }
}

impl WsBridgeState {
    pub fn subscribe_relay(&self) -> broadcast::Receiver<String> {
        self.relay_tx.subscribe()
    }

    pub fn snapshot(&self) -> (String, Option<WsPlaybackPayload>) {
        let status = lock_unpoisoned(&self.status).clone();
        let playback = lock_unpoisoned(&self.last_playback).clone();
        (status, playback)
    }

    pub fn send_command_value(&self, cmd: &serde_json::Value) -> Result<(), String> {
        let serialized =
            serde_json::to_string(cmd).map_err(|err| format!("Invalid command payload: {err}"))?;

        let active_tx = lock_unpoisoned(&self.active_tx);
        match active_tx.as_ref() {
            Some(tx) => tx
                .send(serialized)
                .map_err(|_| "WebSocket client is disconnected".to_string()),
            None => Err("No Brave extension connected".to_string()),
        }
    }

    fn broadcast_connection(&self, status: &str) {
        let _ = self.relay_tx.send(
            serde_json::json!({
                "type": "connection",
                "status": status,
            })
            .to_string(),
        );
    }

    fn broadcast_playback(&self, payload: &WsPlaybackPayload) {
        if let Ok(json) = serde_json::to_string(&serde_json::json!({
            "type": "playback",
            "payload": payload,
        })) {
            let _ = self.relay_tx.send(json);
        }
    }
}

fn lock_unpoisoned<'a, T>(mutex: &'a Mutex<T>) -> std::sync::MutexGuard<'a, T> {
    mutex.lock().unwrap_or_else(|e| e.into_inner())
}

pub fn start_server(app_handle: AppHandle) {
    tauri::async_runtime::spawn(async move {
        let listener = match TcpListener::bind(WS_BIND_ADDR).await {
            Ok(listener) => listener,
            Err(err) => {
                eprintln!("[vybr-ws] Failed to bind WebSocket server on {WS_BIND_ADDR}: {err}");
                return;
            }
        };

        println!("[vybr-ws] Listening on ws://{WS_BIND_ADDR}");

        loop {
            match listener.accept().await {
                Ok((stream, _addr)) => {
                    let handle = app_handle.clone();
                    tauri::async_runtime::spawn(handle_connection(handle, stream));
                }
                Err(err) => {
                    eprintln!("[vybr-ws] Accept error: {err}");
                }
            }
        }
    });
}

async fn handle_connection(app_handle: AppHandle, stream: TcpStream) {
    let ws_stream = match accept_async(stream).await {
        Ok(ws) => ws,
        Err(err) => {
            eprintln!("[vybr-ws] WebSocket handshake failed: {err}");
            return;
        }
    };

    let state = app_handle.state::<WsBridgeState>();
    let my_conn_id = state.active_conn_id.fetch_add(1, Ordering::SeqCst) + 1;
    let (tx, mut rx) = mpsc::unbounded_channel::<String>();

    {
        let mut active_tx = lock_unpoisoned(&state.active_tx);
        *active_tx = Some(tx.clone());
    }
    {
        let mut status = lock_unpoisoned(&state.status);
        *status = "connected_idle".to_string();
    }
    {
        let mut last_playback = lock_unpoisoned(&state.last_playback);
        *last_playback = None;
    }
    let _ = app_handle.emit(EVENT_CONNECTION, "connected_idle");
    state.broadcast_connection("connected_idle");

    let (mut ws_sender, mut ws_receiver) = ws_stream.split();
    let writer_task = tauri::async_runtime::spawn(async move {
        while let Some(msg) = rx.recv().await {
            if ws_sender.send(Message::Text(msg.into())).await.is_err() {
                break;
            }
        }
    });

    while let Some(msg_result) = ws_receiver.next().await {
        let msg = match msg_result {
            Ok(msg) => msg,
            Err(_) => break,
        };

        match msg {
            Message::Text(text) => {
                let parsed: IncomingMessage = match serde_json::from_str(&text) {
                    Ok(parsed) => parsed,
                    Err(err) => {
                        eprintln!("[vybr-ws] Ignoring invalid message: {err}");
                        continue;
                    }
                };

                match parsed {
                    IncomingMessage::Ping => {
                        let _ = tx.send(r#"{"type":"pong"}"#.to_string());
                    }
                    IncomingMessage::Idle => {
                        if state.active_conn_id.load(Ordering::SeqCst) != my_conn_id {
                            continue;
                        }
                        {
                            let mut last_playback = lock_unpoisoned(&state.last_playback);
                            *last_playback = None;
                        }
                        let mut status = lock_unpoisoned(&state.status);
                        *status = "connected_idle".to_string();
                        drop(status);
                        let _ = app_handle.emit(EVENT_CONNECTION, "connected_idle");
                        state.broadcast_connection("connected_idle");
                    }
                    IncomingMessage::Playback { payload } => {
                        if state.active_conn_id.load(Ordering::SeqCst) != my_conn_id {
                            continue;
                        }
                        {
                            let mut last_playback = lock_unpoisoned(&state.last_playback);
                            *last_playback = Some(payload.clone());
                        }
                        let status_changed = {
                            let mut status = lock_unpoisoned(&state.status);
                            if *status != "active" {
                                *status = "active".to_string();
                                true
                            } else {
                                false
                            }
                        };
                        if status_changed {
                            let _ = app_handle.emit(EVENT_CONNECTION, "active");
                            state.broadcast_connection("active");
                        }
                        let _ = app_handle.emit(EVENT_PLAYBACK, &payload);
                        state.broadcast_playback(&payload);
                    }
                }
            }
            Message::Close(_) => break,
            Message::Ping(_) | Message::Pong(_) | Message::Binary(_) | Message::Frame(_) => {}
        }
    }

    drop(tx);
    writer_task.abort();

    if state.active_conn_id.load(Ordering::SeqCst) == my_conn_id {
        {
            let mut active_tx = lock_unpoisoned(&state.active_tx);
            *active_tx = None;
        }
        {
            let mut status = lock_unpoisoned(&state.status);
            *status = "disconnected".to_string();
        }
        let _ = app_handle.emit(EVENT_CONNECTION, "disconnected");
        state.broadcast_connection("disconnected");
    }
}

#[tauri::command]
pub fn send_ws_command(
    cmd: serde_json::Value,
    state: tauri::State<'_, WsBridgeState>,
) -> Result<(), String> {
    state.send_command_value(&cmd)
}

#[tauri::command]
pub fn get_sync_snapshot(
    state: tauri::State<'_, WsBridgeState>,
) -> Result<serde_json::Value, String> {
    let status = lock_unpoisoned(&state.status).clone();
    let playback = lock_unpoisoned(&state.last_playback).clone();

    Ok(serde_json::json!({
        "connectionStatus": status,
        "playback": playback,
    }))
}
