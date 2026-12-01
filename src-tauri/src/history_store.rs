use std::collections::HashSet;
use std::path::{Path, PathBuf};

use crate::history::{
    history_assets_dir_for_history_path, history_file_fingerprint, load_history_file, HistoryEntry,
    HistoryFileFingerprint, JsonHistoryWrite,
};
#[cfg(feature = "sqlite-history")]
use crate::sqlite_history::{SqliteHistory, SqliteHistoryWrite};

#[derive(Clone, Debug)]
pub(crate) enum HistoryStore {
    Json(PathBuf),
    #[cfg(feature = "sqlite-history")]
    Sqlite(SqliteHistory),
}

#[derive(Clone, Debug, PartialEq)]
pub(crate) enum HistoryStoreRevision {
    Json(HistoryFileFingerprint),
    #[cfg(feature = "sqlite-history")]
    Sqlite(i64),
}

#[derive(Debug)]
pub(crate) struct StoredHistory {
    pub entries: Vec<HistoryEntry>,
    pub revision: HistoryStoreRevision,
}

pub(crate) enum HistoryWrite<'a> {
    Json(&'a Path, JsonHistoryWrite<'a>),
    #[cfg(feature = "sqlite-history")]
    Sqlite(SqliteHistoryWrite<'a>),
}

impl HistoryStore {
    pub(crate) fn for_app(legacy_path: PathBuf) -> Self {
        #[cfg(feature = "sqlite-history")]
        {
            Self::Sqlite(SqliteHistory::new(legacy_path))
        }
        #[cfg(not(feature = "sqlite-history"))]
        {
            Self::Json(legacy_path)
        }
    }

    pub(crate) fn settings_path(&self) -> PathBuf {
        match self {
            Self::Json(path) => path.with_file_name("settings.json"),
            #[cfg(feature = "sqlite-history")]
            Self::Sqlite(store) => store.settings_path(),
        }
    }

    pub(crate) fn image_dir(&self) -> PathBuf {
        let path = match self {
            Self::Json(path) => path.as_path(),
            #[cfg(feature = "sqlite-history")]
            Self::Sqlite(store) => store.path(),
        };
        history_assets_dir_for_history_path(path).join("images")
    }

    pub(crate) fn revision(&self) -> Result<HistoryStoreRevision, String> {
        match self {
            Self::Json(path) => history_file_fingerprint(path).map(HistoryStoreRevision::Json),
            #[cfg(feature = "sqlite-history")]
            Self::Sqlite(store) => store.revision().map(HistoryStoreRevision::Sqlite),
        }
    }

    pub(crate) fn load(&self) -> Result<StoredHistory, String> {
        match self {
            Self::Json(path) => load_json(path),
            #[cfg(feature = "sqlite-history")]
            Self::Sqlite(store) => store.load().map(sqlite_snapshot),
        }
    }

    pub(crate) fn has_legacy_file(&self) -> bool {
        matches!(self, Self::Json(path) if path.exists())
    }

    pub(crate) fn search_candidates(
        &self,
        _query: &str,
        _reveal: bool,
        _revision: &HistoryStoreRevision,
    ) -> Option<HashSet<String>> {
        #[cfg(feature = "sqlite-history")]
        if let (Self::Sqlite(store), HistoryStoreRevision::Sqlite(revision), false) =
            (self, _revision, _reveal)
        {
            return match store.matching_ids(_query, *revision) {
                Ok(ids) => ids,
                Err(_) => {
                    crate::diagnostics::log_error_initialized(
                        "history",
                        "historyIndexQueryDeferred",
                    );
                    None
                }
            };
        }
        None
    }

    pub(crate) fn begin_write(&self) -> Result<HistoryWrite<'_>, String> {
        match self {
            Self::Json(path) => {
                JsonHistoryWrite::begin(path).map(|lock| HistoryWrite::Json(path, lock))
            }
            #[cfg(feature = "sqlite-history")]
            Self::Sqlite(store) => store.begin_write().map(HistoryWrite::Sqlite),
        }
    }
}

impl HistoryWrite<'_> {
    pub(crate) fn load(&self) -> Result<StoredHistory, String> {
        match self {
            Self::Json(path, _) => load_json(path),
            #[cfg(feature = "sqlite-history")]
            Self::Sqlite(write) => Ok(sqlite_snapshot(write.load())),
        }
    }

    pub(crate) fn commit(self, entries: &[HistoryEntry]) -> Result<HistoryStoreRevision, String> {
        match self {
            Self::Json(_, write) => write.commit(entries).map(HistoryStoreRevision::Json),
            #[cfg(feature = "sqlite-history")]
            Self::Sqlite(write) => write.commit(entries).map(HistoryStoreRevision::Sqlite),
        }
    }
}

fn load_json(path: &Path) -> Result<StoredHistory, String> {
    load_history_file(path).map(|loaded| StoredHistory {
        entries: loaded.history,
        revision: HistoryStoreRevision::Json(loaded.fingerprint),
    })
}

#[cfg(feature = "sqlite-history")]
fn sqlite_snapshot((revision, entries): (i64, Vec<HistoryEntry>)) -> StoredHistory {
    StoredHistory {
        revision: HistoryStoreRevision::Sqlite(revision),
        entries,
    }
}
