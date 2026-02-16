use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

use notify_debouncer_mini::{new_debouncer, DebouncedEventKind};
use tauri::{AppHandle, Emitter};

use crate::db::Database;
use crate::vault;

pub fn start_vault_watcher(
    app: AppHandle,
    db: Arc<Database>,
    vault_path: PathBuf,
) -> Result<(), String> {
    let vault_path_clone = vault_path.clone();

    std::thread::spawn(move || {
        let (tx, rx) = std::sync::mpsc::channel();

        let mut debouncer = match new_debouncer(Duration::from_millis(500), tx) {
            Ok(d) => d,
            Err(e) => {
                eprintln!("Failed to create vault watcher: {e}");
                return;
            }
        };

        if let Err(e) = debouncer.watcher().watch(
            &vault_path_clone,
            notify::RecursiveMode::Recursive,
        ) {
            eprintln!("Failed to watch vault: {e}");
            return;
        }

        for result in rx {
            match result {
                Ok(events) => {
                    let mut changed = false;
                    for event in events {
                        if event.kind == DebouncedEventKind::Any {
                            let path = &event.path;
                            if path.extension().map(|e| e == "md").unwrap_or(false) {
                                if let Ok(relative) = path.strip_prefix(&vault_path_clone) {
                                    let rel_str = relative.to_string_lossy().to_string();
                                    handle_vault_change(&db, &vault_path_clone, &rel_str);
                                    changed = true;
                                }
                            }
                        }
                    }
                    if changed {
                        let _ = app.emit("vault-file-changed", ());
                        let _ = app.emit("entries-changed", ());
                    }
                }
                Err(e) => {
                    eprintln!("Vault watcher error: {:?}", e);
                }
            }
        }
    });

    Ok(())
}

fn handle_vault_change(db: &Database, vault_path: &PathBuf, relative_path: &str) {
    let file = match vault::read_vault_file(vault_path, relative_path) {
        Ok(f) => f,
        Err(_) => return, // File may have been deleted
    };

    // Extract entry id from frontmatter
    let entry_id = file
        .frontmatter
        .as_ref()
        .and_then(|fm| fm.get("id"))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());

    if let Some(id) = entry_id {
        if let Ok(Some(entry)) = db.find_entry_by_id(&id) {
            // Only update if content actually changed
            if entry.content != file.content {
                let _ = db.update_entry_from_vault(&id, &file.content);
            }
        }
    }
}
