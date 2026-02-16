use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};

use super::Database;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Entry {
    pub id: String,
    pub content: String,
    pub entry_type: String,
    pub tags: Vec<String>,
    pub mental_model: Option<String>,
    pub source: String,
    pub created_at: String,
    pub updated_at: String,
    pub archived: bool,
    pub para_category: String,
    pub vault_relative_path: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct CreateEntryInput {
    pub content: String,
    pub entry_type: Option<String>,
    pub tags: Option<Vec<String>>,
    pub mental_model: Option<String>,
    pub source: Option<String>,
    pub para_category: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateEntryInput {
    pub content: Option<String>,
    pub entry_type: Option<String>,
    pub tags: Option<Vec<String>>,
    pub mental_model: Option<String>,
    pub archived: Option<bool>,
    pub para_category: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DailyFocusItem {
    pub id: String,
    pub entry_id: String,
    pub date: String,
    pub sort_order: i32,
    pub completed: bool,
}

impl Database {
    pub fn create_entry(&self, input: CreateEntryInput) -> Result<Entry, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let id = uuid::Uuid::new_v4().to_string();
        let now = chrono::Utc::now().to_rfc3339();
        let entry_type = input.entry_type.unwrap_or_else(|| "inbox".to_string());
        let tags = input.tags.unwrap_or_default();
        let tags_json = serde_json::to_string(&tags).map_err(|e| e.to_string())?;
        let source = input.source.unwrap_or_else(|| "command_bar".to_string());
        let para_category = input.para_category.unwrap_or_else(|| "inbox".to_string());

        conn.execute(
            "INSERT INTO entries (id, content, entry_type, tags, mental_model, source, created_at, updated_at, para_category)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![id, input.content, entry_type, tags_json, input.mental_model, source, now, now, para_category],
        )
        .map_err(|e| e.to_string())?;

        Ok(Entry {
            id,
            content: input.content,
            entry_type,
            tags,
            mental_model: input.mental_model,
            source,
            created_at: now.clone(),
            updated_at: now,
            archived: false,
            para_category,
            vault_relative_path: None,
        })
    }

    pub fn get_entries(&self, entry_type: Option<&str>, archived: Option<bool>) -> Result<Vec<Entry>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut sql = "SELECT id, content, entry_type, tags, mental_model, source, created_at, updated_at, archived, para_category, vault_relative_path FROM entries WHERE 1=1".to_string();
        let mut param_values: Vec<Box<dyn rusqlite::types::ToSql>> = Vec::new();

        if let Some(et) = entry_type {
            sql.push_str(" AND entry_type = ?");
            param_values.push(Box::new(et.to_string()));
        }
        if let Some(arch) = archived {
            sql.push_str(" AND archived = ?");
            param_values.push(Box::new(arch as i32));
        }
        sql.push_str(" ORDER BY created_at DESC");

        let params_refs: Vec<&dyn rusqlite::types::ToSql> = param_values.iter().map(|p| p.as_ref()).collect();
        let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
        let entries = stmt
            .query_map(params_refs.as_slice(), |row| {
                let tags_str: String = row.get(3)?;
                let tags: Vec<String> = serde_json::from_str(&tags_str).unwrap_or_default();
                let archived_int: i32 = row.get(8)?;
                Ok(Entry {
                    id: row.get(0)?,
                    content: row.get(1)?,
                    entry_type: row.get(2)?,
                    tags,
                    mental_model: row.get(4)?,
                    source: row.get(5)?,
                    created_at: row.get(6)?,
                    updated_at: row.get(7)?,
                    archived: archived_int != 0,
                    para_category: row.get(9)?,
                    vault_relative_path: row.get(10)?,
                })
            })
            .map_err(|e| e.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?;

        Ok(entries)
    }

    pub fn update_entry(&self, id: &str, input: UpdateEntryInput) -> Result<Entry, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = chrono::Utc::now().to_rfc3339();
        let mut sets = vec!["updated_at = ?1".to_string()];
        let mut param_values: Vec<Box<dyn rusqlite::types::ToSql>> = vec![Box::new(now.clone())];
        let mut idx = 2;

        if let Some(ref content) = input.content {
            sets.push(format!("content = ?{idx}"));
            param_values.push(Box::new(content.clone()));
            idx += 1;
        }
        if let Some(ref entry_type) = input.entry_type {
            sets.push(format!("entry_type = ?{idx}"));
            param_values.push(Box::new(entry_type.clone()));
            idx += 1;
        }
        if let Some(ref tags) = input.tags {
            let tags_json = serde_json::to_string(tags).map_err(|e| e.to_string())?;
            sets.push(format!("tags = ?{idx}"));
            param_values.push(Box::new(tags_json));
            idx += 1;
        }
        if let Some(ref mental_model) = input.mental_model {
            sets.push(format!("mental_model = ?{idx}"));
            param_values.push(Box::new(mental_model.clone()));
            idx += 1;
        }
        if let Some(archived) = input.archived {
            sets.push(format!("archived = ?{idx}"));
            param_values.push(Box::new(archived as i32));
            idx += 1;
        }
        if let Some(ref para_category) = input.para_category {
            sets.push(format!("para_category = ?{idx}"));
            param_values.push(Box::new(para_category.clone()));
            idx += 1;
        }
        let _ = idx;

        let sql = format!("UPDATE entries SET {} WHERE id = ?{}", sets.join(", "), param_values.len() + 1);
        param_values.push(Box::new(id.to_string()));

        let params_refs: Vec<&dyn rusqlite::types::ToSql> = param_values.iter().map(|p| p.as_ref()).collect();
        conn.execute(&sql, params_refs.as_slice()).map_err(|e| e.to_string())?;

        // Re-fetch the updated entry by id
        let mut stmt = conn
            .prepare("SELECT id, content, entry_type, tags, mental_model, source, created_at, updated_at, archived, para_category, vault_relative_path FROM entries WHERE id = ?1")
            .map_err(|e| e.to_string())?;
        stmt.query_row(params![id], |row| {
            let tags_str: String = row.get(3)?;
            let tags: Vec<String> = serde_json::from_str(&tags_str).unwrap_or_default();
            let archived_int: i32 = row.get(8)?;
            Ok(Entry {
                id: row.get(0)?,
                content: row.get(1)?,
                entry_type: row.get(2)?,
                tags,
                mental_model: row.get(4)?,
                source: row.get(5)?,
                created_at: row.get(6)?,
                updated_at: row.get(7)?,
                archived: archived_int != 0,
                para_category: row.get(9)?,
                vault_relative_path: row.get(10)?,
            })
        })
        .map_err(|e| e.to_string())
    }

    pub fn delete_entry(&self, id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM daily_focus WHERE entry_id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM entries WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn get_daily_focus(&self, date: &str) -> Result<Vec<DailyFocusItem>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare("SELECT id, entry_id, date, sort_order, completed FROM daily_focus WHERE date = ?1 ORDER BY sort_order")
            .map_err(|e| e.to_string())?;
        let items = stmt
            .query_map(params![date], |row| {
                let completed_int: i32 = row.get(4)?;
                Ok(DailyFocusItem {
                    id: row.get(0)?,
                    entry_id: row.get(1)?,
                    date: row.get(2)?,
                    sort_order: row.get(3)?,
                    completed: completed_int != 0,
                })
            })
            .map_err(|e| e.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?;
        Ok(items)
    }

    pub fn add_to_daily_focus(&self, entry_id: &str, date: &str) -> Result<DailyFocusItem, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let existing = conn
            .query_row(
                "SELECT id, entry_id, date, sort_order, completed FROM daily_focus WHERE entry_id = ?1 AND date = ?2 LIMIT 1",
                params![entry_id, date],
                |row| {
                    let completed_int: i32 = row.get(4)?;
                    Ok(DailyFocusItem {
                        id: row.get(0)?,
                        entry_id: row.get(1)?,
                        date: row.get(2)?,
                        sort_order: row.get(3)?,
                        completed: completed_int != 0,
                    })
                },
            )
            .optional()
            .map_err(|e| e.to_string())?;
        if let Some(item) = existing {
            return Ok(item);
        }

        let id = uuid::Uuid::new_v4().to_string();
        let max_order: i32 = conn
            .query_row(
                "SELECT COALESCE(MAX(sort_order), -1) FROM daily_focus WHERE date = ?1",
                params![date],
                |row| row.get(0),
            )
            .map_err(|e| e.to_string())?;

        conn.execute(
            "INSERT INTO daily_focus (id, entry_id, date, sort_order) VALUES (?1, ?2, ?3, ?4)",
            params![id, entry_id, date, max_order + 1],
        )
        .map_err(|e| e.to_string())?;

        Ok(DailyFocusItem {
            id,
            entry_id: entry_id.to_string(),
            date: date.to_string(),
            sort_order: max_order + 1,
            completed: false,
        })
    }

    pub fn set_daily_focus_completed(&self, id: &str, completed: bool) -> Result<DailyFocusItem, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE daily_focus SET completed = ?1 WHERE id = ?2",
            params![completed as i32, id],
        )
        .map_err(|e| e.to_string())?;

        let mut stmt = conn
            .prepare("SELECT id, entry_id, date, sort_order, completed FROM daily_focus WHERE id = ?1")
            .map_err(|e| e.to_string())?;
        stmt.query_row(params![id], |row| {
            let completed_int: i32 = row.get(4)?;
            Ok(DailyFocusItem {
                id: row.get(0)?,
                entry_id: row.get(1)?,
                date: row.get(2)?,
                sort_order: row.get(3)?,
                completed: completed_int != 0,
            })
        })
        .map_err(|e| e.to_string())
    }

    pub fn remove_from_daily_focus(&self, id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM daily_focus WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn set_vault_relative_path(&self, id: &str, path: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE entries SET vault_relative_path = ?1 WHERE id = ?2",
            params![path, id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn find_entry_by_id(&self, id: &str) -> Result<Option<Entry>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare("SELECT id, content, entry_type, tags, mental_model, source, created_at, updated_at, archived, para_category, vault_relative_path FROM entries WHERE id = ?1")
            .map_err(|e| e.to_string())?;
        stmt.query_row(params![id], |row| {
            let tags_str: String = row.get(3)?;
            let tags: Vec<String> = serde_json::from_str(&tags_str).unwrap_or_default();
            let archived_int: i32 = row.get(8)?;
            Ok(Entry {
                id: row.get(0)?,
                content: row.get(1)?,
                entry_type: row.get(2)?,
                tags,
                mental_model: row.get(4)?,
                source: row.get(5)?,
                created_at: row.get(6)?,
                updated_at: row.get(7)?,
                archived: archived_int != 0,
                para_category: row.get(9)?,
                vault_relative_path: row.get(10)?,
            })
        })
        .optional()
        .map_err(|e| e.to_string())
    }

    pub fn update_entry_from_vault(&self, id: &str, content: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = chrono::Utc::now().to_rfc3339();
        conn.execute(
            "UPDATE entries SET content = ?1, updated_at = ?2 WHERE id = ?3",
            params![content, now, id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }
}
