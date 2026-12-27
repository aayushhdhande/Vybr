mod lan_server;
mod net_fetch;
mod ws_server;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(ws_server::WsBridgeState::default())
        .manage(lan_server::LanHostState::default())
        .setup(|app| {
            ws_server::start_server(app.handle().clone());
            if let Err(err) = lan_server::setup_tray(app.handle()) {
                eprintln!("[vybr-tray] Failed to initialize system tray: {err}");
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() != "main" {
                return;
            }
            let app = window.app_handle();
            match event {
                tauri::WindowEvent::CloseRequested { api, .. } => {
                    let state = app.state::<lan_server::LanHostState>();
                    if state.is_running() {
                        api.prevent_close();
                        lan_server::hide_window_for_tray(app);
                    }
                }
                tauri::WindowEvent::Resized(_) => {
                    // When user minimizes while LAN server is running, reset local rendering to off.
                    let state = app.state::<lan_server::LanHostState>();
                    if state.is_running() {
                        if let Ok(true) = window.is_minimized() {
                            state.reset_host_render_to_false(app);
                        }
                    }
                }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            ws_server::send_ws_command,
            ws_server::get_sync_snapshot,
            net_fetch::fetch_lrclib_json,
            net_fetch::fetch_lyrics_api,
            net_fetch::fetch_artwork_data_url,
            lan_server::start_lan_server,
            lan_server::stop_lan_server,
            lan_server::get_lan_status,
            lan_server::set_host_render_enabled,
            lan_server::hide_to_tray
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
