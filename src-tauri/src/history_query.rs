use std::borrow::Cow;
use std::collections::HashSet;

use serde::{Deserialize, Serialize};

use crate::history::{HistoryEntry, HistoryEntryCommon, HistoryKind};
use crate::sensitive_content::MASKED_SECRET_TEXT;

pub(crate) const MAX_HISTORY_PAGE_SIZE: u32 = 1_000;

pub(crate) fn matches(entry: &HistoryEntry, query: &str, reveal: bool) -> bool {
    if query.is_empty() {
        return true;
    }
    // Short CJK searches bypass trigram indexing. Ideographs have no case
    // mappings and cannot span the space/newline between document fields.
    if query.len() <= 6
        && query
            .chars()
            .all(|ch| ('\u{4e00}'..='\u{9fff}').contains(&ch))
    {
        let common = entry.common();
        if common.id.contains(query)
            || common
                .source_app
                .as_deref()
                .is_some_and(|s| s.contains(query))
        {
            return true;
        }
        if let HistoryEntry::Text {
            secret_type: Some(_),
            ..
        } = entry
        {
            if !reveal {
                return false;
            }
        }
        return common.display_text.contains(query)
            || match entry {
                HistoryEntry::Text { text, .. } => text.contains(query),
                HistoryEntry::Image { image_path, .. } => image_path.contains(query),
                HistoryEntry::Files { file_paths, .. } => {
                    file_paths.iter().any(|path| path.contains(query))
                }
            };
    }
    let (desktop, cli) = search_documents(entry, reveal);
    desktop.contains(query) || cli.contains(query)
}

pub(crate) fn search_documents(entry: &HistoryEntry, reveal: bool) -> (String, String) {
    let common = entry.common();
    let source = common.source_app.as_deref().unwrap_or_default();
    let (display, body, cli_body) = match entry {
        HistoryEntry::Text {
            secret_type: Some(_),
            ..
        } if !reveal => (
            MASKED_SECRET_TEXT,
            Cow::Borrowed(MASKED_SECRET_TEXT),
            Cow::Borrowed(MASKED_SECRET_TEXT),
        ),
        HistoryEntry::Text { text, .. } => (
            common.display_text.as_str(),
            Cow::Borrowed(text.as_str()),
            Cow::Borrowed(text.as_str()),
        ),
        HistoryEntry::Image {
            width,
            height,
            image_path,
            ..
        } => (
            common.display_text.as_str(),
            Cow::Owned(format!("image {width}x{height}")),
            Cow::Borrowed(image_path.as_str()),
        ),
        HistoryEntry::Files { file_paths, .. } => (
            common.display_text.as_str(),
            Cow::Owned(file_paths.join(" ")),
            Cow::Owned(file_paths.join("\n")),
        ),
    };
    (
        format!("{display} {source} {body}").to_lowercase(),
        format!("{}\n{display}\n{source}\n{cli_body}", common.id).to_lowercase(),
    )
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct HistoryQuery {
    pub text: String,
    pub kind: Option<HistoryKind>,
    pub pinned: Option<bool>,
    pub offset: usize,
    pub limit: usize,
    pub expected_revision: Option<u64>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct HistoryPage {
    pub revision: u64,
    pub entries: Vec<HistoryPageRow>,
    pub total_count: usize,
    pub pinned_count: usize,
    pub matched_ordinary_count: usize,
    pub next_offset: Option<usize>,
}

#[derive(Debug, Serialize)]
pub(crate) struct HistoryPageRow {
    #[serde(flatten)]
    pub entry: HistoryEntry,
    pub position: usize,
}

impl HistoryQuery {
    pub(crate) fn page(
        &self,
        entries: &[HistoryEntry],
        revision: u64,
        reveal: bool,
        candidates: Option<&HashSet<String>>,
    ) -> Result<HistoryPage, String> {
        if self
            .expected_revision
            .is_some_and(|expected| expected != revision)
        {
            return Err("historyRevisionStale".into());
        }
        if self.text.len() > 16_384
            || self.limit == 0
            || self.limit > MAX_HISTORY_PAGE_SIZE as usize
        {
            return Err("historyQueryOutOfRange".into());
        }

        let query = self.text.trim().to_lowercase();
        let mut matched_ordinary_count = 0;
        let mut matched_pins = 0;
        let mut pinned_count = 0;
        let mut rows = Vec::new();
        for entry in entries {
            let pinned = entry.is_pinned();
            pinned_count += usize::from(pinned);
            if self.pinned.is_some_and(|required| required != pinned)
                || self.kind.is_some_and(|expected| kind(entry) != expected)
                || candidates.is_some_and(|ids| !ids.contains(entry.id()))
                || !matches(entry, &query, reveal)
            {
                continue;
            }
            let position = if pinned {
                matched_pins += 1;
                matched_pins
            } else {
                matched_ordinary_count += 1;
                matched_ordinary_count
            };
            let in_page = if pinned {
                self.offset == 0
            } else {
                position > self.offset && position <= self.offset.saturating_add(self.limit)
            };
            if in_page {
                rows.push(HistoryPageRow {
                    entry: summarize(entry, reveal),
                    position,
                });
            }
        }
        let end = self.offset.saturating_add(self.limit);
        Ok(HistoryPage {
            revision,
            entries: rows,
            total_count: entries.len(),
            pinned_count,
            matched_ordinary_count,
            next_offset: (end < matched_ordinary_count).then_some(end),
        })
    }
}

pub(crate) fn kind(entry: &HistoryEntry) -> HistoryKind {
    match entry {
        HistoryEntry::Text { .. } => HistoryKind::Text,
        HistoryEntry::Image { .. } => HistoryKind::Image,
        HistoryEntry::Files { .. } => HistoryKind::Files,
    }
}

fn summarize(entry: &HistoryEntry, reveal: bool) -> HistoryEntry {
    match entry {
        HistoryEntry::Text {
            common,
            text,
            secret_type,
            secret_detector_version,
        } => {
            let masked = secret_type.is_some() && !reveal;
            let display = if masked {
                MASKED_SECRET_TEXT
            } else {
                &common.display_text
            };
            let snippet = if masked {
                MASKED_SECRET_TEXT
            } else {
                text.as_str()
            };
            HistoryEntry::Text {
                common: HistoryEntryCommon {
                    id: common.id.clone(),
                    display_text: display.chars().take(240).collect(),
                    first_copied_at: common.first_copied_at,
                    last_copied_at: common.last_copied_at,
                    source_app: common.source_app.clone(),
                    copy_count: common.copy_count,
                    is_pinned: common.is_pinned,
                    pinned_at: common.pinned_at,
                },
                text: snippet.chars().take(240).collect(),
                secret_type: *secret_type,
                secret_detector_version: *secret_detector_version,
            }
        }
        _ => entry.clone(),
    }
}

#[cfg(test)]
mod tests;
