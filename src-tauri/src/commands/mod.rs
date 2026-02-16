use std::path::PathBuf;
use std::sync::Arc;
use tauri::State;

use crate::db::repository::{CreateEntryInput, Entry, UpdateEntryInput, DailyFocusItem};
use crate::db::Database;
use crate::vault::{self, VaultConfig, VaultFile};
use crate::proxy::keychain;
use crate::{ProxyPort, ProxyToken};

// --- Entry commands ---

#[tauri::command]
pub fn create_entry(db: State<Arc<Database>>, input: CreateEntryInput) -> Result<Entry, String> {
    let entry = db.create_entry(input)?;

    // Also write to vault if configured
    if let Some(config) = VaultConfig::load() {
        let vault_path = PathBuf::from(&config.vault_path);
        let para_dir = vault::resolve_para_dir(&vault_path, &entry.para_category);
        let relative = para_dir
            .strip_prefix(&vault_path)
            .unwrap_or(para_dir.as_path());
        let filename = format!(
            "{}/{}.md",
            relative.to_string_lossy(),
            sanitize_filename(&entry.content)
        );

        let mut fm = serde_json::Map::new();
        fm.insert("id".into(), serde_json::Value::String(entry.id.clone()));
        fm.insert("type".into(), serde_json::Value::String(entry.entry_type.clone()));
        fm.insert("tags".into(), serde_json::to_value(&entry.tags).unwrap_or_default());
        fm.insert("created".into(), serde_json::Value::String(entry.created_at.clone()));
        fm.insert("para_category".into(), serde_json::Value::String(entry.para_category.clone()));
        if let Some(ref mm) = entry.mental_model {
            fm.insert("mental_model".into(), serde_json::Value::String(mm.clone()));
        }

        if let Err(e) = vault::write_vault_file(
            &vault_path,
            &filename,
            &entry.content,
            Some(&serde_json::Value::Object(fm)),
        ) {
            eprintln!("Failed to write vault file: {e}");
        } else {
            // Store vault_relative_path back to DB
            if let Err(e) = db.set_vault_relative_path(&entry.id, &filename) {
                eprintln!("Failed to set vault_relative_path: {e}");
            }
        }
    }

    Ok(entry)
}

#[tauri::command]
pub fn get_entries(
    db: State<Arc<Database>>,
    entry_type: Option<String>,
    archived: Option<bool>,
) -> Result<Vec<Entry>, String> {
    db.get_entries(entry_type.as_deref(), archived)
}

#[tauri::command]
pub fn update_entry(
    db: State<Arc<Database>>,
    id: String,
    input: UpdateEntryInput,
) -> Result<Entry, String> {
    let para_changed = input.para_category.is_some();
    let entry = db.update_entry(&id, input)?;

    // Sync to vault if configured
    if let Some(config) = VaultConfig::load() {
        let vault_path = PathBuf::from(&config.vault_path);

        // Build frontmatter
        let mut fm = serde_json::Map::new();
        fm.insert("id".into(), serde_json::Value::String(entry.id.clone()));
        fm.insert("type".into(), serde_json::Value::String(entry.entry_type.clone()));
        fm.insert("tags".into(), serde_json::to_value(&entry.tags).unwrap_or_default());
        fm.insert("created".into(), serde_json::Value::String(entry.created_at.clone()));
        fm.insert("para_category".into(), serde_json::Value::String(entry.para_category.clone()));
        if let Some(ref mm) = entry.mental_model {
            fm.insert("mental_model".into(), serde_json::Value::String(mm.clone()));
        }

        if let Some(ref old_path) = entry.vault_relative_path {
            if para_changed {
                // Move file to new PARA directory
                let para_dir = vault::resolve_para_dir(&vault_path, &entry.para_category);
                let relative_dir = para_dir
                    .strip_prefix(&vault_path)
                    .unwrap_or(para_dir.as_path());
                let old_filename = PathBuf::from(old_path)
                    .file_name()
                    .map(|f| f.to_string_lossy().to_string())
                    .unwrap_or_else(|| format!("{}.md", sanitize_filename(&entry.content)));
                let new_path = format!("{}/{}", relative_dir.to_string_lossy(), old_filename);

                if let Err(e) = vault::move_vault_file(&vault_path, old_path, &new_path) {
                    eprintln!("Failed to move vault file: {e}");
                } else {
                    let _ = db.set_vault_relative_path(&entry.id, &new_path);
                }
                // Update content in new location
                let _ = vault::write_vault_file(
                    &vault_path,
                    &new_path,
                    &entry.content,
                    Some(&serde_json::Value::Object(fm)),
                );
            } else {
                // Update content in place
                let _ = vault::write_vault_file(
                    &vault_path,
                    old_path,
                    &entry.content,
                    Some(&serde_json::Value::Object(fm)),
                );
            }
        } else {
            // No vault file yet — create one
            let para_dir = vault::resolve_para_dir(&vault_path, &entry.para_category);
            let relative = para_dir
                .strip_prefix(&vault_path)
                .unwrap_or(para_dir.as_path());
            let filename = format!(
                "{}/{}.md",
                relative.to_string_lossy(),
                sanitize_filename(&entry.content)
            );
            if let Ok(_) = vault::write_vault_file(
                &vault_path,
                &filename,
                &entry.content,
                Some(&serde_json::Value::Object(fm)),
            ) {
                let _ = db.set_vault_relative_path(&entry.id, &filename);
            }
        }
    }

    Ok(entry)
}

#[tauri::command]
pub fn delete_entry(db: State<Arc<Database>>, id: String) -> Result<(), String> {
    db.delete_entry(&id)
}

// --- Daily Focus commands ---

#[tauri::command]
pub fn get_daily_focus(db: State<Arc<Database>>, date: String) -> Result<Vec<DailyFocusItem>, String> {
    db.get_daily_focus(&date)
}

#[tauri::command]
pub fn add_to_daily_focus(
    db: State<Arc<Database>>,
    entry_id: String,
    date: String,
) -> Result<DailyFocusItem, String> {
    db.add_to_daily_focus(&entry_id, &date)
}

#[tauri::command]
pub fn set_daily_focus_completed(
    db: State<Arc<Database>>,
    id: String,
    completed: bool,
) -> Result<DailyFocusItem, String> {
    db.set_daily_focus_completed(&id, completed)
}

#[tauri::command]
pub fn remove_from_daily_focus(db: State<Arc<Database>>, id: String) -> Result<(), String> {
    db.remove_from_daily_focus(&id)
}

// --- Vault commands ---

#[tauri::command]
pub fn get_vault_config() -> Result<Option<VaultConfig>, String> {
    Ok(VaultConfig::load())
}

#[tauri::command]
pub fn set_vault_path(path: String) -> Result<(), String> {
    let vault_path = PathBuf::from(&path);
    vault::ensure_vault_structure(&vault_path)?;
    let config = VaultConfig {
        vault_path: path,
    };
    config.save()
}

#[tauri::command]
pub fn read_vault_file_cmd(path: String) -> Result<VaultFile, String> {
    let config = VaultConfig::load().ok_or("Vault not configured")?;
    let vault_path = PathBuf::from(&config.vault_path);
    vault::read_vault_file(&vault_path, &path)
}

#[tauri::command]
pub fn write_vault_file_cmd(
    path: String,
    content: String,
    frontmatter: Option<serde_json::Value>,
) -> Result<String, String> {
    let config = VaultConfig::load().ok_or("Vault not configured")?;
    let vault_path = PathBuf::from(&config.vault_path);
    vault::write_vault_file(&vault_path, &path, &content, frontmatter.as_ref())
}

#[tauri::command]
pub fn list_vault_files_cmd(subdir: Option<String>) -> Result<Vec<String>, String> {
    let config = VaultConfig::load().ok_or("Vault not configured")?;
    let vault_path = PathBuf::from(&config.vault_path);
    vault::list_vault_files(&vault_path, subdir.as_deref())
}

fn sanitize_filename(s: &str) -> String {
    let truncated: String = s.chars().take(50).collect();
    truncated
        .chars()
        .map(|c| if c.is_alphanumeric() || c == '-' || c == '_' || c == ' ' {
            c
        } else {
            '_'
        })
        .collect::<String>()
        .trim()
        .to_string()
}

// --- Keychain commands ---

#[tauri::command]
pub fn set_api_key(provider: String, key: String) -> Result<(), String> {
    keychain::store_api_key(&provider, &key)
}

#[tauri::command]
pub fn get_api_key_status(provider: String) -> Result<bool, String> {
    Ok(keychain::has_api_key(&provider))
}

#[tauri::command]
pub fn delete_api_key(provider: String) -> Result<(), String> {
    keychain::delete_api_key(&provider)
}

// --- Proxy commands ---

#[tauri::command]
pub fn get_proxy_port(port: State<ProxyPort>) -> Result<u16, String> {
    Ok(port.0)
}

#[tauri::command]
pub fn get_proxy_token(token: State<ProxyToken>) -> Result<String, String> {
    Ok(token.0.clone())
}
