pub mod watcher;

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VaultConfig {
    pub vault_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VaultFile {
    pub path: String,
    pub name: String,
    pub content: String,
    pub frontmatter: Option<serde_json::Value>,
}

impl VaultConfig {
    pub fn config_path() -> PathBuf {
        let base = dirs::config_dir().unwrap_or_else(|| PathBuf::from("~"));
        base.join("com.evo.app").join("config.json")
    }

    pub fn load() -> Option<Self> {
        let path = Self::config_path();
        let content = fs::read_to_string(&path).ok()?;
        serde_json::from_str(&content).ok()
    }

    pub fn save(&self) -> Result<(), String> {
        let path = Self::config_path();
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let json = serde_json::to_string_pretty(self).map_err(|e| e.to_string())?;
        fs::write(&path, json).map_err(|e| e.to_string())
    }
}

pub fn ensure_vault_structure(vault_path: &Path) -> Result<(), String> {
    let dirs = ["Inbox", "Projects", "Areas", "Resources", "Archive"];
    for dir in &dirs {
        let p = vault_path.join(dir);
        fs::create_dir_all(&p).map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub fn resolve_inbox_dir(vault_path: &Path) -> PathBuf {
    let prefixed = vault_path.join("00_Inbox");
    if prefixed.exists() {
        return prefixed;
    }
    vault_path.join("Inbox")
}

pub fn resolve_para_dir(vault_path: &Path, para_category: &str) -> PathBuf {
    match para_category {
        "projects" => vault_path.join("Projects"),
        "areas" => vault_path.join("Areas"),
        "resources" => vault_path.join("Resources"),
        "archive" => vault_path.join("Archive"),
        _ => resolve_inbox_dir(vault_path),
    }
}

pub fn move_vault_file(
    vault_path: &Path,
    old_relative: &str,
    new_relative: &str,
) -> Result<(), String> {
    let old_full = vault_path.join(old_relative);
    let new_full = vault_path.join(new_relative);

    if !old_full.exists() {
        return Err(format!("Source file not found: {}", old_relative));
    }

    if let Some(parent) = new_full.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }

    fs::rename(&old_full, &new_full).map_err(|e| e.to_string())
}

pub fn write_vault_file(
    vault_path: &Path,
    relative_path: &str,
    content: &str,
    frontmatter: Option<&serde_json::Value>,
) -> Result<String, String> {
    let full_path = vault_path.join(relative_path);

    // Prevent path traversal: canonicalize and verify prefix
    if let Some(parent) = full_path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let canonical = full_path.canonicalize().unwrap_or_else(|_| full_path.clone());
    let canonical_vault = vault_path.canonicalize().unwrap_or_else(|_| vault_path.to_path_buf());
    if !canonical.starts_with(&canonical_vault) {
        return Err("Path traversal denied".to_string());
    }

    let file_content = if let Some(fm) = frontmatter {
        let yaml = json_to_yaml(fm);
        format!("---\n{yaml}\n---\n\n{content}")
    } else {
        content.to_string()
    };

    fs::write(&full_path, &file_content).map_err(|e| e.to_string())?;
    Ok(full_path.to_string_lossy().to_string())
}

pub fn read_vault_file(vault_path: &Path, relative_path: &str) -> Result<VaultFile, String> {
    let full_path = vault_path.join(relative_path);

    // Prevent path traversal
    let canonical = full_path.canonicalize().map_err(|e| e.to_string())?;
    let canonical_vault = vault_path.canonicalize().unwrap_or_else(|_| vault_path.to_path_buf());
    if !canonical.starts_with(&canonical_vault) {
        return Err("Path traversal denied".to_string());
    }

    let raw = fs::read_to_string(&full_path).map_err(|e| e.to_string())?;

    let (frontmatter, content) = parse_frontmatter(&raw);
    let name = full_path
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_default();

    Ok(VaultFile {
        path: relative_path.to_string(),
        name,
        content,
        frontmatter,
    })
}

pub fn list_vault_files(vault_path: &Path, subdir: Option<&str>) -> Result<Vec<String>, String> {
    let dir = match subdir {
        Some(s) => vault_path.join(s),
        None => vault_path.to_path_buf(),
    };

    if !dir.exists() {
        return Ok(vec![]);
    }

    let mut files = Vec::new();
    collect_md_files(&dir, vault_path, &mut files)?;
    Ok(files)
}

fn collect_md_files(dir: &Path, base: &Path, out: &mut Vec<String>) -> Result<(), String> {
    let entries = fs::read_dir(dir).map_err(|e| e.to_string())?;
    for entry in entries {
        let entry = entry.map_err(|e| e.to_string())?;
        let path = entry.path();
        if path.is_dir() {
            collect_md_files(&path, base, out)?;
        } else if path.extension().map(|e| e == "md").unwrap_or(false) {
            if let Ok(rel) = path.strip_prefix(base) {
                out.push(rel.to_string_lossy().to_string());
            }
        }
    }
    Ok(())
}

fn parse_frontmatter(raw: &str) -> (Option<serde_json::Value>, String) {
    if !raw.starts_with("---") {
        return (None, raw.to_string());
    }

    if let Some(end) = raw[3..].find("---") {
        let fm_str = &raw[3..3 + end].trim();
        let content = raw[3 + end + 3..].trim_start().to_string();
        // Try parsing as simple key: value pairs into JSON
        let fm = parse_yaml_like(fm_str);
        (Some(fm), content)
    } else {
        (None, raw.to_string())
    }
}

fn parse_yaml_like(s: &str) -> serde_json::Value {
    let mut map = serde_json::Map::new();
    for line in s.lines() {
        if let Some((key, val)) = line.split_once(':') {
            let key = key.trim().to_string();
            let val = val.trim();
            // Try to parse as JSON value, fallback to string
            if let Ok(v) = serde_json::from_str::<serde_json::Value>(val) {
                map.insert(key, v);
            } else {
                map.insert(key, serde_json::Value::String(val.to_string()));
            }
        }
    }
    serde_json::Value::Object(map)
}

fn json_to_yaml(value: &serde_json::Value) -> String {
    match value {
        serde_json::Value::Object(map) => {
            let mut lines = Vec::new();
            for (k, v) in map {
                match v {
                    serde_json::Value::Array(arr) => {
                        let items: Vec<String> = arr
                            .iter()
                            .map(|item| match item {
                                serde_json::Value::String(s) => format!("\"{s}\""),
                                other => other.to_string(),
                            })
                            .collect();
                        lines.push(format!("{}: [{}]", k, items.join(", ")));
                    }
                    serde_json::Value::String(s) => {
                        lines.push(format!("{k}: \"{s}\""));
                    }
                    serde_json::Value::Bool(b) => {
                        lines.push(format!("{k}: {b}"));
                    }
                    serde_json::Value::Number(n) => {
                        lines.push(format!("{k}: {n}"));
                    }
                    serde_json::Value::Null => {
                        lines.push(format!("{k}: null"));
                    }
                    serde_json::Value::Object(_) => {
                        // Nested objects: fall back to inline JSON
                        lines.push(format!("{k}: {v}"));
                    }
                }
            }
            lines.join("\n")
        }
        _ => value.to_string(),
    }
}
