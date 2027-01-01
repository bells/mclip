import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { readTranslationSources } from "./helpers/translations.mjs";

async function readSource(path) {
  return readFile(path, "utf8");
}

test("file history detail paths wrap instead of truncating", async () => {
  const stylesSource = await readSource("src/uiStyles.ts");

  assert.match(stylesSource, /historyDetailFile:[\s\S]*whitespace-normal/);
  assert.match(stylesSource, /historyDetailFile:[\s\S]*break-words/);
  assert.match(stylesSource, /historyDetailFile:[\s\S]*\[overflow-wrap:anywhere\]/);
  assert.doesNotMatch(stylesSource, /historyDetailFile:[\s\S]*truncate/);
});

test("history detail metadata renders one readable field per row", async () => {
  const stylesSource = await readSource("src/uiStyles.ts");
  const metaClass = stylesSource.match(/historyDetailMeta:\s*\n\s*"([^"]*)"/)?.[1];

  assert.ok(metaClass, "historyDetailMeta class should exist");
  assert.match(stylesSource, /historyDetailMeta:[\s\S]*grid[\s\S]*gap-\[5px\]/);
  assert.doesNotMatch(metaClass, /grid-cols-2/);
  assert.match(stylesSource, /historyDetailMetaItem:[\s\S]*grid-cols-\[86px_minmax\(0,1fr\)\]/);
  assert.match(stylesSource, /historyDetailMetaValue:[\s\S]*whitespace-normal/);
  assert.match(stylesSource, /historyDetailMetaValue:[\s\S]*\[overflow-wrap:anywhere\]/);
});

test("history detail content does not create empty filler below short values", async () => {
  const stylesSource = await readSource("src/uiStyles.ts");
  const contentClass = stylesSource.match(/historyDetailContent:\s*\n\s*"([^"]*)"/)?.[1];

  assert.ok(contentClass, "historyDetailContent class should exist");
  assert.doesNotMatch(contentClass, /min-h-full/);
});

test("search highlight in details wraps only body text and file paths", async () => {
  const [contentSource, stylesSource] = await Promise.all([
    readSource("src/components/HistoryPreviewDetailContent.tsx"),
    readSource("src/uiStyles.ts"),
  ]);
  const contentClass = stylesSource.match(/historyDetailContent:\s*\n\s*"([^"]*)"/)?.[1];
  const fileClass = stylesSource.match(/historyDetailFile:\s*\n\s*"([^"]*)"/)?.[1];

  assert.ok(contentClass);
  assert.ok(fileClass);
  // The container classes stay as they are; only inline fragments inside them change color.
  assert.doesNotMatch(contentClass, /searchMatchHighlight/);
  assert.doesNotMatch(fileClass, /searchMatchHighlight/);
  assert.match(
    contentSource,
    /<span>\s*<HighlightedText highlight=\{highlight\} text=\{item\.text\} \/>\s*<\/span>/,
  );
  assert.match(
    contentSource,
    /<div className=\{ui\.historyDetailFile\} key=\{filePath\}>\s*<HighlightedText highlight=\{highlight\} text=\{filePath\} \/>\s*<\/div>/,
  );
  // Image details and metadata stay outside the highlight path.
  const imageBranch = contentSource.slice(
    contentSource.indexOf('if (item.kind === "image")'),
    contentSource.indexOf('if (item.kind === "files")'),
  );
  assert.match(imageBranch, /imageSizeLabel/);
  assert.doesNotMatch(imageBranch, /<HighlightedText/);
  assert.equal(contentSource.match(/<HighlightedText/g)?.length, 2);
});

test("independent history detail keeps metadata visible near the screen bottom", async () => {
  const [stylesSource, detailWindowSource, frameSource] = await Promise.all([
    readSource("src/uiStyles.ts"),
    readSource("src/components/HistoryPreviewDetailWindow.tsx"),
    readSource("src/components/HistoryPreviewFrame.tsx"),
  ]);

  assert.match(stylesSource, /previewWindow:[\s\S]*h-screen/);
  assert.match(frameSource, /ui\.previewWindow/);
  assert.match(stylesSource, /historyDetailBody:[\s\S]*flex min-h-0 flex-1 flex-col/);
  assert.match(stylesSource, /historyDetailContentRegion:[\s\S]*overflow-y-auto/);
  assert.match(stylesSource, /historyDetailMeta:[\s\S]*shrink-0/);
  assert.match(detailWindowSource, /<HistoryDetailPanel/);
  assert.match(detailWindowSource, /<HistoryPreviewFrame/);
  assert.doesNotMatch(stylesSource, /historyGroupDetailPane/);
});

test("file detail copies plain paths through the shared preview restore pipeline", async () => {
  const [
    contentSource,
    panelSource,
    itemSource,
    previewSource,
    detailSource,
    stylesSource,
    serviceSource,
    i18nSource,
  ] = await Promise.all([
    readSource("src/components/HistoryPreviewDetailContent.tsx"),
    readSource("src/components/HistoryDetailPanel.tsx"),
    readSource("src/components/HistoryItemPreviewWindow.tsx"),
    readSource("src/components/HistoryPreviewWindow.tsx"),
    readSource("src/components/HistoryPreviewDetailWindow.tsx"),
    readSource("src/uiStyles.ts"),
    readSource("src/services/restoreHistoryItem.ts"),
    readTranslationSources(),
  ]);

  // The action lives in the file branch, passes Shift as copy-only, and stops row bubbling.
  const filesBranch = contentSource.slice(
    contentSource.indexOf('if (item.kind === "files")'),
    contentSource.indexOf("return <HistoryDetailTextContent"),
  );
  assert.match(filesBranch, /onCopyFilePaths\(item\.filePaths, event\.shiftKey\)/);
  assert.match(filesBranch, /event\.stopPropagation\(\)/);
  assert.match(filesBranch, /ui\.historyDetailCopyPathsButton/);
  assert.match(filesBranch, /translations\.copyFilePathsLabel\(item\.filePaths\.length\)/);
  assert.match(panelSource, /onCopyFilePaths=\{onCopyFilePaths\}/);
  assert.match(itemSource, /onCopyFilePaths=\{onCopyFilePaths\}/);
  // Both preview-family hosts own the action and share one restore pipeline.
  for (const source of [previewSource, detailSource]) {
    assert.match(source, /onCopyFilePaths=\{copyPreviewFilePaths\}/);
    assert.match(source, /copyHistoryFilePathsFromPreview\(\{/);
  }

  // Path text is newline-separated plain absolute paths: the helper is only a join,
  // with no quoting and no file:// wrapping.
  assert.match(
    serviceSource,
    /function filePathsClipboardText\(filePaths: readonly string\[\]\): string \{\s*return filePaths\.join\("\\n"\);\s*\}/,
  );
  assert.match(serviceSource, /copyTextToClipboard\(filePathsClipboardText\(options\.filePaths\)\)/);

  assert.match(stylesSource, /historyDetailCopyPathsButton: `\$\{focusRing\} \$\{compactButton\} w-full`/);
  assert.match(stylesSource, /historyDetailFooterActions: "shrink-0 px-3 pt-2"/);
  assert.match(stylesSource, /historyDetailShowAllButton: `\$\{focusRing\} \$\{compactButton\} w-full`/);
  assert.match(i18nSource, /copyFilePathsLabel: \(_count: number\) => "复制路径"/);
  assert.match(i18nSource, /copyFilePathsLabel: \(count: number\) => \(count === 1 \? "Copy path" : "Copy paths"\)/);
  assert.match(i18nSource, /copyFilePathsLabel: \(_count: number\) => "パスをコピー"/);
});
