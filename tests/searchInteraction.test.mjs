import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";
import ts from "typescript";

const compilerOptions = {
  module: ts.ModuleKind.ESNext,
  target: ts.ScriptTarget.ES2022,
};

// 转译产物写到临时目录后，相对导入会指向不存在的路径；把依赖一起转译并改写说明符。
async function importTypeScriptModule(sourcePath, dependencies = []) {
  const compilationId = `mclip-${path.basename(sourcePath, ".ts")}-${Date.now()}-${Math.random()}`;
  const transpile = async (filePath) =>
    ts.transpileModule(await readFile(path.resolve(filePath), "utf8"), {
      compilerOptions,
      fileName: path.resolve(filePath),
    }).outputText;
  const dependencyNames = new Map(
    dependencies.map((dependency) => [
      path.basename(dependency, ".ts"),
      `${compilationId}-${path.basename(dependency, ".ts")}.mjs`,
    ]),
  );
  const [mainOutput, ...dependencyOutputs] = await Promise.all([
    transpile(sourcePath),
    ...dependencies.map(transpile),
  ]);

  let compiledSource = mainOutput;
  for (const [moduleName, compiledName] of dependencyNames) {
    compiledSource = compiledSource.replace(`"./${moduleName}"`, `"./${compiledName}"`);
  }

  await Promise.all([
    writeFile(path.join(tmpdir(), `${compilationId}.mjs`), compiledSource, "utf8"),
    ...dependencyOutputs.map((output, index) =>
      writeFile(path.join(tmpdir(), [...dependencyNames.values()][index]), output, "utf8"),
    ),
  ]);

  return import(pathToFileURL(path.join(tmpdir(), `${compilationId}.mjs`)).href);
}

const { getSearchQueryAfterHistorySelection } = await importTypeScriptModule(
  "src/utils/searchInteraction.ts",
);
const {
  findMatchRanges,
  normalizeHighlightQuery,
  MAX_HIGHLIGHT_QUERY_BYTES,
} = await importTypeScriptModule("src/utils/searchHighlight.ts", [
  "src/utils/historyQuery.ts",
]);

test("selecting a history item clears an active search query", () => {
  assert.equal(getSearchQueryAfterHistorySelection("invoice"), "");
});

test("selecting a history item keeps an empty search query empty", () => {
  assert.equal(getSearchQueryAfterHistorySelection(""), "");
});

test("highlight keyword drops type and pin prefixes and keeps regex symbols literal", () => {
  // Empty or filter-only searches highlight nothing.
  assert.equal(normalizeHighlightQuery(""), null);
  assert.equal(normalizeHighlightQuery("   "), null);
  assert.equal(normalizeHighlightQuery("type:text"), null);
  assert.equal(normalizeHighlightQuery("is:pinned"), null);
  assert.equal(normalizeHighlightQuery("TYPE:image   IS:PINNED "), null);

  assert.equal(normalizeHighlightQuery("  err  "), "err");
  assert.equal(normalizeHighlightQuery("type:files is:pinned 合同"), "合同");
  // Incomplete prefixes stay literal keywords, exactly as Rust searches them.
  assert.equal(normalizeHighlightQuery("type:"), "type:");
  assert.equal(normalizeHighlightQuery("a.b("), "a.b(");
});

test("highlight keyword mirrors the Rust 16 KiB UTF-8 query limit", () => {
  assert.equal(MAX_HIGHLIGHT_QUERY_BYTES, 16_384);
  assert.equal(normalizeHighlightQuery("a".repeat(16_384))?.length, 16_384);
  assert.equal(normalizeHighlightQuery("a".repeat(16_385)), null);
  // Multibyte keywords cross the limit in bytes long before UTF-16 units do.
  assert.equal(normalizeHighlightQuery("中".repeat(5_461))?.length, 5_461);
  assert.equal(normalizeHighlightQuery("中".repeat(5_462)), null);
});

test("match ranges are case-insensitive, non-overlapping and index the original text", () => {
  assert.deepEqual(findMatchRanges("Err 1 then err 2", "err"), [[0, 3], [11, 14]]);
  assert.deepEqual(findMatchRanges("配置文件 config.json", "配置"), [[0, 2]]);
  assert.deepEqual(findMatchRanges("ababab", "ab"), [[0, 2], [2, 4], [4, 6]]);
  assert.deepEqual(findMatchRanges("aaa", "aa"), [[0, 2]]);
  assert.deepEqual(findMatchRanges("ÄÖÜ err", "äöü"), [[0, 3]]);
  assert.deepEqual(findMatchRanges("a\nb\na", "a"), [[0, 1], [4, 5]]);
  // UTF-16 indices still slice whole surrogate pairs out of the original text.
  assert.deepEqual(findMatchRanges("x😀y 😀", "😀"), [[1, 3], [5, 7]]);
  assert.equal("x😀y 😀".slice(1, 3), "😀");
});

test("match ranges stay empty without a keyword, without a hit, or when lowercasing changes length", () => {
  assert.deepEqual(findMatchRanges("anything", null), []);
  assert.deepEqual(findMatchRanges("anything", ""), []);
  // Runtime guard for payloads pushed without a highlight field.
  assert.deepEqual(findMatchRanges("anything", undefined), []);
  assert.deepEqual(findMatchRanges("plain text", "err"), []);
  assert.deepEqual(findMatchRanges("err", "error"), []);
  // Turkish İ lowercases to two code units, so indices would drift: no highlight instead.
  assert.deepEqual(findMatchRanges("İstanbul err", "err"), []);
  assert.deepEqual(findMatchRanges("err", "RRİ"), []);
});

test("regex symbols match literally and never become a pattern", () => {
  assert.deepEqual(findMatchRanges("call a.b( now", "a.b("), [[5, 9]]);
  assert.deepEqual(findMatchRanges("call aXb( now", "a.b("), []);
  assert.deepEqual(findMatchRanges("x [a] y", "[a]"), [[2, 5]]);
  assert.deepEqual(findMatchRanges("a.*b|c^$\\d", ".*b|c^"), [[1, 7]]);
});

test("every range reproduces the keyword, never splits a surrogate pair and finds all single-character hits", () => {
  let seed = 11;
  const alphabet = ["a", "A", "b", "中", "文", "😀", " ", "\n", "É", "é", ".", "("];
  const pick = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return alphabet[seed % alphabet.length];
  };
  const isLoneSurrogateEdge = (slice) =>
    /^[\udc00-\udfff]/.test(slice) || /[\ud800-\udbff]$/.test(slice);

  for (let round = 0; round < 3_000; round += 1) {
    const text = Array.from({ length: 24 }, pick).join("");
    const query = Array.from({ length: 1 + (seed % 3) }, pick).join("");
    const ranges = findMatchRanges(text, query);
    let previousEnd = 0;

    for (const [start, end] of ranges) {
      assert.ok(start >= previousEnd && end <= text.length);
      assert.equal(text.slice(start, end).toLowerCase(), query.toLowerCase());
      assert.equal(isLoneSurrogateEdge(text.slice(start, end)), false);
      previousEnd = end;
    }

    if ([...query].length === 1) {
      const expected = [...text].filter((character) => character.toLowerCase() === query.toLowerCase()).length;
      assert.equal(ranges.length, expected);
    }
  }
});

test("highlighted text is a memoized pure split into text nodes and marks", async () => {
  const [componentSource, utilSource, stylesSource] = await Promise.all([
    readFile("src/components/HighlightedText.tsx", "utf8"),
    readFile("src/utils/searchHighlight.ts", "utf8"),
    readFile("src/uiStyles.ts", "utf8"),
  ]);

  assert.match(componentSource, /memo\(function HighlightedText/);
  assert.match(
    componentSource,
    /useMemo\(\(\) => findMatchRanges\(text, highlight\), \[text, highlight\]\)/,
  );
  assert.match(componentSource, /if \(ranges\.length === 0\) \{\s*return text;/);
  assert.match(componentSource, /<mark className=\{ui\.searchMatchHighlight\} key=\{start\}>/);
  assert.match(stylesSource, /searchMatchHighlight:[\s\S]*var\(--mclip-search-match-bg\)/);
  // Slices only: no pattern is built from the keyword and nothing is logged or emitted.
  assert.doesNotMatch(utilSource, /new RegExp\(|\.replace\(/);
  assert.doesNotMatch(
    `${utilSource}\n${componentSource}`,
    /console\.|recordFrontendPerformance|createPerformanceInteractionId|emitTo|invoke\(/,
  );
});

test("main list, archive preview and detail bodies highlight from the normalized keyword only", async () => {
  const [
    appSource,
    listSource,
    listTextSource,
    groupSource,
    contentSource,
    panelSource,
    itemSource,
    detailSource,
    previewSource,
    controllerSource,
    typesSource,
  ] = await Promise.all([
    readFile("src/App.tsx", "utf8"),
    readFile("src/components/HistoryList.tsx", "utf8"),
    readFile("src/components/HistoryListText.tsx", "utf8"),
    readFile("src/components/HistoryGroupPreviewWindow.tsx", "utf8"),
    readFile("src/components/HistoryPreviewDetailContent.tsx", "utf8"),
    readFile("src/components/HistoryDetailPanel.tsx", "utf8"),
    readFile("src/components/HistoryItemPreviewWindow.tsx", "utf8"),
    readFile("src/components/HistoryPreviewDetailWindow.tsx", "utf8"),
    readFile("src/components/HistoryPreviewWindow.tsx", "utf8"),
    readFile("src/hooks/useHistoryPreviewController.ts", "utf8"),
    readFile("src/types.ts", "utf8"),
  ]);
  const rowHighlight = /<HighlightedText highlight=\{highlight\} text=\{displayText\} \/>/g;

  // Main list normalizes once; text, image and file rows all go through HighlightedText.
  assert.match(appSource, /searchQuery=\{searchQuery\}/);
  assert.match(listSource, /searchQuery: string/);
  assert.match(
    listSource,
    /useMemo\(\s*\(\) => normalizeHighlightQuery\(searchQuery\),\s*\[searchQuery\],?\s*\)/,
  );
  assert.equal(listSource.match(rowHighlight)?.length, 2);
  assert.match(listSource, /<HistoryListText[\s\S]*?highlight=\{highlight\}/);
  assert.match(listTextSource, /highlight: string \| null/);
  assert.equal(listTextSource.match(rowHighlight)?.length, 2);

  // The preview family carries the keyword in its payload; the group window forwards it
  // to preview-detail, and the effect depends on searchQuery so edits refresh the preview.
  assert.match(typesSource, /export type HistoryGroupPreviewPayload = \{[^}]*highlight: string \| null;/);
  assert.match(typesSource, /export type HistoryItemPreviewPayload = \{[^}]*highlight: string \| null;/);
  assert.match(controllerSource, /const highlight = normalizeHighlightQuery\(searchQuery\);/);
  assert.equal(controllerSource.match(/^\s*highlight,$/gm)?.length, 2);
  assert.match(controllerSource, /previewAnchorRow,\s*searchQuery,\s*previewHistoryItem,/);
  assert.match(groupSource, /preview\.highlight/);
  assert.match(previewSource, /highlight: requestedPreview\.highlight,/);

  // Detail bodies: text and file paths only; the panel passes the keyword through.
  assert.match(contentSource, /highlight = null/);
  assert.match(contentSource, /<HighlightedText highlight=\{highlight\} text=\{item\.text\} \/>/);
  assert.match(contentSource, /<HighlightedText highlight=\{highlight\} text=\{filePath\} \/>/);
  assert.equal(contentSource.match(/<HighlightedText/g)?.length, 2);
  assert.match(panelSource, /highlight=\{highlight\}/);
  for (const source of [itemSource, detailSource]) {
    assert.match(source, /highlight=\{preview\.highlight\}/);
  }

  // Badges, color affordances and metadata are never highlighted.
  assert.doesNotMatch(panelSource, /<HighlightedText/);
  assert.match(
    listTextSource,
    /<span className=\{ui\.historyEmojiBadge\}>\{textAffordance\.emoji\}<\/span>/,
  );
});
