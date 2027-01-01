import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";
import ts from "typescript";
import { readTranslationSources } from "./helpers/translations.mjs";

async function importTypeScriptModule(sourcePath) {
  const absoluteSourcePath = path.resolve(sourcePath);
  const source = await readFile(absoluteSourcePath, "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
    fileName: absoluteSourcePath,
  });
  const compiledPath = path.join(
    tmpdir(),
    `mclip-sensitive-${Date.now()}-${Math.random()}.mjs`,
  );
  await writeFile(compiledPath, output.outputText, "utf8");
  return import(pathToFileURL(compiledPath).href);
}

const {
  getDisplayTextForStats,
  isSensitiveTextEntry,
  isSensitiveTextMasked,
  maskSensitiveHistoryEntry,
  normalizeSensitiveHistoryRevealError,
  SENSITIVE_CONTENT_MASK,
} = await importTypeScriptModule("src/utils/sensitiveContent.ts");

function secretEntry() {
  return {
    copyCount: 1,
    displayText: "sk-proj-SYNTHETIC_FIXTURE_NOT_A_REAL_KEY_1234567890",
    firstCopiedAt: 1,
    id: "sensitive-fixture",
    isPinned: false,
    kind: "text",
    lastCopiedAt: 2,
    pinnedAt: null,
    secretDetectorVersion: 1,
    secretType: "openAiApiKey",
    sourceApp: null,
    text: "sk-proj-SYNTHETIC_FIXTURE_NOT_A_REAL_KEY_1234567890",
  };
}

test("classified text view models are masked without mutating canonical input", () => {
  const original = secretEntry();
  const masked = maskSensitiveHistoryEntry(original, true);

  assert.equal(masked.text, SENSITIVE_CONTENT_MASK);
  assert.equal(masked.displayText, SENSITIVE_CONTENT_MASK);
  assert.equal(masked.secretType, "openAiApiKey");
  assert.equal(isSensitiveTextMasked(masked), true);
  assert.notEqual(masked, original);
  assert.notEqual(original.text, SENSITIVE_CONTENT_MASK);
});

test("disabling masking preserves the original entry reference", () => {
  const original = secretEntry();
  assert.equal(maskSensitiveHistoryEntry(original, false), original);
});

test("missing runtime classification fields never mark ordinary text as sensitive", () => {
  const ordinary = {
    copyCount: 1,
    displayText: "ordinary text",
    firstCopiedAt: 1,
    id: "ordinary-fixture",
    isPinned: false,
    kind: "text",
    lastCopiedAt: 2,
    pinnedAt: null,
    sourceApp: null,
    text: "ordinary text",
  };

  assert.equal(isSensitiveTextEntry(ordinary), false);
  assert.equal(maskSensitiveHistoryEntry(ordinary, true), ordinary);
  assert.equal(isSensitiveTextMasked(ordinary), false);
});

test("text statistics are withheld while masked, shown after reveal, and withdrawn on reset", () => {
  const original = secretEntry();
  const masked = maskSensitiveHistoryEntry(original, true);
  const revealedDisplayItem = { ...masked, displayText: original.text, text: original.text };
  const image = { ...original, kind: "image", imagePath: "/tmp/a.png", width: 1, height: 1, byteSize: 1, contentHash: "x" };
  const files = { ...original, kind: "files", filePaths: ["/tmp/a.txt"] };

  // Masked: no statistics text at all, so length never leaks.
  assert.equal(getDisplayTextForStats(masked), null);
  assert.notEqual(getDisplayTextForStats(masked), SENSITIVE_CONTENT_MASK);

  // Revealed: the panel passes the revealed display item and the original text is used.
  assert.equal(getDisplayTextForStats(revealedDisplayItem), original.text);

  // Reset (item change, preview close or reveal-reset event) falls back to the masked item.
  assert.equal(getDisplayTextForStats(masked), null);

  // Ordinary text, disabled masking, and non-text entries.
  assert.equal(getDisplayTextForStats(maskSensitiveHistoryEntry(original, false)), original.text);
  assert.equal(getDisplayTextForStats({ ...original, secretType: null }), original.text);
  assert.equal(getDisplayTextForStats(image), null);
  assert.equal(getDisplayTextForStats(files), null);
});

test("detail panel renders statistics only from unmasked display text", async () => {
  const panelSource = await readFile("src/components/HistoryDetailPanel.tsx", "utf8");
  const footerStart = panelSource.indexOf("data-detail-footer");
  const statsStart = panelSource.indexOf("{textStatRows.map(");

  assert.match(panelSource, /const statsText = getDisplayTextForStats\(displayItem\);/);
  assert.match(panelSource, /item=\{displayItem\}/);
  assert.doesNotMatch(panelSource, /getDisplayTextForStats\(item\)/);
  assert.ok(statsStart > footerStart, "statistics render inside the detail footer");
  // The three rows are the only statistics markup and are driven by the gated rows array.
  assert.equal(
    panelSource.match(/ui\.historyDetailMetaItem\b/g)?.length,
    5,
    "four fixed rows plus the gated statistics rows",
  );
});

test("reveal is explicit and clears on item and window lifecycle events", async () => {
  const [panelSource, windowSource] = await Promise.all([
    readFile("src/components/HistoryDetailPanel.tsx", "utf8"),
    readFile("src-tauri/src/window.rs", "utf8"),
  ]);

  assert.match(panelSource, /onClick=\{\(\) => void toggleSensitiveReveal\(\)\}/);
  assert.doesNotMatch(panelSource, /on(?:MouseEnter|PointerEnter|Focus).*toggleSensitiveReveal/);
  assert.match(panelSource, /useEffect\(\(\) => \{[\s\S]*setRevealedText\(null\)[\s\S]*\}, \[item\]\)/);
  assert.match(panelSource, /listenToSensitiveRevealReset/);
  assert.match(windowSource, /SENSITIVE_REVEAL_RESET_EVENT/);
  assert.match(windowSource, /preview_window\.emit\(SENSITIVE_REVEAL_RESET_EVENT/);
  assert.match(windowSource, /preview_detail_window\.emit\(SENSITIVE_REVEAL_RESET_EVENT/);
});

test("reveal errors preserve stable Rust codes and use a safe fallback", () => {
  assert.equal(
    normalizeSensitiveHistoryRevealError({ code: "itemNotFound" }).code,
    "itemNotFound",
  );
  assert.equal(
    normalizeSensitiveHistoryRevealError(
      '{"code":"classificationStale"}',
    ).code,
    "classificationStale",
  );
  assert.equal(
    normalizeSensitiveHistoryRevealError(new Error("historyUnavailable")).code,
    "historyUnavailable",
  );
  assert.equal(
    normalizeSensitiveHistoryRevealError("unexpected backend failure").code,
    "historyUnavailable",
  );
});

test("stale reveal refreshes main history, closes old details, and reports specific feedback", async () => {
  const [panelSource, dataSource, previewSource, detailSource, appSource, i18nSource] =
    await Promise.all([
      readFile("src/components/HistoryDetailPanel.tsx", "utf8"),
      readFile("src/hooks/useClipboardDataController.ts", "utf8"),
      readFile("src/components/HistoryPreviewWindow.tsx", "utf8"),
      readFile("src/components/HistoryPreviewDetailWindow.tsx", "utf8"),
      readFile("src/App.tsx", "utf8"),
      readTranslationSources(),
    ]);

  assert.doesNotMatch(panelSource, /catch\s*\{\s*setRevealError/);
  assert.match(panelSource, /normalizeSensitiveHistoryRevealError/);
  assert.match(panelSource, /onSensitiveItemStale\?\.\(\)/);
  assert.match(dataSource, /listenToSensitiveHistoryRevealFailed/);
  assert.match(dataSource, /void refreshHistorySnapshot\(\)/);
  assert.match(previewSource, /onSensitiveItemStale=\{\(\) => \{[\s\S]*hideHistoryPreviewWindow/);
  assert.match(detailSource, /onSensitiveItemStale=\{\(\) => \{[\s\S]*hideHistoryPreviewDetailWindow/);
  assert.match(appSource, /historyStatusNotice/);
  assert.match(i18nSource, /该记录已变化/);
  assert.match(i18nSource, /This record has changed/);
});

test("privacy preferences remain immediate-save and disclose plaintext storage", async () => {
  const [preferencesSource, i18nSource, settingsSource] = await Promise.all([
    readFile("src/components/PreferencesWindow.tsx", "utf8"),
    readTranslationSources(),
    readFile("src/utils/settings.ts", "utf8"),
  ]);

  assert.match(preferencesSource, /privacy: \(/);
  assert.match(preferencesSource, /applySettingsPatch/);
  assert.match(preferencesSource, /maskSensitiveContent/);
  assert.match(preferencesSource, /ignoredSourceAppIds/);
  assert.match(preferencesSource, /getSourceAppDetectionStatus/);
  assert.match(preferencesSource, /reclassifySensitiveHistory/);
  assert.doesNotMatch(preferencesSource, /t\.(?:save|cancel)\b/);
  assert.match(i18nSource, /历史以明文保存在本机/);
  assert.match(i18nSource, /History is stored locally as plaintext/);
  assert.match(settingsSource, /MAX_IGNORED_SOURCE_APP_COUNT/);
});

test("repository and release documentation state heuristic and plaintext limits", async () => {
  const [readme, agents, releaseWorkflow] = await Promise.all([
    readFile("README.md", "utf8"),
    readFile("AGENTS.md", "utf8"),
    readFile(".github/workflows/release.yml", "utf8"),
  ]);

  assert.match(readme, /遮罩应用于界面与默认 CLI 输出/);
  assert.match(readme, /历史库仍在本机以明文保存原始文本/);
  assert.match(readme, /Masking applies to the UI and default CLI output/);
  assert.match(readme, /local history store retains original text in plaintext/);
  assert.match(readme, /--reveal-secrets/);
  assert.match(agents, /detector v1 最多扫描 64 KiB/);
  assert.match(agents, /纯 Wayland 必须报告 unavailable/);
  assert.match(releaseWorkflow, /敏感内容检测和来源应用识别都是启发式/);
  assert.match(releaseWorkflow, /Masking is presentation protection, not encryption at rest/);
});
