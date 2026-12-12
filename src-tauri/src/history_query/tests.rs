use super::*;
use crate::history::merge_text_history_item;

fn text(history: Vec<HistoryEntry>, body: &str) -> Vec<HistoryEntry> {
    merge_text_history_item(history, body.to_owned(), Some("FixtureApp".into()), 1000).0
}

#[test]
fn shared_matching_preserves_literals_fields_and_sensitive_boundaries() {
    let txt = text(Vec::new(), "检索 ::User_ID \"100%_test\"");
    for query in [
        "检索",
        "::user",
        "ser_id",
        "\"100%_test\"",
        "fixtureapp 检索",
        "fixtureapp\n检索",
    ] {
        assert!(matches(&txt[0], query, false), "{query}");
    }
    let secret = text(Vec::new(), "-----BEGIN PRIVATE KEY-----\nsynthetic body");
    assert!(!matches(&secret[0], "synthetic body", false));
    assert!(matches(&secret[0], "synthetic body", true));
    assert!(!format!("{:?}", search_documents(&secret[0], false)).contains("synthetic body"));

    let file: HistoryEntry = serde_json::from_value(serde_json::json!({
        "kind": "files", "id": "f", "displayText": "report.json", "copyCount": 1,
        "firstCopiedAt": 1, "lastCopiedAt": 1, "filePaths": ["/tmp/目录/report.json"]
    }))
    .unwrap();
    let image: HistoryEntry = serde_json::from_value(serde_json::json!({
        "kind": "image", "id": "i", "displayText": "Thumbnail", "copyCount": 1,
        "firstCopiedAt": 1, "lastCopiedAt": 1, "imagePath": "/tmp/test.png",
        "width": 120, "height": 64, "byteSize": 400, "contentHash": "fixture"
    }))
    .unwrap();
    assert!(matches(&file, "/目录/report.json", false));
    assert!(matches(&image, "120x64", false));
}

#[test]
fn pages_reserve_ordinary_slots_and_reject_old_revisions() {
    let mut history = text(text(Vec::new(), "fixture one"), &"fixture two ".repeat(150));
    history[0].common_mut().is_pinned = true;
    history[0].common_mut().pinned_at = Some(1);
    let mut query = HistoryQuery {
        text: "fixture".into(),
        kind: Some(HistoryKind::Text),
        pinned: None,
        offset: 0,
        limit: 1,
        expected_revision: None,
    };
    let result = query.page(&history, 7, false, None).unwrap();
    assert_eq!(result.entries.len(), 2);
    assert_eq!(result.entries[1].position, 1);
    assert_eq!(result.pinned_count, 1);
    assert_eq!(result.matched_ordinary_count, 1);
    assert!(
        result.entries[0]
            .entry
            .common()
            .display_text
            .chars()
            .count()
            <= 240
    );
    query.expected_revision = Some(6);
    assert_eq!(
        query.page(&history, 7, false, None).unwrap_err(),
        "historyRevisionStale"
    );
}

#[test]
fn pinned_filter_keeps_pins_beyond_the_ordinary_page_limit() {
    let mut entries = text(text(Vec::new(), "first pin"), "second pin");
    for entry in &mut entries {
        entry.common_mut().is_pinned = true;
        entry.common_mut().pinned_at = Some(1);
    }
    let query = HistoryQuery {
        text: String::new(),
        kind: None,
        pinned: Some(true),
        offset: 0,
        limit: 1,
        expected_revision: None,
    };
    let page = query.page(&entries, 7, false, None).unwrap();
    assert_eq!(page.entries.len(), 2);
    assert_eq!(page.next_offset, None);
}

#[test]
fn short_literal_search_agrees_with_both_documents_including_masked_entries() {
    let history = text(
        text(Vec::new(), "正文İ例"),
        "-----BEGIN PRIVATE KEY-----\n正文",
    );
    for mut entry in history {
        entry.common_mut().source_app = Some("来源".into());
        entry.common_mut().id = "标识".into();
        entry.common_mut().display_text = "显示".into();
        for reveal in [true, false] {
            let (desktop, cli) = search_documents(&entry, reveal);
            for query in [
                "标识",
                "显示",
                "来源",
                "正文",
                "文",
                "文例",
                "i",
                "来源 正文",
                "来源\n正文",
                "••",
            ] {
                assert_eq!(
                    matches(&entry, query, reveal),
                    desktop.contains(query) || cli.contains(query),
                    "{query}"
                );
            }
        }
    }
}
