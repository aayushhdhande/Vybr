mod net_fetch;
mod ws_server;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(ws_server::WsBridgeState::default())
        .setup(|app| {
            ws_server::start_server(app.handle().clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            ws_server::send_ws_command,
            ws_server::get_sync_snapshot,
            net_fetch::fetch_lrclib_json,
            net_fetch::fetch_lyrics_api,
            net_fetch::fetch_artwork_data_url
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
