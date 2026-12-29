use std::{
    collections::HashMap,
    net::UdpSocket,
    path::{Component, Path, PathBuf},
    process::{Command, Stdio},
    sync::{
        atomic::{AtomicBool, AtomicUsize, Ordering},
        Mutex,
    },
};

use base64::{engine::general_purpose::STANDARD, Engine as _};
use futures_util::{SinkExt, StreamExt};
use serde::Serialize;
use tauri::{
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, Runtime,
};
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::{TcpListener, TcpStream},
    sync::watch,
};
use tokio_tungstenite::{
    tungstenite::{protocol::Role, Message},
    WebSocketStream,
};

use crate::{net_fetch, ws_server::WsBridgeState};

pub const DEFAULT_LAN_PORT: u16 = 47292;
const PORT_FALLBACK_RANGE: u16 = 10;
const MAX_HTTP_HEADER_BYTES: usize = 32 * 1024;
const EVENT_LAN_STATUS: &str = "vybr:lan-status";
const WS_GUID: &str = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

const MENU_URL_ID: &str = "tray_lan_url";
const MENU_OPEN_STATUS_ID: &str = "tray_open_status";
const MENU_SHOW_BOTH_ID: &str = "tray_show_both";
const MENU_TOGGLE_SERVER_ID: &str = "tray_toggle_server";
const MENU_QUIT_ID: &str = "tray_quit";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LanStatus {
    pub running: bool,
    pub lan_ip: String,
    pub port: u16,
    pub url: String,
    pub connected_clients: usize,
    pub host_render_enabled: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LanStartResult {
    pub url: String,
    pub lan_ip: String,
    pub port: u16,
}

struct RunningServer {
    lan_ip: String,
    port: u16,
    url: String,
    shutdown_tx: watch::Sender<bool>,
}

struct TrayHandles {
    url_item: MenuItem<tauri::Wry>,
    show_both_item: CheckMenuItem<tauri::Wry>,
    toggle_item: MenuItem<tauri::Wry>,
}

pub struct LanHostState {
    server: Mutex<Option<RunningServer>>,
    connected_clients: AtomicUsize,
    /// Strict session-only flag. ALWAYS defaults to false on launch, server start, and hide-to-tray.
    host_render_enabled: AtomicBool,
    tray: Mutex<Option<TrayHandles>>,
}

impl Default for LanHostState {
    fn default() -> Self {
        Self {
            server: Mutex::new(None),
            connected_clients: AtomicUsize::new(0),
            host_render_enabled: AtomicBool::new(false),
            tray: Mutex::new(None),
        }
    }
}

fn lock_unpoisoned<'a, T>(mutex: &'a Mutex<T>) -> std::sync::MutexGuard<'a, T> {
    mutex.lock().unwrap_or_else(|e| e.into_inner())
}

impl LanHostState {
    pub fn is_running(&self) -> bool {
        lock_unpoisoned(&self.server).is_some()
    }

    pub fn current_status(&self) -> LanStatus {
        let srv = lock_unpoisoned(&self.server);
        let clients = self.connected_clients.load(Ordering::SeqCst);
        let host_render = self.host_render_enabled.load(Ordering::SeqCst);
        match srv.as_ref() {
            Some(s) => LanStatus {
                running: true,
                lan_ip: s.lan_ip.clone(),
                port: s.port,
                url: s.url.clone(),
                connected_clients: clients,
                host_render_enabled: host_render,
            },
            None => LanStatus {
                running: false,
                lan_ip: String::new(),
                port: DEFAULT_LAN_PORT,
                url: String::new(),
                connected_clients: 0,
                host_render_enabled: true,
            },
        }
    }

    pub fn emit_and_sync_tray(&self, app: &AppHandle) {
        let status = self.current_status();
        let _ = app.emit(EVENT_LAN_STATUS, &status);

        let tray = lock_unpoisoned(&self.tray);
        if let Some(handles) = tray.as_ref() {
            if status.running {
                let _ = handles
                    .url_item
                    .set_text(format!("LAN Host: {} (copy)", status.url));
                let _ = handles.url_item.set_enabled(true);
                let _ = handles.toggle_item.set_text("Stop LAN Host");
                let _ = handles.show_both_item.set_enabled(true);
                let _ = handles
                    .show_both_item
                    .set_checked(status.host_render_enabled);
            } else {
                let _ = handles.url_item.set_text("LAN Host: Off");
                let _ = handles.url_item.set_enabled(false);
                let _ = handles.toggle_item.set_text("Start LAN Host");
                let _ = handles.show_both_item.set_enabled(false);
                let _ = handles.show_both_item.set_checked(false);
            }
        }
    }

    pub fn reset_host_render_to_false(&self, app: &AppHandle) {
        self.host_render_enabled.store(false, Ordering::SeqCst);
        self.emit_and_sync_tray(app);
    }
}

pub fn hide_window_for_tray(app: &AppHandle) {
    let state = app.state::<LanHostState>();
    if state.is_running() {
        state.host_render_enabled.store(false, Ordering::SeqCst);
        state.emit_and_sync_tray(app);
    }
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.hide();
    }
}

fn show_main_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.show();
        let _ = win.unminimize();
        let _ = win.set_focus();
    }
}

fn copy_text_to_clipboard(text: &str) {
    #[cfg(target_os = "windows")]
    {
        if let Ok(mut child) = Command::new("clip")
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
        {
            if let Some(mut stdin) = child.stdin.take() {
                use std::io::Write;
                let _ = stdin.write_all(text.as_bytes());
            }
            let _ = child.wait();
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = text;
    }
}

pub fn setup_tray(app: &AppHandle) -> tauri::Result<()> {
    let url_item = MenuItem::with_id(app, MENU_URL_ID, "LAN Host: Off", false, None::<&str>)?;
    let open_status_item = MenuItem::with_id(
        app,
        MENU_OPEN_STATUS_ID,
        "Open Window (Status Only)",
        true,
        None::<&str>,
    )?;
    let show_both_item = CheckMenuItem::with_id(
        app,
        MENU_SHOW_BOTH_ID,
        "Show Lyrics on Both Devices",
        false,
        false, // ALWAYS unchecked on launch
        None::<&str>,
    )?;
    let sep1 = PredefinedMenuItem::separator(app)?;
    let toggle_item =
        MenuItem::with_id(app, MENU_TOGGLE_SERVER_ID, "Start LAN Host", true, None::<&str>)?;
    let sep2 = PredefinedMenuItem::separator(app)?;
    let quit_item = MenuItem::with_id(app, MENU_QUIT_ID, "Quit Vybr", true, None::<&str>)?;

    let menu = Menu::with_items(
        app,
        &[
            &url_item,
            &open_status_item,
            &show_both_item,
            &sep1,
            &toggle_item,
            &sep2,
            &quit_item,
        ],
    )?;

    {
        let state = app.state::<LanHostState>();
        let mut tray = lock_unpoisoned(&state.tray);
        *tray = Some(TrayHandles {
            url_item: url_item.clone(),
            show_both_item: show_both_item.clone(),
            toggle_item: toggle_item.clone(),
        });
    }

    let mut builder = TrayIconBuilder::with_id("vybr-tray")
        .menu(&menu)
        .tooltip("Vybr")
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            MENU_URL_ID => {
                let state = app.state::<LanHostState>();
                let status = state.current_status();
                if status.running && !status.url.is_empty() {
                    copy_text_to_clipboard(&status.url);
                }
            }
            MENU_OPEN_STATUS_ID => {
                let state = app.state::<LanHostState>();
                if state.is_running() {
                    state.host_render_enabled.store(false, Ordering::SeqCst);
                    state.emit_and_sync_tray(app);
                }
                show_main_window(app);
            }
            MENU_SHOW_BOTH_ID => {
                let state = app.state::<LanHostState>();
                if !state.is_running() {
                    return;
                }
                let next = !state.host_render_enabled.load(Ordering::SeqCst);
                state.host_render_enabled.store(next, Ordering::SeqCst);
                state.emit_and_sync_tray(app);
                if next {
                    show_main_window(app);
                }
            }
            MENU_TOGGLE_SERVER_ID => {
                let app_clone = app.clone();
                let is_running = app.state::<LanHostState>().is_running();
                tauri::async_runtime::spawn(async move {
                    if is_running {
                        let _ = stop_lan_server_inner(&app_clone);
                        show_main_window(&app_clone);
                    } else {
                        let _ = start_lan_server_inner(&app_clone).await;
                    }
                });
            }
            MENU_QUIT_ID => {
                let _ = stop_lan_server_inner(app);
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let app = tray.app_handle();
                show_main_window(app);
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    builder.build(app)?;
    Ok(())
}

fn detect_lan_ip() -> String {
    if let Ok(socket) = UdpSocket::bind("0.0.0.0:0") {
        if socket.connect("8.8.8.8:80").is_ok() {
            if let Ok(addr) = socket.local_addr() {
                let ip = addr.ip();
                if ip.is_ipv4() && !ip.is_unspecified() && !ip.is_loopback() {
                    return ip.to_string();
                }
            }
        }
    }
    "127.0.0.1".to_string()
}

fn resolve_dist_dir<R: Runtime>(app: &AppHandle<R>) -> Option<PathBuf> {
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(exe_dir) = exe_path.parent() {
            #[cfg(target_os = "macos")]
            {
                // Inside Vybr.app/Contents/MacOS/Vybr -> ../Resources/dist
                candidates.push(exe_dir.join("..").join("Resources").join("dist"));
            }
            candidates.push(exe_dir.join("dist"));
        }
    }
    if let Ok(res_dir) = app.path().resource_dir() {
        candidates.push(res_dir.join("_up_").join("dist"));
        candidates.push(res_dir.join("dist"));
        candidates.push(res_dir);
    }
    #[cfg(debug_assertions)]
    {
        candidates.push(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..").join("dist"));
        candidates.push(PathBuf::from("../dist"));
    }
    candidates.push(PathBuf::from("./dist"));

    for dir in candidates {
        if dir.join("index.html").is_file() {
            return dir.canonicalize().ok().or(Some(dir));
        }
    }
    None
}

async fn bind_lan_listener() -> Result<(TcpListener, u16), String> {
    for offset in 0..=PORT_FALLBACK_RANGE {
        let port = DEFAULT_LAN_PORT + offset;
        let addr = format!("0.0.0.0:{port}");
        if let Ok(listener) = TcpListener::bind(&addr).await {
            return Ok((listener, port));
        }
    }
    Err(format!(
        "Could not bind LAN server on ports {DEFAULT_LAN_PORT}..={}",
        DEFAULT_LAN_PORT + PORT_FALLBACK_RANGE
    ))
}

async fn start_lan_server_inner(app: &AppHandle) -> Result<LanStartResult, String> {
    let state = app.state::<LanHostState>();
    if let Some(existing) = lock_unpoisoned(&state.server).as_ref() {
        state.host_render_enabled.store(false, Ordering::SeqCst);
        state.emit_and_sync_tray(app);
        hide_window_for_tray(app);
        return Ok(LanStartResult {
            url: existing.url.clone(),
            lan_ip: existing.lan_ip.clone(),
            port: existing.port,
        });
    }

    let (listener, port) = bind_lan_listener().await?;
    let lan_ip = detect_lan_ip();
    let url = format!("http://{lan_ip}:{port}");
    let dist_dir = resolve_dist_dir(app);
    let (shutdown_tx, mut shutdown_rx) = watch::channel(false);

    {
        let mut srv = lock_unpoisoned(&state.server);
        *srv = Some(RunningServer {
            lan_ip: lan_ip.clone(),
            port,
            url: url.clone(),
            shutdown_tx,
        });
    }

    // Strict per-visit default: NEVER render locally on server start.
    state.host_render_enabled.store(false, Ordering::SeqCst);
    state.connected_clients.store(0, Ordering::SeqCst);
    state.emit_and_sync_tray(app);
    hide_window_for_tray(app);

    let app_handle = app.clone();
    println!("[vybr-lan] Hosting Vybr at {url} (dist: {:?})", dist_dir);

    tauri::async_runtime::spawn(async move {
        loop {
            tokio::select! {
                _ = shutdown_rx.changed() => {
                    if *shutdown_rx.borrow() {
                        break;
                    }
                }
                accept_res = listener.accept() => {
                    match accept_res {
                        Ok((stream, _peer)) => {
                            let h = app_handle.clone();
                            let d = dist_dir.clone();
                            let rx = shutdown_rx.clone();
                            tauri::async_runtime::spawn(async move {
                                handle_http_or_ws(h, stream, d, rx).await;
                            });
                        }
                        Err(err) => {
                            eprintln!("[vybr-lan] Accept error: {err}");
                        }
                    }
                }
            }
        }
        println!("[vybr-lan] LAN server stopped cleanly.");
    });

    Ok(LanStartResult { url, lan_ip, port })
}

fn stop_lan_server_inner(app: &AppHandle) -> Result<(), String> {
    let state = app.state::<LanHostState>();
    let prev = lock_unpoisoned(&state.server).take();
    if let Some(srv) = prev {
        let _ = srv.shutdown_tx.send(true);
    }
    state.connected_clients.store(0, Ordering::SeqCst);
    state.host_render_enabled.store(true, Ordering::SeqCst);
    state.emit_and_sync_tray(app);
    Ok(())
}

#[tauri::command]
pub async fn start_lan_server(app: AppHandle) -> Result<LanStartResult, String> {
    start_lan_server_inner(&app).await
}

#[tauri::command]
pub fn stop_lan_server(app: AppHandle) -> Result<(), String> {
    stop_lan_server_inner(&app)
}

#[tauri::command]
pub fn get_lan_status(state: tauri::State<'_, LanHostState>) -> LanStatus {
    state.current_status()
}

#[tauri::command]
pub fn set_host_render_enabled(
    enabled: bool,
    app: AppHandle,
    state: tauri::State<'_, LanHostState>,
) -> LanStatus {
    state.host_render_enabled.store(enabled, Ordering::SeqCst);
    state.emit_and_sync_tray(&app);
    state.current_status()
}

#[tauri::command]
pub fn hide_to_tray(app: AppHandle) {
    hide_window_for_tray(&app);
}

// ---------------------------------------------------------------------------
// Minimal Zero-Bloat HTTP/1.1 + RFC 6455 WebSocket Server
// ---------------------------------------------------------------------------

async fn handle_http_or_ws(
    app: AppHandle,
    mut stream: TcpStream,
    dist_dir: Option<PathBuf>,
    shutdown_rx: watch::Receiver<bool>,
) {
    let _ = stream.set_nodelay(true);
    let mut read_buf = Vec::with_capacity(4096);
    let mut chunk = [0u8; 4096];

    loop {
        // Wait for next HTTP request headers (10s keep-alive idle timeout)
        let header_end = loop {
            if let Some(pos) = find_double_crlf(&read_buf) {
                break pos;
            }
            if read_buf.len() >= MAX_HTTP_HEADER_BYTES {
                let _ = write_response(&mut stream, "431 Request Header Fields Too Large", "text/plain", b"Headers too large", &[], false).await;
                let _ = stream.shutdown().await;
                return;
            }
            let read_res = tokio::time::timeout(
                std::time::Duration::from_secs(10),
                stream.read(&mut chunk),
            )
            .await;
            match read_res {
                Ok(Ok(0)) | Ok(Err(_)) | Err(_) => {
                    let _ = stream.shutdown().await;
                    return;
                }
                Ok(Ok(n)) => {
                    read_buf.extend_from_slice(&chunk[..n]);
                }
            }
        };

        let header_text = match std::str::from_utf8(&read_buf[..header_end]) {
            Ok(s) => s.to_string(),
            Err(_) => {
                let _ = stream.shutdown().await;
                return;
            }
        };
        read_buf.drain(..header_end);

        let mut lines = header_text.split("\r\n");
        let req_line = match lines.next() {
            Some(l) => l,
            None => {
                let _ = stream.shutdown().await;
                return;
            }
        };
        let mut parts = req_line.split_whitespace();
        let method = parts.next().unwrap_or("");
        let raw_target = parts.next().unwrap_or("/");

        let mut headers = HashMap::<String, String>::new();
        for line in lines {
            if let Some((k, v)) = line.split_once(':') {
                headers.insert(k.trim().to_ascii_lowercase(), v.trim().to_string());
            }
        }

        let keep_alive = headers
            .get("connection")
            .map(|v| !v.eq_ignore_ascii_case("close"))
            .unwrap_or(true);

        let (raw_path, query) = raw_target.split_once('?').unwrap_or((raw_target, ""));

        // 1. WebSocket upgrade: GET /ws
        if raw_path == "/ws"
            && headers
                .get("upgrade")
                .map(|v| v.eq_ignore_ascii_case("websocket"))
                .unwrap_or(false)
        {
            if let Some(ws_key) = headers.get("sec-websocket-key") {
                let accept = compute_ws_accept(ws_key);
                let handshake = format!(
                    "HTTP/1.1 101 Switching Protocols\r\n\
                     Upgrade: websocket\r\n\
                     Connection: Upgrade\r\n\
                     Sec-WebSocket-Accept: {accept}\r\n\r\n"
                );
                if stream.write_all(handshake.as_bytes()).await.is_ok() {
                    let ws_stream = WebSocketStream::from_raw_socket(stream, Role::Server, None).await;
                    handle_lan_ws(app, ws_stream, shutdown_rx).await;
                }
            } else {
                let _ = write_response(&mut stream, "400 Bad Request", "text/plain", b"Missing Sec-WebSocket-Key", &[], false).await;
                let _ = stream.shutdown().await;
            }
            return;
        }

        // 2. CORS preflight for /api/proxy and /api/artwork
        if method == "OPTIONS" && (raw_path == "/api/proxy" || raw_path == "/api/artwork") {
            if write_response(
                &mut stream,
                "204 No Content",
                "text/plain",
                b"",
                &[
                    ("Access-Control-Allow-Origin", "*"),
                    ("Access-Control-Allow-Methods", "GET, OPTIONS"),
                    ("Access-Control-Allow-Headers", "Content-Type"),
                ],
                keep_alive,
            )
            .await
            .is_err()
                || !keep_alive
            {
                let _ = stream.shutdown().await;
                return;
            }
            continue;
        }

        if method != "GET" && method != "HEAD" {
            let _ = write_response(&mut stream, "405 Method Not Allowed", "text/plain", b"Method not allowed", &[], false).await;
            let _ = stream.shutdown().await;
            return;
        }

        // 3. Status endpoint: GET /api/info
        if raw_path == "/api/info" {
            let status = app.state::<LanHostState>().current_status();
            let body = serde_json::json!({
                "running": status.running,
                "lanIp": status.lan_ip,
                "port": status.port,
                "url": status.url,
                "connectedClients": status.connected_clients,
            })
            .to_string();
            if write_response(
                &mut stream,
                "200 OK",
                "application/json; charset=utf-8",
                body.as_bytes(),
                &[("Cache-Control", "no-store"), ("Access-Control-Allow-Origin", "*")],
                keep_alive,
            )
            .await
            .is_err()
                || !keep_alive
            {
                let _ = stream.shutdown().await;
                return;
            }
            continue;
        }

        // 4. Strictly allowlisted lyrics CORS proxy: GET /api/proxy?url=<percent-encoded>
        if raw_path == "/api/proxy" {
            let target_url = parse_query_param(query, "url").unwrap_or_default();
            let send_res = if !net_fetch::is_allowed_lyrics_url(&target_url) {
                write_response(
                    &mut stream,
                    "403 Forbidden",
                    "application/json; charset=utf-8",
                    br#"{"error":"Disallowed lyrics host"}"#,
                    &[("Access-Control-Allow-Origin", "*"), ("Cache-Control", "no-store")],
                    keep_alive,
                )
                .await
            } else {
                match net_fetch::fetch_lyrics_api_inner(&target_url).await {
                    Ok(Some(body)) => {
                        write_response(
                            &mut stream,
                            "200 OK",
                            "text/plain; charset=utf-8",
                            body.as_bytes(),
                            &[("Access-Control-Allow-Origin", "*"), ("Cache-Control", "no-store")],
                            keep_alive,
                        )
                        .await
                    }
                    Ok(None) => {
                        write_response(
                            &mut stream,
                            "404 Not Found",
                            "text/plain; charset=utf-8",
                            b"",
                            &[("Access-Control-Allow-Origin", "*"), ("Cache-Control", "no-store")],
                            keep_alive,
                        )
                        .await
                    }
                    Err(err) => {
                        let body = serde_json::json!({ "error": err }).to_string();
                        write_response(
                            &mut stream,
                            "502 Bad Gateway",
                            "application/json; charset=utf-8",
                            body.as_bytes(),
                            &[("Access-Control-Allow-Origin", "*"), ("Cache-Control", "no-store")],
                            keep_alive,
                        )
                        .await
                    }
                }
            };
            if send_res.is_err() || !keep_alive {
                let _ = stream.shutdown().await;
                return;
            }
            continue;
        }

        // 4B. Strictly allowlisted YouTube Music album-art proxy: GET /api/artwork?url=<percent-encoded>
        if raw_path == "/api/artwork" {
            let target_url = parse_query_param(query, "url").unwrap_or_default();
            let send_res = if !net_fetch::is_allowed_artwork_url(&target_url) {
                write_response(
                    &mut stream,
                    "403 Forbidden",
                    "application/json; charset=utf-8",
                    br#"{"error":"Disallowed artwork host"}"#,
                    &[("Access-Control-Allow-Origin", "*"), ("Cache-Control", "no-store")],
                    keep_alive,
                )
                .await
            } else {
                match net_fetch::fetch_artwork_data_url_inner(&target_url).await {
                    Ok(data_url) => {
                        write_response(
                            &mut stream,
                            "200 OK",
                            "text/plain; charset=utf-8",
                            data_url.as_bytes(),
                            &[("Access-Control-Allow-Origin", "*"), ("Cache-Control", "public, max-age=86400")],
                            keep_alive,
                        )
                        .await
                    }
                    Err(err) => {
                        let body = serde_json::json!({ "error": err }).to_string();
                        write_response(
                            &mut stream,
                            "502 Bad Gateway",
                            "application/json; charset=utf-8",
                            body.as_bytes(),
                            &[("Access-Control-Allow-Origin", "*"), ("Cache-Control", "no-store")],
                            keep_alive,
                        )
                        .await
                    }
                }
            };
            if send_res.is_err() || !keep_alive {
                let _ = stream.shutdown().await;
                return;
            }
            continue;
        }

        // 5. Static Vite dist/ hosting with SPA fallback (CORS-enabled for .woff2 fonts + keep-alive)
        let Some(root) = dist_dir.as_ref() else {
            let msg = b"<!doctype html><html><body style='background:#09090b;color:#eee;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0'><div><h2>Vybr dist/ not found</h2><p>Run <code>npm run build</code> inside <code>vybr-app</code>, then restart LAN Host.</p></div></body></html>";
            let _ = write_response(&mut stream, "503 Service Unavailable", "text/html; charset=utf-8", msg, &[("Cache-Control", "no-store")], false).await;
            let _ = stream.shutdown().await;
            return;
        };

        let decoded_path = percent_decode(raw_path).unwrap_or_else(|| "/".to_string());
        let mut target_file = if decoded_path == "/" || decoded_path.is_empty() {
            root.join("index.html")
        } else {
            let rel = decoded_path.trim_start_matches('/');
            let candidate = root.join(rel);
            if Path::new(rel)
                .components()
                .any(|c| matches!(c, Component::ParentDir | Component::RootDir | Component::Prefix(_)))
            {
                let _ = write_response(&mut stream, "403 Forbidden", "text/plain", b"Forbidden", &[], false).await;
                let _ = stream.shutdown().await;
                return;
            }
            candidate
        };

        let mut is_spa_fallback = false;
        if !target_file.is_file() {
            if raw_path.starts_with("/api/") {
                let _ = write_response(&mut stream, "404 Not Found", "text/plain", b"Not found", &[], keep_alive).await;
                if !keep_alive {
                    let _ = stream.shutdown().await;
                    return;
                }
                continue;
            }
            target_file = root.join("index.html");
            is_spa_fallback = true;
        }

        let canon = match target_file.canonicalize() {
            Ok(p) if p.starts_with(root) => p,
            _ => {
                let _ = write_response(&mut stream, "404 Not Found", "text/plain", b"Not found", &[], keep_alive).await;
                if !keep_alive {
                    let _ = stream.shutdown().await;
                    return;
                }
                continue;
            }
        };

        let bytes = match tokio::fs::read(&canon).await {
            Ok(b) => b,
            Err(_) => {
                let _ = write_response(&mut stream, "404 Not Found", "text/plain", b"Not found", &[], keep_alive).await;
                if !keep_alive {
                    let _ = stream.shutdown().await;
                    return;
                }
                continue;
            }
        };

        let content_type = content_type_for_path(&canon);
        let cache_control = if is_spa_fallback || canon.file_name().and_then(|n| n.to_str()) == Some("index.html") {
            "no-cache"
        } else if raw_path.starts_with("/assets/") {
            "public, max-age=31536000, immutable"
        } else {
            "public, max-age=3600"
        };

        let body = if method == "HEAD" { &[][..] } else { &bytes[..] };
        let send_res = write_response(
            &mut stream,
            "200 OK",
            content_type,
            body,
            &[
                ("Cache-Control", cache_control),
                ("Access-Control-Allow-Origin", "*"),
            ],
            keep_alive,
        )
        .await;
        if send_res.is_err() || !keep_alive {
            let _ = stream.shutdown().await;
            return;
        }
    }
}

async fn handle_lan_ws(
    app: AppHandle,
    ws_stream: WebSocketStream<TcpStream>,
    mut shutdown_rx: watch::Receiver<bool>,
) {
    let lan_state = app.state::<LanHostState>();
    let ws_state = app.state::<WsBridgeState>();

    lan_state.connected_clients.fetch_add(1, Ordering::SeqCst);
    lan_state.emit_and_sync_tray(&app);

    let (mut ws_tx, mut ws_rx) = ws_stream.split();
    let mut relay_rx = ws_state.subscribe_relay();

    // Instant mid-song sync on connect
    let (snap_status, snap_playback) = ws_state.snapshot();
    let conn_msg = serde_json::json!({
        "type": "connection",
        "status": snap_status,
    })
    .to_string();
    let _ = ws_tx.send(Message::Text(conn_msg.into())).await;
    if let Some(playback) = snap_playback {
        if let Ok(pb_msg) = serde_json::to_string(&serde_json::json!({
            "type": "playback",
            "payload": playback,
        })) {
            let _ = ws_tx.send(Message::Text(pb_msg.into())).await;
        }
    }

    loop {
        tokio::select! {
            _ = shutdown_rx.changed() => {
                if *shutdown_rx.borrow() {
                    let _ = ws_tx.send(Message::Close(None)).await;
                    break;
                }
            }
            relay_res = relay_rx.recv() => {
                match relay_res {
                    Ok(json) => {
                        if ws_tx.send(Message::Text(json.into())).await.is_err() {
                            break;
                        }
                    }
                    Err(tokio::sync::broadcast::error::RecvError::Lagged(_)) => continue,
                    Err(tokio::sync::broadcast::error::RecvError::Closed) => break,
                }
            }
            incoming = ws_rx.next() => {
                match incoming {
                    Some(Ok(Message::Text(text))) => {
                        if let Ok(val) = serde_json::from_str::<serde_json::Value>(&text) {
                            let msg_type = val.get("type").and_then(|v| v.as_str()).unwrap_or("");
                            if msg_type == "ping" {
                                let _ = ws_tx.send(Message::Text(r#"{"type":"pong"}"#.into())).await;
                                continue;
                            }
                            if let Some(cmd) = normalize_client_command(&val) {
                                let _ = ws_state.send_command_value(&cmd);
                            }
                        }
                    }
                    Some(Ok(Message::Ping(data))) => {
                        if ws_tx.send(Message::Pong(data)).await.is_err() {
                            break;
                        }
                    }
                    Some(Ok(Message::Close(_))) | Some(Err(_)) | None => break,
                    _ => {}
                }
            }
        }
    }

    lan_state.connected_clients.try_update(
        Ordering::SeqCst,
        Ordering::SeqCst,
        |c| Some(c.saturating_sub(1)),
    ).ok();
    lan_state.emit_and_sync_tray(&app);
}

fn normalize_client_command(val: &serde_json::Value) -> Option<serde_json::Value> {
    let raw_type = val.get("type").and_then(|v| v.as_str())?;
    let cmd_obj = if raw_type == "command" {
        if let Some(inner) = val.get("cmd") {
            inner
        } else {
            val
        }
    } else {
        val
    };

    let action = cmd_obj
        .get("action")
        .or_else(|| cmd_obj.get("type"))
        .and_then(|v| v.as_str())?;

    match action {
        "togglePlay" | "toggle" | "play" | "pause" => {
            Some(serde_json::json!({ "type": "togglePlay" }))
        }
        "next" => Some(serde_json::json!({ "type": "next" })),
        "prev" => Some(serde_json::json!({ "type": "prev" })),
        "seek" => {
            let t = cmd_obj.get("time").and_then(|v| v.as_f64())?;
            if t.is_finite() && t >= 0.0 {
                Some(serde_json::json!({ "type": "seek", "time": t }))
            } else {
                None
            }
        }
        _ => None,
    }
}

async fn write_response(
    stream: &mut TcpStream,
    status: &str,
    content_type: &str,
    body: &[u8],
    extra_headers: &[(&str, &str)],
    keep_alive: bool,
) -> std::io::Result<()> {
    let conn = if keep_alive { "keep-alive" } else { "close" };
    let mut head = format!(
        "HTTP/1.1 {status}\r\n\
         Content-Type: {content_type}\r\n\
         Content-Length: {}\r\n\
         Connection: {conn}\r\n",
        body.len()
    );
    if keep_alive {
        head.push_str("Keep-Alive: timeout=10\r\n");
    }
    for (k, v) in extra_headers {
        head.push_str(k);
        head.push_str(": ");
        head.push_str(v);
        head.push_str("\r\n");
    }
    head.push_str("\r\n");
    stream.write_all(head.as_bytes()).await?;
    if !body.is_empty() {
        stream.write_all(body).await?;
    }
    stream.flush().await
}

fn find_double_crlf(buf: &[u8]) -> Option<usize> {
    buf.windows(4).position(|w| w == b"\r\n\r\n").map(|p| p + 4)
}

fn parse_query_param(query: &str, key: &str) -> Option<String> {
    for pair in query.split('&') {
        if let Some((k, v)) = pair.split_once('=') {
            if k == key {
                return percent_decode(v);
            }
        }
    }
    None
}

fn percent_decode(input: &str) -> Option<String> {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        match bytes[i] {
            b'%' if i + 2 < bytes.len() => {
                let hi = hex_val(bytes[i + 1])?;
                let lo = hex_val(bytes[i + 2])?;
                out.push((hi << 4) | lo);
                i += 3;
            }
            b'+' => {
                out.push(b' ');
                i += 1;
            }
            b => {
                out.push(b);
                i += 1;
            }
        }
    }
    String::from_utf8(out).ok()
}

fn hex_val(b: u8) -> Option<u8> {
    match b {
        b'0'..=b'9' => Some(b - b'0'),
        b'a'..=b'f' => Some(b - b'a' + 10),
        b'A'..=b'F' => Some(b - b'A' + 10),
        _ => None,
    }
}

fn content_type_for_path(path: &Path) -> &'static str {
    match path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .as_deref()
    {
        Some("html") => "text/html; charset=utf-8",
        Some("js") | Some("mjs") => "application/javascript; charset=utf-8",
        Some("css") => "text/css; charset=utf-8",
        Some("json") => "application/json; charset=utf-8",
        Some("svg") => "image/svg+xml",
        Some("png") => "image/png",
        Some("jpg") | Some("jpeg") => "image/jpeg",
        Some("webp") => "image/webp",
        Some("ico") => "image/x-icon",
        Some("woff2") => "font/woff2",
        Some("woff") => "font/woff",
        Some("ttf") => "font/ttf",
        Some("wasm") => "application/wasm",
        Some("txt") => "text/plain; charset=utf-8",
        _ => "application/octet-stream",
    }
}

// Pure-Rust RFC 6455 Sec-WebSocket-Accept (SHA-1 + existing base64 crate — zero new deps)
fn compute_ws_accept(client_key: &str) -> String {
    let mut input = Vec::with_capacity(client_key.len() + WS_GUID.len());
    input.extend_from_slice(client_key.trim().as_bytes());
    input.extend_from_slice(WS_GUID.as_bytes());
    let digest = sha1_digest(&input);
    STANDARD.encode(digest)
}

fn sha1_digest(data: &[u8]) -> [u8; 20] {
    let mut h0: u32 = 0x67452301;
    let mut h1: u32 = 0xEFCDAB89;
    let mut h2: u32 = 0x98BADCFE;
    let mut h3: u32 = 0x10325476;
    let mut h4: u32 = 0xC3D2E1F0;

    let bit_len = (data.len() as u64) * 8;
    let mut msg = data.to_vec();
    msg.push(0x80);
    while (msg.len() % 64) != 56 {
        msg.push(0);
    }
    msg.extend_from_slice(&bit_len.to_be_bytes());

    let mut w = [0u32; 80];
    for chunk in msg.chunks_exact(64) {
        for i in 0..16 {
            w[i] = u32::from_be_bytes([
                chunk[i * 4],
                chunk[i * 4 + 1],
                chunk[i * 4 + 2],
                chunk[i * 4 + 3],
            ]);
        }
        for i in 16..80 {
            w[i] = (w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]).rotate_left(1);
        }

        let (mut a, mut b, mut c, mut d, mut e) = (h0, h1, h2, h3, h4);
        for (i, &wi) in w.iter().enumerate() {
            let (f, k) = match i {
                0..=19 => ((b & c) | ((!b) & d), 0x5A827999),
                20..=39 => (b ^ c ^ d, 0x6ED9EBA1),
                40..=59 => ((b & c) | (b & d) | (c & d), 0x8F1BBCDC),
                _ => (b ^ c ^ d, 0xCA62C1D6),
            };
            let temp = a
                .rotate_left(5)
                .wrapping_add(f)
                .wrapping_add(e)
                .wrapping_add(k)
                .wrapping_add(wi);
            e = d;
            d = c;
            c = b.rotate_left(30);
            b = a;
            a = temp;
        }

        h0 = h0.wrapping_add(a);
        h1 = h1.wrapping_add(b);
        h2 = h2.wrapping_add(c);
        h3 = h3.wrapping_add(d);
        h4 = h4.wrapping_add(e);
    }

    let mut out = [0u8; 20];
    out[0..4].copy_from_slice(&h0.to_be_bytes());
    out[4..8].copy_from_slice(&h1.to_be_bytes());
    out[8..12].copy_from_slice(&h2.to_be_bytes());
    out[12..16].copy_from_slice(&h3.to_be_bytes());
    out[16..20].copy_from_slice(&h4.to_be_bytes());
    out
}
