pub mod repository;

use rusqlite::Connection;
use std::path::PathBuf;
use std::sync::Mutex;

pub struct Database {
    pub conn: Mutex<Connection>,
}

impl Database {
    pub fn new(app_data_dir: &PathBuf) -> Result<Self, String> {
        std::fs::create_dir_all(app_data_dir).map_err(|e| e.to_string())?;
        let db_path = app_data_dir.join("evo.db");
        let conn = Connection::open(&db_path).map_err(|e| e.to_string())?;

        // Enable WAL mode for better concurrent read performance
        conn.execute_batch("PRAGMA journal_mode=WAL;")
            .map_err(|e| e.to_string())?;

        let db = Self {
            conn: Mutex::new(conn),
        };
        db.run_migrations()?;
        Ok(db)
    }

    fn get_schema_version(&self) -> Result<i32, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS schema_version (version INTEGER NOT NULL DEFAULT 0);",
        )
        .map_err(|e| e.to_string())?;

        let version: i32 = conn
            .query_row(
                "SELECT COALESCE(MAX(version), 0) FROM schema_version",
                [],
                |row| row.get(0),
            )
            .map_err(|e| e.to_string())?;
        Ok(version)
    }

    fn set_schema_version(&self, version: i32) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM schema_version", [])
            .map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO schema_version (version) VALUES (?1)",
            rusqlite::params![version],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    fn run_migrations(&self) -> Result<(), String> {
        let version = self.get_schema_version()?;

        if version < 1 {
            let conn = self.conn.lock().map_err(|e| e.to_string())?;
            conn.execute_batch(
                "
                CREATE TABLE IF NOT EXISTS entries (
                    id TEXT PRIMARY KEY,
                    content TEXT NOT NULL,
                    entry_type TEXT NOT NULL DEFAULT 'inbox',
                    tags TEXT NOT NULL DEFAULT '[]',
                    mental_model TEXT,
                    source TEXT NOT NULL DEFAULT 'command_bar',
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    archived INTEGER NOT NULL DEFAULT 0
                );

                CREATE TABLE IF NOT EXISTS daily_focus (
                    id TEXT PRIMARY KEY,
                    entry_id TEXT NOT NULL,
                    date TEXT NOT NULL,
                    sort_order INTEGER NOT NULL DEFAULT 0,
                    completed INTEGER NOT NULL DEFAULT 0,
                    FOREIGN KEY (entry_id) REFERENCES entries(id)
                );

                CREATE TABLE IF NOT EXISTS reviews (
                    id TEXT PRIMARY KEY,
                    date TEXT NOT NULL,
                    summary TEXT NOT NULL,
                    insights TEXT NOT NULL DEFAULT '[]',
                    sop_updates TEXT NOT NULL DEFAULT '[]',
                    created_at TEXT NOT NULL
                );

                CREATE INDEX IF NOT EXISTS idx_entries_type ON entries(entry_type);
                CREATE INDEX IF NOT EXISTS idx_entries_created ON entries(created_at);
                CREATE INDEX IF NOT EXISTS idx_daily_focus_date ON daily_focus(date);
                CREATE INDEX IF NOT EXISTS idx_reviews_date ON reviews(date);
                ",
            )
            .map_err(|e| e.to_string())?;
            drop(conn);
            self.set_schema_version(1)?;
        }

        if version < 2 {
            let conn = self.conn.lock().map_err(|e| e.to_string())?;
            conn.execute_batch(
                "
                ALTER TABLE entries ADD COLUMN para_category TEXT NOT NULL DEFAULT 'inbox';
                ALTER TABLE entries ADD COLUMN vault_relative_path TEXT;
                CREATE INDEX IF NOT EXISTS idx_entries_para ON entries(para_category);
                ",
            )
            .map_err(|e| e.to_string())?;
            drop(conn);
            self.set_schema_version(2)?;
        }

        Ok(())
    }
}
