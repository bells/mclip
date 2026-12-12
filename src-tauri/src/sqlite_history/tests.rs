use super::*;
use crate::history::merge_text_history_item;
use std::sync::atomic::{AtomicUsize, Ordering};

struct Fixture(PathBuf);

impl Fixture {
    fn new() -> Self {
        static NEXT: AtomicUsize = AtomicUsize::new(0);
        let root = std::env::temp_dir().join(format!(
            "mclip-sqlite-test-{}-{}",
            std::process::id(),
            NEXT.fetch_add(1, Ordering::Relaxed),
        ));
        fs::create_dir(&root).unwrap();
        Self(root)
    }

    fn legacy(&self) -> PathBuf {
        self.0.join("history.json")
    }
}

impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn append(history: Vec<HistoryEntry>, value: &str) -> Vec<HistoryEntry> {
    merge_text_history_item(history, value.to_string(), None, 1000).0
}

#[test]
fn bundled_sqlite_has_trigram_fts5_and_readers_see_committed_data_during_contention() {
    let fixture = Fixture::new();
    let store = SqliteHistory::new(fixture.legacy());
    let database = store.connect().unwrap();
    database
        .execute_batch(
            "CREATE VIRTUAL TABLE temp.query_fixture USING fts5(value, tokenize='trigram');
         INSERT INTO query_fixture VALUES('::user_id 检索词');",
        )
        .unwrap();
    let matches: usize = database
        .query_row(
            "SELECT count(*) FROM query_fixture WHERE query_fixture MATCH ?1",
            ["ser_id"],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(matches, 1);

    let write = store.begin_write().unwrap();
    assert_eq!(store.load().unwrap().0, 1);
    let started = std::time::Instant::now();
    assert_eq!(store.begin_write().err().unwrap(), "historyBusy");
    assert!(started.elapsed() >= Duration::from_millis(1900));
    assert!(started.elapsed() < Duration::from_secs(5));
    write.commit(&append(Vec::new(), "committed")).unwrap();
    assert_eq!(store.load().unwrap().1.len(), 1);
}

#[test]
fn migration_retries_invalid_source_preserves_legacy_and_exports_current_rows() {
    let fixture = Fixture::new();
    let legacy = fixture.legacy();
    let store = SqliteHistory::new(legacy.clone());
    fs::write(&legacy, b"invalid JSON").unwrap();
    assert_eq!(store.load().unwrap_err(), "historyMigrationSourceInvalid");
    assert_eq!(fs::read(&legacy).unwrap(), b"invalid JSON");

    let history = append(Vec::new(), "before migration");
    let original = serde_json::to_vec(&history).unwrap();
    fs::write(&legacy, &original).unwrap();
    assert_eq!(store.load().unwrap(), (1, history.clone()));
    assert_eq!(fs::read(&legacy).unwrap(), original);

    let write = store.begin_write().unwrap();
    assert_eq!(
        write.commit(&append(history, "after migration")).unwrap(),
        2
    );
    fs::write(&legacy, b"[\"old CLI writes here\"]").unwrap();
    assert_eq!(store.load().unwrap().1.len(), 2);

    let export = fixture.0.join("export");
    assert_eq!(store.export_legacy(&export).unwrap(), 2);
    assert_eq!(
        load_history_file(&export.join("history.json"))
            .unwrap()
            .history,
        store.load().unwrap().1
    );
    assert_eq!(
        store.export_legacy(&export).unwrap_err(),
        "historyExportDirectoryUnavailable"
    );
    assert_eq!(store.load().unwrap().0, 2);
}

#[test]
fn transaction_interruption_and_disk_full_preserve_committed_rows() {
    let fixture = Fixture::new();
    let store = SqliteHistory::new(fixture.legacy());
    let history = append(Vec::new(), "original");
    store.begin_write().unwrap().commit(&history).unwrap();
    let interrupted = store.begin_write().unwrap();
    replace_contents(&interrupted.connection, &history, &[]).unwrap();
    drop(interrupted);
    assert_eq!(store.load().unwrap(), (2, history.clone()));

    let failure = store.begin_write().unwrap();
    let page_count: u32 = failure
        .connection
        .pragma_query_value(None, "page_count", |row| row.get(0))
        .unwrap();
    failure
        .connection
        .pragma_update(None, "max_page_count", page_count)
        .unwrap();
    let oversized = append(history.clone(), &"fixture".repeat(100_000));
    assert_eq!(failure.commit(&oversized).unwrap_err(), "historyDiskFull");
    assert_eq!(store.load().unwrap(), (2, history));
}

#[test]
fn migration_keeps_images_isolated_and_missing_assets_visible() {
    let fixture = Fixture::new();
    let source = fixture.legacy();
    let old_assets = history_assets_dir_for_history_path(&source).join("images");
    fs::create_dir_all(&old_assets).unwrap();
    let valid = old_assets.join("original.png");
    let missing = old_assets.join("missing.png");
    let png = b"\x89PNG\r\n\x1a\nsynthetic asset bytes";
    fs::write(&valid, png).unwrap();
    let old_entries = serde_json::json!([
        { "kind": "image", "id":"existing", "displayText":"Image 1x1", "imagePath":valid,
          "height":1,"width":1,"byteSize":png.len(),"contentHash":"image-fixture1",
          "firstCopiedAt":1,"lastCopiedAt":2,"copyCount":2,"isPinned":true,"pinnedAt":3 },
        { "kind": "image", "id":"missing", "displayText":"Image 1x1", "imagePath":missing,
          "height":1,"width":1,"byteSize":png.len(),"contentHash":"image-fixture2",
          "firstCopiedAt":1,"lastCopiedAt":4,"copyCount":1 }
    ]);
    let old_bytes = serde_json::to_vec(&old_entries).unwrap();
    fs::write(&source, &old_bytes).unwrap();

    let store = SqliteHistory::new(source.clone());
    let (_, entries) = store.load().unwrap();
    assert_eq!(entries[0].id(), "existing");
    assert!(entries[0].is_pinned());
    assert_eq!(entries[0].common().copy_count, 2);
    let imported = PathBuf::from(entries[0].image_path().unwrap());
    assert!(imported.starts_with(history_assets_dir_for_history_path(store.path())));
    assert_eq!(fs::read(&imported).unwrap(), png);
    assert!(!Path::new(entries[1].image_path().unwrap()).exists());

    let recovery = fixture.0.join("recovery");
    store.export_legacy(&recovery).unwrap();
    let exported = load_history_file(&recovery.join("history.json"))
        .unwrap()
        .history;
    let exported_image = Path::new(exported[0].image_path().unwrap());
    assert!(exported_image.starts_with(&recovery));
    assert_eq!(fs::read(exported_image).unwrap(), png);

    store.begin_write().unwrap().commit(&[]).unwrap();
    assert!(!imported.exists());
    assert_eq!(fs::read(valid).unwrap(), png);
    assert_eq!(fs::read(source).unwrap(), old_bytes);
}

#[test]
fn indexed_candidates_keep_literal_matches_and_exclude_classified_bodies() {
    let fixture = Fixture::new();
    let store = SqliteHistory::new(fixture.legacy());
    let data = append(Vec::new(), "检索界 ::User_ID \"100%_test\"");
    let ordinary = data[0].id().to_owned();
    let entries = append(data, "-----BEGIN PRIVATE KEY-----\n_SENSITIVE_ONLY_BODY");
    let revision = store.begin_write().unwrap().commit(&entries).unwrap();
    for query in ["检索界", "::user", "\"100%_test\"", "ser_id"] {
        let candidates = store.matching_ids(query, revision).unwrap().unwrap();
        assert!(candidates.contains(&ordinary), "{query}");
    }
    assert!(store.matching_ids("检索", revision).unwrap().is_none());
    assert!(store
        .matching_ids("::user", revision - 1)
        .unwrap()
        .is_none());
    assert!(store
        .matching_ids("sensitive_only", revision)
        .unwrap()
        .unwrap()
        .is_empty());
    let connection = store.connect().unwrap();
    let count: i64 = connection.query_row(
        "SELECT count(*) FROM history_search WHERE instr(desktop, '_sensitive_only_body') > 0 OR instr(cli, '_sensitive_only_body') > 0",
        [],
        |row| row.get(0),
    ).unwrap();
    assert_eq!(count, 0);
}

#[cfg(unix)]
#[test]
fn migration_retries_after_database_path_becomes_writable() {
    use std::os::unix::fs::PermissionsExt;

    let fixture = Fixture::new();
    let legacy = fixture.legacy();
    fs::write(&legacy, b"[\"original fixture\"]").unwrap();
    let store = SqliteHistory::new(legacy.clone());
    let candidate_dir = store.path().parent().unwrap();
    fs::create_dir(candidate_dir).unwrap();
    fs::set_permissions(candidate_dir, fs::Permissions::from_mode(0o500)).unwrap();

    let blocked = store.load();
    fs::set_permissions(candidate_dir, fs::Permissions::from_mode(0o700)).unwrap();
    assert!(blocked.is_err());
    assert_eq!(fs::read(&legacy).unwrap(), b"[\"original fixture\"]");
    assert_eq!(store.load().unwrap().1.len(), 1);
}

#[test]
fn writer_reuses_only_the_snapshot_current_under_the_write_lock() {
    let fixture = Fixture::new();
    let store = SqliteHistory::new(fixture.legacy());
    let (revision, entries) = store.load().unwrap();
    let cached = Arc::new(entries);
    let first = store.begin_write_cached(Some((revision, &cached))).unwrap();
    assert!(Arc::ptr_eq(&first.load().1, &cached));
    let external = append(Vec::new(), "external writer");
    first.commit(&external).unwrap();

    let second = store.begin_write_cached(Some((revision, &cached))).unwrap();
    let (current, loaded) = second.load();
    assert_eq!(current, revision + 1);
    assert_eq!(*loaded, external);
    assert!(cached.is_empty());
}
