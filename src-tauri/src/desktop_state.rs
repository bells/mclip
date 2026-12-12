//! Desktop-only in-memory state with durable, revisioned history transactions.
//!
//! The desktop and CLI share the durable write boundary in `history`.

use std::path::PathBuf;
use std::sync::{Arc, Mutex, MutexGuard};

use crate::diagnostics::log_error_initialized;
use crate::history::{
    clear_history_keep_pinned_result, merge_history_result, remove_history_item_result,
    replace_text_history_item_result, set_history_item_pinned_result,
    toggle_history_item_pinned_result, trim_history_result, HistoryEntry, HistoryFileFingerprint,
    HistoryMutationResult, PinMutationError,
};
use crate::history_query::{HistoryPage, HistoryQuery};
use crate::history_store::{HistoryStore, HistoryStoreRevision, StoredHistory};
use crate::image_cache::ImageDataCache;
use crate::settings::{AppSettings, HistoryTypes};

#[derive(Debug, Clone, PartialEq)]
pub struct DesktopHistorySnapshot {
    pub revision: u64,
    pub history: Arc<Vec<HistoryEntry>>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct DesktopHistoryMutation {
    pub previous_snapshot: DesktopHistorySnapshot,
    pub snapshot: DesktopHistorySnapshot,
    pub changed: bool,
    pub external_reloaded: bool,
}

#[derive(Debug, Default)]
struct DesktopHistoryState {
    revision: u64,
    loaded: Option<StoredHistory>,
    pending_external_revision: Option<u64>,
}

#[derive(Debug)]
struct DesktopStateInner {
    history: Mutex<DesktopHistoryState>,
    settings: Mutex<AppSettings>,
}

#[derive(Debug, Clone)]
pub struct DesktopStateRepository {
    store: HistoryStore,
    image_cache: Option<ImageDataCache>,
    inner: Arc<DesktopStateInner>,
}

impl DesktopStateRepository {
    #[cfg(test)]
    pub fn new(history_path: PathBuf, settings: AppSettings) -> Self {
        Self::with_image_cache(HistoryStore::Json(history_path), settings, None)
    }

    fn with_image_cache(
        store: HistoryStore,
        settings: AppSettings,
        image_cache: Option<ImageDataCache>,
    ) -> Self {
        Self {
            store,
            image_cache,
            inner: Arc::new(DesktopStateInner {
                history: Mutex::new(DesktopHistoryState::default()),
                settings: Mutex::new(settings.sanitize()),
            }),
        }
    }

    pub fn for_app(
        store: HistoryStore,
        settings: AppSettings,
        image_cache: ImageDataCache,
    ) -> Self {
        Self::with_image_cache(store, settings, Some(image_cache))
    }

    pub fn image_dir(&self) -> PathBuf {
        self.store.image_dir()
    }

    pub fn settings(&self) -> Result<AppSettings, String> {
        self.inner
            .settings
            .lock()
            .map(|settings| settings.clone())
            .map_err(|error| error.to_string())
    }

    pub fn history_types(&self) -> Result<HistoryTypes, String> {
        self.inner
            .settings
            .lock()
            .map(|settings| settings.enabled_history_types.clone())
            .map_err(|error| error.to_string())
    }

    pub fn commit_settings(&self, settings: AppSettings) -> Result<AppSettings, String> {
        let settings = settings.sanitize();
        *self
            .inner
            .settings
            .lock()
            .map_err(|error| error.to_string())? = settings.clone();
        Ok(settings)
    }

    pub fn history_snapshot(&self) -> Result<DesktopHistorySnapshot, String> {
        let mut state = self.lock_history()?;
        if !self.ensure_history_loaded(&mut state)? {
            self.reload_external_change(&mut state)?;
        }
        Ok(snapshot_from_state(&state))
    }

    pub(crate) fn history_page(&self, query: &HistoryQuery) -> Result<HistoryPage, String> {
        let masking = self.settings()?.mask_sensitive_content;
        let mut state = self.lock_history()?;
        if !self.ensure_history_loaded(&mut state)? {
            self.reload_external_change(&mut state)?;
        }
        let loaded = state.loaded.as_ref().ok_or("historyUnavailable")?;
        let candidates = if query.text.len() <= 16_384 {
            self.store.search_candidates(
                &query.text.trim().to_lowercase(),
                !masking,
                &loaded.revision,
            )
        } else {
            None
        };
        query.page(
            &loaded.entries,
            state.revision,
            !masking,
            candidates.as_ref(),
        )
    }

    pub(crate) fn history_detail(
        &self,
        id: &str,
        expected_revision: u64,
    ) -> Result<Option<HistoryEntry>, String> {
        let masking = self.settings()?.mask_sensitive_content;
        let mut state = self.lock_history()?;
        if !self.ensure_history_loaded(&mut state)? {
            self.reload_external_change(&mut state)?;
        }
        if state.revision != expected_revision {
            return Err("historyRevisionStale".into());
        }
        Ok(state
            .loaded
            .as_ref()
            .and_then(|loaded| loaded.entries.iter().find(|entry| entry.id() == id))
            .map(|entry| {
                if masking {
                    entry.masked_for_presentation()
                } else {
                    entry.clone()
                }
            }))
    }

    pub fn history_revision(&self) -> Result<(u64, Option<u64>), String> {
        let mut state = self.lock_history()?;
        if !self.ensure_history_loaded(&mut state)? {
            self.reload_external_change(&mut state)?;
        }
        Ok((state.revision, state.pending_external_revision.take()))
    }

    pub fn refresh_history_snapshot(&self) -> Result<DesktopHistoryMutation, String> {
        let mut state = self.lock_history()?;
        let initial_load = self.ensure_history_loaded(&mut state)?;
        let previous_snapshot = snapshot_from_state(&state);
        let external_reloaded = !initial_load && self.reload_external_change(&mut state)?;
        Ok(DesktopHistoryMutation {
            previous_snapshot,
            snapshot: snapshot_from_state(&state),
            changed: external_reloaded,
            external_reloaded,
        })
    }

    pub fn find_history_item(&self, id: &str) -> Result<Option<HistoryEntry>, String> {
        let mut state = self.lock_history()?;
        if !self.ensure_history_loaded(&mut state)? {
            self.reload_external_change(&mut state)?;
        }
        Ok(state
            .loaded
            .as_ref()
            .and_then(|loaded| loaded.entries.iter().find(|item| item.id() == id).cloned()))
    }

    #[cfg(test)]
    fn merge_history_entry(
        &self,
        entry: HistoryEntry,
        max_history_count: usize,
    ) -> Result<DesktopHistoryMutation, String> {
        self.merge_history_entry_with(|| Ok(entry), max_history_count)
    }

    pub fn merge_history_entry_with(
        &self,
        prepare_entry: impl FnOnce() -> Result<HistoryEntry, String>,
        max_history_count: usize,
    ) -> Result<DesktopHistoryMutation, String> {
        self.mutate_history_fallible(|history| {
            Ok(merge_history_result(
                history,
                prepare_entry()?,
                max_history_count,
            ))
        })
    }

    pub fn delete_history_item(&self, id: &str) -> Result<DesktopHistoryMutation, String> {
        self.mutate_history(|history| remove_history_item_result(history, id))
    }

    pub fn trim_history(&self, max_history_count: usize) -> Result<DesktopHistoryMutation, String> {
        self.mutate_history(|history| trim_history_result(history, max_history_count))
    }

    pub fn clear_history(&self) -> Result<DesktopHistoryMutation, String> {
        self.mutate_history(|history| HistoryMutationResult {
            changed: !history.is_empty() || self.store.has_legacy_file(),
            history: Vec::new(),
        })
    }

    pub fn clear_history_keep_pinned(&self) -> Result<DesktopHistoryMutation, String> {
        self.mutate_history(clear_history_keep_pinned_result)
    }

    pub fn set_history_item_pinned(
        &self,
        id: &str,
        is_pinned: bool,
        pinned_at: u64,
    ) -> Result<DesktopHistoryMutation, PinMutationError> {
        let settings = self.settings()?;
        self.mutate_history_with_error(|history| {
            set_history_item_pinned_result(
                history,
                id,
                is_pinned,
                pinned_at,
                settings.max_history_count as usize,
                settings.max_pinned_items,
            )
        })
    }

    pub fn toggle_history_item_pinned(
        &self,
        id: &str,
        pinned_at: u64,
    ) -> Result<DesktopHistoryMutation, PinMutationError> {
        let settings = self.settings()?;
        self.mutate_history_with_error(|history| {
            toggle_history_item_pinned_result(
                history,
                id,
                pinned_at,
                settings.max_history_count as usize,
                settings.max_pinned_items,
            )
        })
    }

    pub fn reclassify_sensitive_history(&self) -> Result<DesktopHistoryMutation, String> {
        self.mutate_history(crate::history::reclassify_sensitive_history_result)
    }

    pub fn replace_history_text(
        &self,
        id: &str,
        text: String,
    ) -> Result<DesktopHistoryMutation, String> {
        let max_history_count = self.settings()?.max_history_count as usize;
        self.mutate_history_fallible(|history| {
            replace_text_history_item_result(history, id, text, max_history_count)
        })
    }

    fn mutate_history(
        &self,
        mutation: impl FnOnce(Vec<HistoryEntry>) -> HistoryMutationResult,
    ) -> Result<DesktopHistoryMutation, String> {
        self.mutate_history_fallible(|history| Ok(mutation(history)))
    }

    fn mutate_history_fallible(
        &self,
        mutation: impl FnOnce(Vec<HistoryEntry>) -> Result<HistoryMutationResult, String>,
    ) -> Result<DesktopHistoryMutation, String> {
        self.mutate_history_with_error(mutation)
    }

    fn mutate_history_with_error<E: From<String>>(
        &self,
        mutation: impl FnOnce(Vec<HistoryEntry>) -> Result<HistoryMutationResult, E>,
    ) -> Result<DesktopHistoryMutation, E> {
        let mut state = self.lock_history()?;
        let write = self.store.begin_write_cached(state.loaded.as_ref())?;
        let loaded = write.load().map_err(|_error| match self.store {
            HistoryStore::Json(_) => "historyInvalid".to_string(),
            #[cfg(feature = "sqlite-history")]
            HistoryStore::Sqlite(_) => _error,
        })?;
        let external_reloaded = state
            .loaded
            .as_ref()
            .is_some_and(|previous| previous.revision != loaded.revision);
        if external_reloaded {
            let base_revision = state.revision;
            state.pending_external_revision.get_or_insert(base_revision);
        }
        if state.loaded.is_none() || external_reloaded {
            self.replace_loaded(&mut state, loaded);
        }
        let previous_snapshot = snapshot_from_state(&state);
        let current = previous_snapshot.history.as_ref().clone();
        let result = mutation(current)?;
        if !result.changed {
            return Ok(DesktopHistoryMutation {
                previous_snapshot,
                snapshot: snapshot_from_state(&state),
                changed: external_reloaded,
                external_reloaded,
            });
        }

        let revision = write.commit(&result.history)?;
        self.replace_loaded(
            &mut state,
            StoredHistory {
                entries: Arc::new(result.history),
                revision,
            },
        );

        Ok(DesktopHistoryMutation {
            previous_snapshot,
            snapshot: snapshot_from_state(&state),
            changed: true,
            external_reloaded,
        })
    }

    fn lock_history(&self) -> Result<MutexGuard<'_, DesktopHistoryState>, String> {
        self.inner.history.lock().map_err(|error| error.to_string())
    }

    fn replace_loaded(&self, state: &mut DesktopHistoryState, loaded: StoredHistory) {
        if let Some(image_cache) = &self.image_cache {
            image_cache.retain_history(&loaded.entries);
        }
        state.loaded = Some(loaded);
        state.revision = state.revision.saturating_add(1);
    }

    fn ensure_history_loaded(&self, state: &mut DesktopHistoryState) -> Result<bool, String> {
        if state.loaded.is_some() {
            return Ok(false);
        }
        self.replace_loaded(state, self.load_history_resilient()?);
        Ok(true)
    }

    fn reload_external_change(&self, state: &mut DesktopHistoryState) -> Result<bool, String> {
        let revision = self.store.revision()?;
        if state
            .loaded
            .as_ref()
            .is_some_and(|current| current.revision == revision)
        {
            return Ok(false);
        }
        let loaded = self.load_history_resilient()?;
        state
            .pending_external_revision
            .get_or_insert(state.revision);
        self.replace_loaded(state, loaded);
        Ok(true)
    }

    fn load_history_resilient(&self) -> Result<StoredHistory, String> {
        match self.store.load() {
            Ok(loaded) => Ok(loaded),
            Err(_) if matches!(self.store, HistoryStore::Json(_)) => {
                log_error_initialized("history", "historyReadFailed");
                Ok(StoredHistory {
                    entries: Arc::default(),
                    revision: self.store.revision().unwrap_or({
                        HistoryStoreRevision::Json(HistoryFileFingerprint {
                            exists: false,
                            byte_len: 0,
                            content_hash: None,
                        })
                    }),
                })
            }
            Err(error) => Err(error),
        }
    }
}

fn snapshot_from_state(state: &DesktopHistoryState) -> DesktopHistorySnapshot {
    DesktopHistorySnapshot {
        revision: state.revision,
        history: state
            .loaded
            .as_ref()
            .map(|loaded| loaded.entries.clone())
            .unwrap_or_default(),
    }
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::path::PathBuf;
    use std::sync::atomic::{AtomicU64, Ordering};
    use std::time::{SystemTime, UNIX_EPOCH};

    use crate::history::{
        load_history_from_path, merge_text_history_item, persist_history_to_path, HistoryEntry,
        HistoryEntryCommon,
    };
    use crate::image_cache::ImageDataCache;
    use crate::settings::AppSettings;

    use super::DesktopStateRepository;
    use crate::history_store::HistoryStore;

    static NEXT_PATH_ID: AtomicU64 = AtomicU64::new(0);

    fn unique_path(label: &str) -> PathBuf {
        let timestamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let id = NEXT_PATH_ID.fetch_add(1, Ordering::Relaxed);
        std::env::temp_dir()
            .join(format!(
                "mclip-desktop-state-{}-{timestamp}-{id}",
                std::process::id()
            ))
            .join(format!("{label}.json"))
    }

    fn text_entry(text: &str) -> crate::history::HistoryEntry {
        merge_text_history_item(Vec::new(), text.to_string(), None, 10).1
    }

    fn image_entry(path: &std::path::Path, label: &str) -> HistoryEntry {
        HistoryEntry::Image {
            common: HistoryEntryCommon {
                id: format!("image-{label}"),
                display_text: label.to_string(),
                first_copied_at: 1,
                last_copied_at: 1,
                source_app: None,
                copy_count: 1,
                is_pinned: false,
                pinned_at: None,
            },
            image_path: path.to_string_lossy().into_owned(),
            width: 1,
            height: 1,
            byte_size: 4,
            content_hash: label.to_string(),
        }
    }

    #[test]
    fn pin_limit_serializes_concurrent_mutations_and_uses_committed_settings() {
        use crate::history::PinMutationError;
        let path = unique_path("pin-race");
        let entries = (0..13)
            .map(|i| text_entry(&format!("entry-{i}")))
            .collect::<Vec<_>>();
        let ids = entries
            .iter()
            .map(|entry| entry.id().to_string())
            .collect::<Vec<_>>();
        persist_history_to_path(&path, &entries).unwrap();
        let repository = DesktopStateRepository::new(path.clone(), AppSettings::default());
        for id in &ids[..9] {
            repository.set_history_item_pinned(id, true, 100).unwrap();
        }
        let barrier = std::sync::Arc::new(std::sync::Barrier::new(2));
        let results = std::thread::scope(|scope| {
            let handles = ids[9..11]
                .iter()
                .map(|id| {
                    let repository = repository.clone();
                    let barrier = barrier.clone();
                    scope.spawn(move || {
                        barrier.wait();
                        repository.set_history_item_pinned(id, true, 200)
                    })
                })
                .collect::<Vec<_>>();
            handles
                .into_iter()
                .map(|handle| handle.join().unwrap())
                .collect::<Vec<_>>()
        });
        assert_eq!(results.iter().filter(|result| result.is_ok()).count(), 1);
        assert!(results.iter().any(|result| matches!(
            result,
            Err(PinMutationError::PinLimitReached {
                current: 10,
                max: 10
            })
        )));
        repository
            .commit_settings(AppSettings {
                max_pinned_items: 5,
                ..AppSettings::default()
            })
            .unwrap();
        let before = repository.history_snapshot().unwrap();
        let bytes = fs::read(&path).unwrap();
        assert!(matches!(
            repository.set_history_item_pinned(&ids[12], true, 300),
            Err(PinMutationError::PinLimitReached {
                current: 10,
                max: 5
            })
        ));
        assert_eq!(repository.history_snapshot().unwrap(), before);
        assert_eq!(fs::read(&path).unwrap(), bytes);
        assert!(
            !repository
                .set_history_item_pinned(&ids[0], true, 400)
                .unwrap()
                .changed
        );
        repository
            .set_history_item_pinned(&ids[0], false, 500)
            .unwrap();
        repository
            .commit_settings(AppSettings {
                max_pinned_items: 20,
                ..AppSettings::default()
            })
            .unwrap();
        assert!(
            repository
                .set_history_item_pinned(&ids[12], true, 600)
                .unwrap()
                .changed
        );
        fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }

    #[test]
    fn legacy_pins_and_image_assets_survive_lower_admission_limit() {
        let path = unique_path("legacy-pins");
        let asset = path
            .parent()
            .unwrap()
            .join("history-assets/images/kept.png");
        fs::create_dir_all(asset.parent().unwrap()).unwrap();
        fs::write(&asset, b"fixture-image").unwrap();
        let mut entries = (0..99)
            .map(|i| text_entry(&format!("legacy-{i}")))
            .collect::<Vec<_>>();
        entries.push(image_entry(&asset, "legacy"));
        for entry in &mut entries {
            entry.common_mut().is_pinned = true;
            entry.common_mut().pinned_at = Some(1);
        }
        crate::history::sanitize_and_sort_history(&mut entries);
        persist_history_to_path(&path, &entries).unwrap();
        let bytes = fs::read(&path).unwrap();
        let repository = DesktopStateRepository::new(
            path.clone(),
            AppSettings {
                max_pinned_items: 5,
                ..AppSettings::default()
            },
        );
        assert_eq!(*repository.history_snapshot().unwrap().history, entries);
        assert_eq!(fs::read(&path).unwrap(), bytes);
        repository
            .merge_history_entry(text_entry("ordinary"), 10)
            .unwrap();
        repository
            .merge_history_entry(text_entry("legacy-0"), 10)
            .unwrap();
        repository.trim_history(10).unwrap();
        assert_eq!(
            repository
                .history_snapshot()
                .unwrap()
                .history
                .iter()
                .filter(|e| e.is_pinned())
                .count(),
            100
        );
        assert_eq!(fs::read(&asset).unwrap(), b"fixture-image");
        fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }

    #[test]
    fn history_snapshot_loads_lazily_and_keeps_a_stable_revision() {
        let path = unique_path("lazy");
        persist_history_to_path(&path, &[text_entry("first")]).unwrap();
        let repository = DesktopStateRepository::new(path.clone(), AppSettings::default());

        let first = repository.history_snapshot().unwrap();
        let second = repository.history_snapshot().unwrap();

        assert_eq!(first.revision, 1);
        assert_eq!(second, first);
        fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }

    #[test]
    fn single_item_reads_reconcile_external_changes_and_do_not_write_history() {
        let path = unique_path("lookup");
        let first = text_entry("first");
        let second = text_entry("second");
        persist_history_to_path(&path, std::slice::from_ref(&first)).unwrap();
        let repository = DesktopStateRepository::new(path.clone(), AppSettings::default());
        assert_eq!(
            repository.find_history_item(first.id()).unwrap(),
            Some(first.clone())
        );
        let bytes = fs::read(&path).unwrap();
        assert_eq!(repository.find_history_item("missing").unwrap(), None);
        assert_eq!(fs::read(&path).unwrap(), bytes);
        persist_history_to_path(&path, std::slice::from_ref(&second)).unwrap();
        assert_eq!(repository.find_history_item(first.id()).unwrap(), None);
        assert_eq!(
            repository.find_history_item(second.id()).unwrap(),
            Some(second)
        );
        assert_eq!(repository.history_snapshot().unwrap().revision, 2);
        fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }

    #[test]
    fn five_thousand_ordinary_entries_retain_pins_and_support_concurrent_writes_and_last_page() {
        let path = unique_path("retention5000");
        let mut entries = (0..5_000)
            .map(|i| {
                let mut entry = text_entry(&format!("检索-{i}"));
                entry.common_mut().first_copied_at = i + 1;
                entry.common_mut().last_copied_at = i + 1;
                entry
            })
            .collect::<Vec<_>>();
        let mut pin = text_entry("pinned");
        pin.common_mut().is_pinned = true;
        pin.common_mut().pinned_at = Some(1);
        let pin_id = pin.id().to_string();
        entries.push(pin);
        persist_history_to_path(&path, &entries).unwrap();
        let store = HistoryStore::for_app(path.clone());
        let repository = DesktopStateRepository::with_image_cache(
            store.clone(),
            AppSettings {
                max_history_count: 5_000,
                ..AppSettings::default()
            },
            None,
        );
        let before = repository.history_snapshot().unwrap();
        let oldest_id = before
            .history
            .iter()
            .rev()
            .find(|entry| !entry.is_pinned())
            .unwrap()
            .id()
            .to_string();
        let inserted = text_entry("检索-desktop");
        let inserted_id = inserted.id().to_string();
        let limit = repository.settings().unwrap().max_history_count as usize;
        let barrier = std::sync::Barrier::new(2);
        let cli_id = std::thread::scope(|scope| {
            let writer = &barrier;
            let external = scope.spawn(move || {
                writer.wait();
                let write = store.begin_write().unwrap();
                let (next, added) = merge_text_history_item(
                    write.load().unwrap().into_entries(),
                    "检索-cli".to_string(),
                    None,
                    limit,
                );
                write.commit(&next).unwrap();
                added.id().to_string()
            });
            barrier.wait();
            repository.merge_history_entry(inserted, limit).unwrap();
            external.join().unwrap()
        });
        let snapshot = repository.history_snapshot().unwrap();
        assert_eq!(snapshot.history.len(), 5_001);
        assert_eq!(
            snapshot
                .history
                .iter()
                .filter(|entry| !entry.is_pinned())
                .count(),
            5_000
        );
        assert!(repository
            .find_history_item(&pin_id)
            .unwrap()
            .unwrap()
            .is_pinned());
        assert!(repository
            .find_history_item(&inserted_id)
            .unwrap()
            .is_some());
        assert!(repository.find_history_item(&cli_id).unwrap().is_some());
        assert!(repository.find_history_item(&oldest_id).unwrap().is_none());
        let last = repository
            .history_page(&crate::history_query::HistoryQuery {
                text: "检索".into(),
                kind: None,
                pinned: None,
                offset: 4_950,
                limit: 50,
                expected_revision: Some(snapshot.revision),
            })
            .unwrap();
        assert_eq!(last.matched_ordinary_count, 5_000);
        assert_eq!(last.entries.len(), 50);
        assert_eq!(last.entries.last().unwrap().position, 5_000);
        assert_eq!(last.next_offset, None);
        fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }

    #[test]
    fn history_types_reads_current_committed_settings() {
        let repository = DesktopStateRepository::new(unique_path("types"), AppSettings::default());
        let mut settings = repository.settings().unwrap();
        settings.enabled_history_types.image = false;
        settings.ignored_source_app_ids = vec!["org.fixture.app".to_string()];
        repository.commit_settings(settings.clone()).unwrap();
        assert_eq!(
            repository.history_types().unwrap(),
            settings.enabled_history_types
        );
    }

    #[test]
    fn text_replacement_advances_one_revision_and_errors_leave_state_unchanged() {
        let path = unique_path("replace-text");
        let entry = text_entry("before");
        let id = entry.id().to_string();
        persist_history_to_path(&path, &[entry]).unwrap();
        let repository = DesktopStateRepository::new(path.clone(), AppSettings::default());
        let initial = repository.history_snapshot().unwrap();

        let mutation = repository
            .replace_history_text(&id, "after".to_string())
            .unwrap();
        assert!(mutation.changed);
        assert_eq!(mutation.previous_snapshot.revision, initial.revision);
        assert_eq!(mutation.snapshot.revision, initial.revision + 1);
        assert_eq!(mutation.snapshot.history[0].id(), id);

        let error = repository
            .replace_history_text("missing", "never written".to_string())
            .unwrap_err();
        assert_eq!(error, "historyItemNotFound");
        let after_error = repository.history_snapshot().unwrap();
        assert_eq!(after_error, mutation.snapshot);
        fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }

    #[test]
    fn history_snapshot_reconciles_an_external_cli_deletion() {
        let path = unique_path("external-delete");
        persist_history_to_path(&path, &[text_entry("initial")]).unwrap();
        let repository = DesktopStateRepository::new(path.clone(), AppSettings::default());
        let initial = repository.history_snapshot().unwrap();

        fs::remove_file(&path).unwrap();
        let refreshed = repository.refresh_history_snapshot().unwrap();

        assert!(refreshed.external_reloaded);
        assert!(refreshed.changed);
        assert_eq!(refreshed.previous_snapshot, initial);
        assert!(refreshed.snapshot.history.is_empty());
        assert!(refreshed.snapshot.revision > initial.revision);
        fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }

    #[test]
    fn external_revision_is_reported_after_another_read_already_reconciled() {
        let path = unique_path("external-invalidation");
        let entry = text_entry("deleted elsewhere");
        let id = entry.id().to_owned();
        persist_history_to_path(&path, &[entry]).unwrap();
        let repo = DesktopStateRepository::new(path.clone(), AppSettings::default());
        let original = repo.history_revision().unwrap().0;

        fs::remove_file(&path).unwrap();
        assert_eq!(repo.find_history_item(&id).unwrap(), None);
        let (current, external) = repo.history_revision().unwrap();
        assert!(current > original);
        assert_eq!(external, Some(original));
        assert_eq!(repo.history_revision().unwrap(), (current, None));
        fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }

    #[test]
    fn poisoned_history_repository_returns_an_error() {
        let path = unique_path("poisoned");
        let repository = DesktopStateRepository::new(path, AppSettings::default());
        let worker_repository = repository.clone();
        let worker = std::thread::spawn(move || {
            let _guard = worker_repository.inner.history.lock().unwrap();
            panic!("synthetic repository poison");
        });
        assert!(worker.join().is_err());

        assert!(repository.refresh_history_snapshot().is_err());
    }

    #[test]
    fn failed_persistence_does_not_advance_the_in_memory_revision() {
        let parent_file = unique_path("blocked-parent");
        fs::create_dir_all(parent_file.parent().unwrap()).unwrap();
        fs::write(&parent_file, "not a directory").unwrap();
        let path = parent_file.join("history.json");
        let repository = DesktopStateRepository::new(path, AppSettings::default());
        let before = repository.history_snapshot().unwrap();

        assert!(repository
            .merge_history_entry(text_entry("new"), 10)
            .is_err());
        let after = repository.history_snapshot().unwrap();
        assert_eq!(after, before);

        fs::remove_file(parent_file).unwrap();
    }

    #[test]
    fn corrupted_desktop_history_falls_back_to_empty_without_repeated_reload() {
        let path = unique_path("corrupted");
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(&path, "not-json").unwrap();
        let repository = DesktopStateRepository::new(path.clone(), AppSettings::default());

        let first = repository.history_snapshot().unwrap();
        let second = repository.history_snapshot().unwrap();

        assert!(first.history.is_empty());
        assert_eq!(second, first);
        assert_eq!(
            repository
                .merge_history_entry(text_entry("new"), 10)
                .unwrap_err(),
            "historyInvalid"
        );
        assert_eq!(fs::read(&path).unwrap(), b"not-json");
        fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }

    #[test]
    fn desktop_mutation_reloads_an_external_cli_change_before_persisting() {
        let path = unique_path("external-change");
        persist_history_to_path(&path, &[text_entry("initial")]).unwrap();
        let repository = DesktopStateRepository::new(path.clone(), AppSettings::default());
        let initial = repository.history_snapshot().unwrap();

        let mut external = load_history_from_path(&path).unwrap();
        external.insert(0, text_entry("from-cli"));
        persist_history_to_path(&path, &external).unwrap();

        let result = repository
            .merge_history_entry(text_entry("from-desktop"), 10)
            .unwrap();
        let labels = result
            .snapshot
            .history
            .iter()
            .map(|entry| entry.common().display_text.as_str())
            .collect::<Vec<_>>();

        assert!(result.snapshot.revision > initial.revision);
        assert_eq!(labels.last(), Some(&"initial"));
        assert!(labels[..2].contains(&"from-cli"));
        assert!(labels[..2].contains(&"from-desktop"));
        fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }

    #[test]
    fn concurrent_desktop_mutations_are_serialized_without_lost_entries() {
        let path = unique_path("concurrent");
        let repository = DesktopStateRepository::new(path.clone(), AppSettings::default());
        let workers = (0..8)
            .map(|index| {
                let repository = repository.clone();
                std::thread::spawn(move || {
                    repository
                        .merge_history_entry(text_entry(&format!("entry-{index}")), 20)
                        .unwrap();
                })
            })
            .collect::<Vec<_>>();

        for worker in workers {
            worker.join().unwrap();
        }

        let snapshot = repository.history_snapshot().unwrap();
        assert_eq!(snapshot.history.len(), 8);
        assert_eq!(snapshot.revision, 9);
        fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }

    #[test]
    fn history_delete_clear_and_trim_invalidate_image_cache_entries() {
        for operation in ["delete", "clear", "trim"] {
            let path = unique_path(operation);
            let image_root = path.parent().unwrap().join("history-assets/images");
            fs::create_dir_all(&image_root).unwrap();
            let first_path = image_root.join("first.png");
            let second_path = image_root.join("second.png");
            fs::write(&first_path, b"first").unwrap();
            fs::write(&second_path, b"second").unwrap();
            let first = image_entry(&first_path, "first");
            let second = image_entry(&second_path, "second");
            persist_history_to_path(&path, &[first.clone(), second.clone()]).unwrap();
            let cache = ImageDataCache::new(image_root);
            cache.get_base64(&first_path).unwrap();
            cache.get_base64(&second_path).unwrap();
            let before_bytes = cache.stats().retained_encoded_bytes;
            let repository = DesktopStateRepository::with_image_cache(
                HistoryStore::Json(path.clone()),
                AppSettings::default(),
                Some(cache.clone()),
            );
            repository.history_snapshot().unwrap();

            match operation {
                "delete" => {
                    repository.delete_history_item(second.id()).unwrap();
                }
                "clear" => {
                    repository.clear_history().unwrap();
                }
                "trim" => {
                    repository.trim_history(1).unwrap();
                }
                _ => unreachable!(),
            }

            let after_bytes = cache.stats().retained_encoded_bytes;
            assert!(after_bytes < before_bytes);
            if operation == "clear" {
                assert_eq!(after_bytes, 0);
            }
            fs::remove_dir_all(path.parent().unwrap()).unwrap();
        }
    }

    #[test]
    fn external_history_replace_invalidates_no_longer_referenced_cached_images() {
        let path = unique_path("external-image-replace");
        let image_root = path.parent().unwrap().join("history-assets/images");
        fs::create_dir_all(&image_root).unwrap();
        let old_path = image_root.join("old.png");
        let new_path = image_root.join("new.png");
        fs::write(&old_path, b"old").unwrap();
        fs::write(&new_path, b"new-and-different").unwrap();
        persist_history_to_path(&path, &[image_entry(&old_path, "old")]).unwrap();
        let cache = ImageDataCache::new(image_root);
        cache.get_base64(&old_path).unwrap();
        let repository = DesktopStateRepository::with_image_cache(
            HistoryStore::Json(path.clone()),
            AppSettings::default(),
            Some(cache.clone()),
        );
        repository.history_snapshot().unwrap();

        persist_history_to_path(&path, &[image_entry(&new_path, "new")]).unwrap();
        let mutation = repository.trim_history(10).unwrap();

        assert!(mutation.external_reloaded);
        assert_eq!(cache.stats().retained_encoded_bytes, 0);
        fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }
}
