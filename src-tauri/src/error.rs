use std::fmt;

#[derive(Debug)]
pub enum AppError {
    Database(String),
    Vault(String),
    Keychain(String),
    Serialization(String),
    NotFound(String),
    PathTraversal,
}

impl fmt::Display for AppError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Database(msg) => write!(f, "Database error: {msg}"),
            Self::Vault(msg) => write!(f, "Vault error: {msg}"),
            Self::Keychain(msg) => write!(f, "Keychain error: {msg}"),
            Self::Serialization(msg) => write!(f, "Serialization error: {msg}"),
            Self::NotFound(msg) => write!(f, "Not found: {msg}"),
            Self::PathTraversal => write!(f, "Path traversal denied"),
        }
    }
}

impl From<rusqlite::Error> for AppError {
    fn from(e: rusqlite::Error) -> Self {
        Self::Database(e.to_string())
    }
}

impl From<serde_json::Error> for AppError {
    fn from(e: serde_json::Error) -> Self {
        Self::Serialization(e.to_string())
    }
}

impl From<std::io::Error> for AppError {
    fn from(e: std::io::Error) -> Self {
        Self::Vault(e.to_string())
    }
}

// Tauri commands need String errors
impl From<AppError> for String {
    fn from(e: AppError) -> Self {
        e.to_string()
    }
}
