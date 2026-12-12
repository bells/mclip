//! SQLite history. Version zero denotes recoverable staging. Nonzero schema
//! versions identify the active database and its independent assets.

use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use rusqlite::{params, Connection, Error, ErrorCode, TransactionBehavior};

use crate::history_query::search_documents;

use crate::history::{
    cleanup_unreferenced_image_paths, cleanup_unused_image_assets_for_history_path, hash_hex,
    history_assets_dir_for_history_path, history_file_fingerprint, load_history_file,
    sanitize_and_sort_history, HistoryEntry, JsonHistoryWrite,
};
use crate::settings::load_settings_from_path;
use crate::storage::write_bytes_atomically;

const SCHEMA_VERSION: i64 = 2;
const BUSY_TIMEOUT: Duration = Duration::from_secs(2);

#[derive(Clone, Debug)]
pub(crate) struct SqliteHistory {
    legacy_path: PathBuf,
    path: PathBuf,
}

impl SqliteHistory {
    pub(crate) fn new(legacy_path: PathBuf) -> Self {
        let path = legacy_path
            .with_file_name("history-v1")
            .join("history.sqlite3");
        Self { legacy_path, path }
    }

    pub(crate) fn path(&self) -> &Path {
        &self.path
    }

    pub(crate) fn settings_path(&self) -> PathBuf {
        self.legacy_path.with_file_name("settings.json")
    }

    fn connect(&self) -> Result<Connection, String> {
        let root = self.path.parent().ok_or("historyUnavailable")?;
        fs::create_dir_all(root).map_err(|_| "historyUnavailable")?;
        let mut connection = Connection::open(&self.path).map_err(storage_error)?;
        connection
            .busy_timeout(BUSY_TIMEOUT)
            .map_err(storage_error)?;
        connection
            .pragma_update(None, "synchronous", "FULL")
            .map_err(storage_error)?;
        let version = schema_version(&connection)?;
        match version {
            0 => self.migrate(&mut connection)?,
            1 => self.add_search_index(&mut connection)?,
            SCHEMA_VERSION => {}
            _ => return Err("historySchemaUnsupported".into()),
        }
        Ok(connection)
    }

    fn add_search_index(&self, connection: &mut Connection) -> Result<(), String> {
        let transaction = connection
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(storage_error)?;
        if schema_version(&transaction)? == 1 {
            initialize_search_index(&transaction)?;
            let (_, entries) = read_snapshot(&transaction)?;
            for entry in &entries {
                replace_search_document(&transaction, entry)?;
            }
            transaction
                .pragma_update(None, "user_version", SCHEMA_VERSION)
                .map_err(storage_error)?;
        }
        transaction.commit().map_err(storage_error)
    }

    fn migrate(&self, connection: &mut Connection) -> Result<(), String> {
        // JSON writers never enter SQLite with their lock held. Hold the
        // legacy lock through activation so current-version explicit JSON
        // writes cannot split the source read and fingerprint check.
        let _source = JsonHistoryWrite::begin(&self.legacy_path)?;
        match schema_version(connection)? {
            SCHEMA_VERSION => return Ok(()),
            1 => return self.add_search_index(connection),
            0 => {}
            _ => return Err("historySchemaUnsupported".into()),
        }
        connection
            .pragma_update(None, "journal_mode", "WAL")
            .map_err(storage_error)?;
        let transaction = connection
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(storage_error)?;
        let settings_path = self.settings_path();
        let settings_fingerprint = history_file_fingerprint(&settings_path)
            .map_err(|_| "historyMigrationSettingsUnavailable")?;
        load_settings_from_path(&settings_path)?;
        let mut legacy =
            load_history_file(&self.legacy_path).map_err(|_| "historyMigrationSourceInvalid")?;
        transfer_image_assets(&self.legacy_path, &self.path, &mut legacy.history)?;
        transaction
            .execute_batch(
                "CREATE TABLE history (id TEXT PRIMARY KEY NOT NULL, payload TEXT NOT NULL) WITHOUT ROWID;
                 CREATE TABLE history_meta (singleton INTEGER PRIMARY KEY CHECK(singleton = 1),
                   revision INTEGER NOT NULL);
                 INSERT INTO history_meta VALUES (1, 1);",
            )
            .map_err(storage_error)?;
        initialize_search_index(&transaction)?;
        replace_contents(&transaction, &[], &legacy.history)?;
        let (_, imported) = read_snapshot(&transaction)?;
        if imported != legacy.history {
            return Err("historyMigrationVerificationFailed".into());
        }
        if history_file_fingerprint(&self.legacy_path)
            .map_err(|_| "historyMigrationSourceUnavailable")?
            != legacy.fingerprint
            || history_file_fingerprint(&settings_path)
                .map_err(|_| "historyMigrationSettingsUnavailable")?
                != settings_fingerprint
        {
            return Err("historyMigrationSourceChanged".into());
        }
        transaction
            .pragma_update(None, "user_version", SCHEMA_VERSION)
            .map_err(storage_error)?;
        transaction.commit().map_err(storage_error)
    }

    pub(crate) fn revision(&self) -> Result<i64, String> {
        read_revision(&self.connect()?)
    }

    pub(crate) fn load(&self) -> Result<(i64, Vec<HistoryEntry>), String> {
        let mut connection = self.connect()?;
        let transaction = connection.transaction().map_err(storage_error)?;
        read_snapshot(&transaction)
    }

    pub(crate) fn begin_write(&self) -> Result<SqliteHistoryWrite<'_>, String> {
        self.begin_write_cached(None)
    }

    pub(crate) fn begin_write_cached(
        &self,
        cached: Option<(i64, &Arc<Vec<HistoryEntry>>)>,
    ) -> Result<SqliteHistoryWrite<'_>, String> {
        let connection = self.connect()?;
        connection
            .execute_batch("BEGIN IMMEDIATE")
            .map_err(storage_error)?;
        // Check only after acquiring the writer lock. A CLI commit can race the desktop.
        let revision = read_revision(&connection)?;
        let entries = match cached {
            Some((seen, entries)) if seen == revision => Arc::clone(entries),
            _ => Arc::new(read_entries(&connection)?),
        };
        let original = (revision, entries);
        Ok(SqliteHistoryWrite {
            connection,
            path: &self.path,
            original,
        })
    }

    pub(crate) fn matching_ids(
        &self,
        query: &str,
        expected_revision: i64,
    ) -> Result<Option<HashSet<String>>, String> {
        if query.chars().take(3).count() < 3 || query.contains('\0') {
            return Ok(None);
        }
        let mut connection = self.connect()?;
        let transaction = connection.transaction().map_err(storage_error)?;
        if read_revision(&transaction)? != expected_revision {
            return Ok(None);
        }
        let expression = format!("\"{}\"", query.replace('"', "\"\""));
        let mut statement = transaction
            .prepare(
                "SELECT m.id FROM history_search
             JOIN history_search_map m ON m.rowid = history_search.rowid
             WHERE history_search MATCH ?1
             UNION ALL SELECT id FROM history_search_map WHERE needs_scan = 1",
            )
            .map_err(storage_error)?;
        let ids = statement
            .query_map([expression], |row| row.get::<_, String>(0))
            .map_err(storage_error)?
            .collect::<rusqlite::Result<_>>()
            .map_err(storage_error)?;
        Ok(Some(ids))
    }

    pub(crate) fn export_legacy(&self, directory: &Path) -> Result<usize, String> {
        let write = self.begin_write()?;
        let mut entries = write.original.1.as_ref().clone();
        // Require a fresh directory so neither a live store nor a previous
        // recovery archive can be overwritten.
        fs::create_dir(directory).map_err(|_| "historyExportDirectoryUnavailable")?;
        let target = directory.join("history.json");
        transfer_image_assets(&self.path, &target, &mut entries)?;
        let serialized = serde_json::to_vec_pretty(&entries).map_err(|_| "historyEncodeFailed")?;
        write_bytes_atomically(&target, &serialized).map_err(|_| "historyExportWriteFailed")?;
        Ok(entries.len())
    }
}

pub(crate) struct SqliteHistoryWrite<'a> {
    connection: Connection,
    path: &'a Path,
    original: (i64, Arc<Vec<HistoryEntry>>),
}

impl SqliteHistoryWrite<'_> {
    pub(crate) fn load(&self) -> (i64, Arc<Vec<HistoryEntry>>) {
        self.original.clone()
    }

    pub(crate) fn commit(mut self, entries: &[HistoryEntry]) -> Result<i64, String> {
        replace_contents(&self.connection, &self.original.1, entries)?;
        let revision = self
            .original
            .0
            .checked_add(1)
            .ok_or("historyRevisionExhausted")?;
        self.connection
            .execute(
                "UPDATE history_meta SET revision = ?1 WHERE singleton = 1",
                [revision],
            )
            .map_err(storage_error)?;
        self.connection
            .execute_batch("COMMIT")
            .map_err(storage_error)?;
        // Cleanup locks against the next commit and uses its current references,
        // because that writer may have already taken the SQLite write lock.
        let cleaned = (|| {
            let transaction = self
                .connection
                .transaction_with_behavior(TransactionBehavior::Immediate)
                .map_err(storage_error)?;
            // Usually the committing snapshot is still current. Avoid parsing every
            // JSON payload again while holding the lock for asset cleanup.
            if read_revision(&transaction)? == revision {
                return cleanup_unused_image_assets_for_history_path(self.path, entries);
            }
            let mut paths = transaction
                .prepare(
                    "SELECT json_extract(payload, '$.imagePath') FROM history
                 WHERE json_extract(payload, '$.kind') = 'image'",
                )
                .map_err(storage_error)?;
            let used = paths
                .query_map([], |row| row.get::<_, String>(0))
                .map_err(storage_error)?
                .collect::<rusqlite::Result<Vec<_>>>()
                .map_err(storage_error)?;
            cleanup_unreferenced_image_paths(self.path, used.into_iter().map(PathBuf::from))
        })();
        if cleaned.is_err() {
            crate::diagnostics::log_error_initialized("history", "historyImageCleanupDeferred");
        }
        Ok(revision)
    }
}

fn schema_version(connection: &Connection) -> Result<i64, String> {
    connection
        .pragma_query_value(None, "user_version", |row| row.get(0))
        .map_err(storage_error)
}

fn read_revision(connection: &Connection) -> Result<i64, String> {
    connection
        .query_row(
            "SELECT revision FROM history_meta WHERE singleton = 1",
            [],
            |row| row.get(0),
        )
        .map_err(storage_error)
}

fn read_snapshot(connection: &Connection) -> Result<(i64, Vec<HistoryEntry>), String> {
    Ok((read_revision(connection)?, read_entries(connection)?))
}

fn read_entries(connection: &Connection) -> Result<Vec<HistoryEntry>, String> {
    let mut statement = connection
        .prepare("SELECT payload FROM history")
        .map_err(storage_error)?;
    let mut rows = statement.query([]).map_err(storage_error)?;
    let mut history = Vec::new();
    while let Some(row) = rows.next().map_err(storage_error)? {
        let payload = row
            .get_ref(0)
            .map_err(storage_error)?
            .as_str()
            .map_err(|_| "historyEntryInvalid")?;
        history.push(serde_json::from_str(payload).map_err(|_| "historyEntryInvalid")?);
    }
    sanitize_and_sort_history(&mut history);
    Ok(history)
}

fn replace_contents(
    connection: &Connection,
    original: &[HistoryEntry],
    history: &[HistoryEntry],
) -> Result<(), String> {
    let desired_ids: HashSet<_> = history.iter().map(HistoryEntry::id).collect();
    if desired_ids.len() != history.len() {
        return Err("historyDuplicateId".into());
    }
    let current: HashMap<_, _> = original.iter().map(|entry| (entry.id(), entry)).collect();
    let mut delete = connection
        .prepare("DELETE FROM history WHERE id = ?1")
        .map_err(storage_error)?;
    for id in current.keys().filter(|id| !desired_ids.contains(*id)) {
        connection.execute(
            "DELETE FROM history_search WHERE rowid = (SELECT rowid FROM history_search_map WHERE id = ?1)",
            [id],
        ).map_err(storage_error)?;
        connection
            .execute("DELETE FROM history_search_map WHERE id = ?1", [id])
            .map_err(storage_error)?;
        delete.execute([id]).map_err(storage_error)?;
    }
    let mut upsert = connection
        .prepare(
            "INSERT INTO history(id, payload) VALUES (?1, ?2) ON CONFLICT(id)
         DO UPDATE SET payload = excluded.payload WHERE history.payload <> excluded.payload",
        )
        .map_err(storage_error)?;
    for entry in history {
        if current
            .get(entry.id())
            .is_some_and(|previous| *previous == entry)
        {
            continue;
        }
        let payload = serde_json::to_string(entry).map_err(|_| "historyEncodeFailed")?;
        if upsert
            .execute(params![entry.id(), payload])
            .map_err(storage_error)?
            != 0
        {
            replace_search_document(connection, entry)?;
        }
    }
    Ok(())
}

fn initialize_search_index(connection: &Connection) -> Result<(), String> {
    connection.execute_batch(
        "CREATE TABLE history_search_map (rowid INTEGER PRIMARY KEY, id TEXT UNIQUE NOT NULL, needs_scan INTEGER NOT NULL);
         CREATE VIRTUAL TABLE history_search USING fts5(desktop, cli, tokenize='trigram case_sensitive 1');",
    ).map_err(storage_error)
}

fn replace_search_document(connection: &Connection, entry: &HistoryEntry) -> Result<(), String> {
    let (desktop, cli) = search_documents(entry, false);
    let needs_scan = desktop.contains('\0') || cli.contains('\0');
    let rowid: i64 = connection
        .query_row(
            "INSERT INTO history_search_map(id, needs_scan) VALUES (?1, ?2)
          ON CONFLICT(id) DO UPDATE SET needs_scan = excluded.needs_scan RETURNING rowid",
            params![entry.id(), needs_scan],
            |row| row.get(0),
        )
        .map_err(storage_error)?;
    connection
        .execute("DELETE FROM history_search WHERE rowid = ?1", [rowid])
        .map_err(storage_error)?;
    if !needs_scan {
        connection
            .execute(
                "INSERT INTO history_search(rowid, desktop, cli) VALUES (?1, ?2, ?3)",
                params![rowid, desktop, cli],
            )
            .map_err(storage_error)?;
    }
    Ok(())
}

fn transfer_image_assets(
    source: &Path,
    target: &Path,
    entries: &mut [HistoryEntry],
) -> Result<(), String> {
    let source_root = history_assets_dir_for_history_path(source)
        .join("images")
        .canonicalize();
    let target_root = history_assets_dir_for_history_path(target).join("images");
    for entry in entries {
        let HistoryEntry::Image {
            common, image_path, ..
        } = entry
        else {
            continue;
        };
        let accessible = match Path::new(image_path).canonicalize() {
            Ok(asset) => {
                if !source_root
                    .as_ref()
                    .is_ok_and(|root| asset.starts_with(root))
                {
                    return Err("historyMigrationAssetOutsideStore".into());
                }
                let bytes = fs::read(asset).map_err(|_| "historyMigrationAssetUnreadable")?;
                if !bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
                    return Err("historyMigrationAssetInvalid".into());
                }
                let dest = target_root.join(format!("import-{}.png", hash_hex(&bytes)));
                write_bytes_atomically(&dest, &bytes)
                    .map_err(|_| "historyMigrationAssetWriteFailed")?;
                dest
            }
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                crate::diagnostics::log_error_initialized(
                    "history",
                    "historyMigrationImageMissing",
                );
                target_root.join(format!("missing-{}.png", hash_hex(common.id.as_bytes())))
            }
            Err(_) => return Err("historyMigrationAssetUnreadable".into()),
        };
        *image_path = accessible
            .into_os_string()
            .into_string()
            .map_err(|_| "historyMigrationAssetPathInvalid")?;
    }
    Ok(())
}

fn storage_error(error: Error) -> String {
    match error.sqlite_error_code() {
        Some(ErrorCode::DatabaseBusy | ErrorCode::DatabaseLocked) => "historyBusy",
        Some(ErrorCode::DiskFull) => "historyDiskFull",
        Some(ErrorCode::ReadOnly) => "historyReadOnly",
        Some(ErrorCode::DatabaseCorrupt | ErrorCode::NotADatabase) => "historyInvalid",
        _ => "historyUnavailable",
    }
    .into()
}

#[cfg(test)]
mod tests;
