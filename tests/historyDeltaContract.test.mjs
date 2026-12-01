import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("history synchronization uses pages, main-only deltas, and preview invalidation", async () => {
  const [rustSource, commandsSource, eventsSource, controllerSource, previewSource] =
    await Promise.all([
      readFile("src-tauri/src/history.rs", "utf8"),
      readFile("src/services/ipc/commands.ts", "utf8"),
      readFile("src/services/ipc/events.ts", "utf8"),
      readFile("src/hooks/useClipboardDataController.ts", "utf8"),
      readFile("src/components/HistoryPreviewWindow.tsx", "utf8"),
    ]);

  assert.match(rustSource, /let presented_change = change\.for_presentation\(masking_enabled\)/);
  assert.match(
    rustSource,
    /emit_to\(MAIN_WINDOW_LABEL, HISTORY_CHANGED_EVENT, &presented_change\)/,
  );
  assert.match(rustSource, /HISTORY_PREVIEW_INVALIDATED_EVENT/);
  assert.doesNotMatch(rustSource, /history-updated|HISTORY_UPDATED_EVENT/);
  assert.match(commandsSource, /invoke<HistoryPage>\("query_history_page"/);
  assert.match(eventsSource, /listen<HistoryChange>\(HISTORY_CHANGED_EVENT/);
  assert.match(controllerSource, /change\.revision <= latestRevision\.current/);
  assert.match(controllerSource, /request !== nextRequest\.current/);
  assert.doesNotMatch(controllerSource, /getHistorySnapshot/);
  assert.match(previewSource, /listenToHistoryPreviewInvalidated/);
  assert.doesNotMatch(previewSource, /HistoryEntry\[\]|listenToHistoryChanged/);
});

test("only windows that render history subscribe to pin invalidations", async () => {
  const sources = await Promise.all(
    [
      "src/components/AboutWindow.tsx",
      "src/components/PreferencesWindow.tsx",
    ].map((path) => readFile(path, "utf8")),
  );

  for (const source of sources) {
    assert.doesNotMatch(
      source,
      /listenToHistoryChanged|listenToHistoryPreviewInvalidated|history-updated/,
    );
  }

  const historySurfaces = await Promise.all(
    [
      "src/components/HistoryPreviewWindow.tsx",
      "src/components/HistoryPreviewDetailWindow.tsx",
      "src/components/FullscreenImageViewer.tsx",
    ].map((path) => readFile(path, "utf8")),
  );
  for (const source of historySurfaces) {
    assert.match(source, /listenToHistoryPreviewInvalidated/);
  }
});
