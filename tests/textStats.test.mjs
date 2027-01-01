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
    `mclip-${path.basename(sourcePath, ".ts")}-${Date.now()}-${Math.random()}.mjs`,
  );
  await writeFile(compiledPath, output.outputText, "utf8");
  return import(pathToFileURL(compiledPath).href);
}

const {
  getTextStats,
  formatByteSize,
  takeTextPrefixWithinBytes,
  LARGE_TEXT_DETAIL_RENDER_BYTES,
} = await importTypeScriptModule("src/utils/textStats.ts");

test("text stats count code points, editor lines and UTF-8 bytes", () => {
  assert.deepEqual(getTextStats(""), { bytes: 0, codePoints: 0, lines: 0 });

  // Spec: `\r` counts as one character, emoji as one, and a trailing newline is no empty line.
  assert.deepEqual(getTextStats("ab\r\ncé😀\n"), { bytes: 12, codePoints: 8, lines: 2 });
  assert.deepEqual(getTextStats("ab\r\ncé😀"), { bytes: 11, codePoints: 7, lines: 2 });

  assert.deepEqual(getTextStats("中文"), { bytes: 6, codePoints: 2, lines: 1 });
  // ZWJ sequences count each code point, never each UTF-16 unit.
  assert.deepEqual(getTextStats("👨‍👩‍👧"), { bytes: 18, codePoints: 5, lines: 1 });

  assert.equal(getTextStats("a\nb\nc").lines, 3);
  assert.equal(getTextStats("a\rb\rc").lines, 3);
  assert.equal(getTextStats("a\r\nb\r\n").lines, 2);
  assert.equal(getTextStats("\r\n\r\n").lines, 2);
  assert.equal(getTextStats("\n").lines, 1);
});

test("UTF-8 byte and code point counts match TextEncoder including lone surrogates", () => {
  const encoder = new TextEncoder();
  const samples = [
    "",
    "ascii",
    "cé",
    "中文",
    "😀",
    "\ud83d",
    "\ude00",
    "a\ud83db",
    "\ud83d\ud83d",
    "\ude00\ud83d",
    "👨‍👩‍👧",
    "tab\tand\r\nlines",
  ];

  for (const sample of samples) {
    assert.equal(getTextStats(sample).bytes, encoder.encode(sample).byteLength, JSON.stringify(sample));
    assert.equal(getTextStats(sample).codePoints, Array.from(sample).length, JSON.stringify(sample));
  }

  let seed = 7;
  let random = "";
  for (let index = 0; index < 100_000; index += 1) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    const unit = seed % 4 === 0 ? 0xd800 + (seed % 1024) : seed % 0x10000;
    random += String.fromCharCode(unit);
  }
  assert.equal(getTextStats(random).bytes, encoder.encode(random).byteLength);
  assert.equal(getTextStats(random).codePoints, Array.from(random).length);
});

test("byte size formatting matches the image caption", () => {
  assert.equal(formatByteSize(0), "0 B");
  assert.equal(formatByteSize(1024), "1024 B");
  assert.equal(formatByteSize(1025), "1 KB");
  assert.equal(formatByteSize(65536), "64 KB");
  assert.equal(formatByteSize(1024 * 1024), "1024 KB");
  assert.equal(formatByteSize(1024 * 1024 + 1), "1.0 MB");
  assert.equal(formatByteSize(1536 * 1024), "1.5 MB");
});

test("large text prefix stops on a code point boundary", () => {
  assert.equal(LARGE_TEXT_DETAIL_RENDER_BYTES, 64 * 1024);

  assert.equal(takeTextPrefixWithinBytes("abc", 10), "abc");
  assert.equal(takeTextPrefixWithinBytes("", 10), "");

  // 200 KiB renders only the first 64 KiB; 10 KiB renders in full.
  assert.equal(takeTextPrefixWithinBytes("x".repeat(200 * 1024), LARGE_TEXT_DETAIL_RENDER_BYTES).length, 65536);
  const small = "y".repeat(10 * 1024);
  assert.equal(takeTextPrefixWithinBytes(small, LARGE_TEXT_DETAIL_RENDER_BYTES), small);

  // A 2-byte character straddling the limit is left out entirely.
  assert.equal(takeTextPrefixWithinBytes(`${"a".repeat(65535)}éb`, 65536).length, 65535);
  assert.equal(takeTextPrefixWithinBytes(`${"a".repeat(65534)}é`, 65536).length, 65535);
  // A surrogate pair straddling the limit never leaves a lone surrogate behind.
  const pairSplit = takeTextPrefixWithinBytes(`${"a".repeat(65535)}😀b`, 65536);
  assert.equal(pairSplit.length, 65535);
  assert.equal(pairSplit.charCodeAt(65534) >= 0xd800, false);
  assert.equal(takeTextPrefixWithinBytes(`${"a".repeat(65532)}😀`, 65536).length, 65534);
  // CJK text is cut between characters as well.
  assert.equal(takeTextPrefixWithinBytes(`${"中".repeat(21845)}中`, 65536).length, 21845);

  for (const text of [pairSplit, "中".repeat(40_000), "😀".repeat(30_000)]) {
    assert.ok(getTextStats(takeTextPrefixWithinBytes(text, 65536)).bytes <= 65536);
  }
});

test("large text renders a prefix with an always-visible show-all action owned by the panel", async () => {
  const [panelSource, contentSource] = await Promise.all([
    readFile("src/components/HistoryDetailPanel.tsx", "utf8"),
    readFile("src/components/HistoryPreviewDetailContent.tsx", "utf8"),
  ]);
  const footerStart = panelSource.indexOf("data-detail-footer");
  const buttonStart = panelSource.indexOf("ui.historyDetailShowAllButton");

  assert.match(
    panelSource,
    /takeTextPrefixWithinBytes\(displayText, LARGE_TEXT_DETAIL_RENDER_BYTES\)/,
  );
  assert.match(panelSource, /largeTextPrefix\.length < displayText\.length/);
  assert.match(panelSource, /\{ \.\.\.displayItem, text: largeTextPrefix \}/);
  assert.match(panelSource, /item=\{contentItem\}/);
  // The action lives in the footer, outside the scrolling content region.
  assert.ok(buttonStart > footerStart, "show-all renders inside the detail footer");
  assert.match(panelSource, /isLargeTextTruncated && !isLargeTextExpanded \? \(/);
  assert.match(panelSource, /setExpandedLargeText\(displayText\)/);
  assert.match(panelSource, /translations\.showFullTextAction/);
  assert.match(contentSource, /formatByteSize\(item\.byteSize\)/);
  // The content renderer stays a pure function of the text it is given.
  assert.doesNotMatch(contentSource, /takeTextPrefixWithinBytes|LARGE_TEXT_DETAIL_RENDER_BYTES/);
});

test("stats use the full display text, are memoized by text, and stay out of list renderers", async () => {
  const [panelSource, listSource, groupSource, i18nSource] = await Promise.all([
    readFile("src/components/HistoryDetailPanel.tsx", "utf8"),
    readFile("src/components/HistoryList.tsx", "utf8"),
    readFile("src/components/HistoryGroupPreviewWindow.tsx", "utf8"),
    readTranslationSources(),
  ]);

  assert.match(panelSource, /const statsText = getDisplayTextForStats\(displayItem\);/);
  assert.match(
    panelSource,
    /useMemo\(\s*\(\) => \(statsText === null \? null : getTextStats\(statsText\)\),\s*\[statsText\],?\s*\)/,
  );
  assert.match(panelSource, /translations\.characterCountLabel/);
  assert.match(panelSource, /translations\.lineCountLabel/);
  assert.match(panelSource, /translations\.textSizeLabel/);
  assert.match(panelSource, /formatByteSize\(textStats\.bytes\)/);
  assert.match(panelSource, /\{textStatRows\.map\(\(\[label, value\]\) => \(/);
  assert.doesNotMatch(panelSource, /getTextStats\(prefix\)/);
  for (const source of [listSource, groupSource]) {
    assert.doesNotMatch(source, /getTextStats|getDisplayTextForStats/);
  }

  assert.match(i18nSource, /characterCountLabel: "字符数"/);
  assert.match(i18nSource, /lineCountLabel: "行数"/);
  assert.match(i18nSource, /textSizeLabel: "大小"/);
  assert.match(i18nSource, /showFullTextAction: "显示全部"/);
  assert.match(i18nSource, /characterCountLabel: "Characters"/);
  assert.match(i18nSource, /lineCountLabel: "Lines"/);
  assert.match(i18nSource, /textSizeLabel: "Size"/);
  assert.match(i18nSource, /showFullTextAction: "Show all"/);
  assert.match(i18nSource, /characterCountLabel: "文字数"/);
  assert.match(i18nSource, /lineCountLabel: "行数"/);
  assert.match(i18nSource, /textSizeLabel: "サイズ"/);
  assert.match(i18nSource, /showFullTextAction: "すべて表示"/);
});
