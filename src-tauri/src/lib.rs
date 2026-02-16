pub mod commands;
pub mod db;
pub mod error;
pub mod proxy;
pub mod vault;

use db::Database;
use proxy::ProxyServer;
use std::path::PathBuf;
use std::sync::{Arc, OnceLock};
use tauri::Manager;

pub struct ProxyPort(pub u16);
pub struct ProxyToken(pub String);

static PROXY_READY: OnceLock<(u16, String)> = OnceLock::new();

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            // Initialize database
            let app_data_dir = app
                .path()
                .app_data_dir()
                .expect("failed to get app data dir");
            let database =
                Database::new(&app_data_dir).expect("failed to initialize database");
            let db_arc = Arc::new(database);
            app.manage(db_arc.clone());

            // Start vault file watcher if vault is configured
            if let Some(config) = vault::VaultConfig::load() {
                let vault_path = PathBuf::from(&config.vault_path);
                // Ensure PARA directories exist
                let _ = vault::ensure_vault_structure(&vault_path);
                if let Err(e) = vault::watcher::start_vault_watcher(
                    app.handle().clone(),
                    db_arc.clone(),
                    vault_path,
                ) {
                    eprintln!("Failed to start vault watcher: {e}");
                }
            }

            // Start CORS proxy server synchronously to avoid race condition
            let handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                match ProxyServer::start().await {
                    Ok(server) => {
                        let port = server.port;
                        let token = server.auth_token.clone();
                        handle.manage(ProxyPort(port));
                        handle.manage(ProxyToken(token.clone()));
                        let _ = PROXY_READY.set((port, token));
                        // Keep server alive by leaking it (lives for app lifetime)
                        std::mem::forget(server);
                    }
                    Err(e) => {
                        eprintln!("Failed to start proxy: {e}");
                    }
                }
            });

            // Create the command bar window (hidden by default)
            let _cmd_bar = tauri::WebviewWindowBuilder::new(
                app,
                "command-bar",
                tauri::WebviewUrl::App("index.html".into()),
            )
            .title("Evo Command Bar")
            .inner_size(680.0, 80.0)
            .decorations(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .center()
            .visible(false)
            .build()?;

            // Register global shortcut: Option+Space (Alt+Space)
            #[cfg(desktop)]
            {
                use tauri_plugin_global_shortcut::ShortcutState;

                app.handle().plugin(
                    tauri_plugin_global_shortcut::Builder::new()
                        .with_shortcuts(["alt+space"])?
                        .with_handler(|app, _shortcut, event| {
                            if event.state == ShortcutState::Pressed {
                                if let Some(win) = app.get_webview_window("command-bar") {
                                    let is_visible = win.is_visible().unwrap_or(false);
                                    if is_visible {
                                        let _ = win.hide();
                                    } else {
                                        let _ = win.show();
                                        let _ = win.set_focus();
                                        let _ = win.center();
                                    }
                                }
                            }
                        })
                        .build(),
                )?;
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::create_entry,
            commands::get_entries,
            commands::update_entry,
            commands::delete_entry,
            commands::get_daily_focus,
            commands::add_to_daily_focus,
            commands::set_daily_focus_completed,
            commands::remove_from_daily_focus,
            commands::get_vault_config,
            commands::set_vault_path,
            commands::read_vault_file_cmd,
            commands::write_vault_file_cmd,
            commands::list_vault_files_cmd,
            commands::set_api_key,
            commands::get_api_key_status,
            commands::delete_api_key,
            commands::get_proxy_port,
            commands::get_proxy_token,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
