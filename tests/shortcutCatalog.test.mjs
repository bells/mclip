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

const readSource = (sourcePath) => readFile(sourcePath, "utf8");

const { getShortcutCatalog } = await importTypeScriptModule(
  "src/utils/shortcutCatalog.ts",
  ["src/utils/mainWindowShortcuts.ts", "src/utils/windowShortcut.ts"],
);
const { getMainWindowShortcutKeys } = await importTypeScriptModule(
  "src/utils/mainWindowShortcuts.ts",
);
const { getNumericHistoryTargetId } = await importTypeScriptModule("src/utils/pinHistory.ts");
const { getGroupPreviewEntryKey, getGroupPreviewReturnKey, getMainHistoryDeleteTargetId } =
  await importTypeScriptModule("src/utils/keyboardNavigation.ts");
const navigation = await importTypeScriptModule(
  "src/components/preferences/preferencesNavigation.ts",
);

const DEFAULT_WINDOW_SHORTCUT = "CommandOrControl+Shift+V";
const AUXILIARY_SCOPE_IDS = [
  "auxiliary.image-viewer-copy",
  "auxiliary.image-viewer-copy-only",
  "auxiliary.image-viewer-save",
  "auxiliary.image-viewer",
  "auxiliary.quick-action",
  "auxiliary.about",
  "auxiliary.preferences",
];
const MAIN_SCOPE_IDS = [
  "main.move-focus",
  "main.select",
  "main.select-copy-only",
  "main.select-by-number",
  "main.delete",
  "main.open-group-preview",
  "main.move-in-group-preview",
  "main.select-in-group-preview",
  "main.select-in-group-preview-copy-only",
  "main.leave-group-preview",
  "main.escape",
  "main.focus-search",
  "main.clearHistory",
  "main.preferences",
  "main.quit",
];

function catalogFor(platform, windowShortcut = DEFAULT_WINDOW_SHORTCUT) {
  return getShortcutCatalog(platform, windowShortcut);
}

function entriesFor(platform, scope, windowShortcut) {
  return catalogFor(platform, windowShortcut).find((group) => group.scope === scope).entries;
}

function keysOf(entries) {
  return entries.map((entry) => [...entry.keys]);
}

test("shortcut catalog lists global, main and auxiliary scopes with unique entry ids", () => {
  for (const platform of ["macos", "other"]) {
    const groups = catalogFor(platform);
    assert.deepEqual(groups.map((group) => group.scope), ["global", "main", "auxiliary"]);
    assert.deepEqual(
      groups.map((group) => group.titleKey),
      ["shortcutReferenceScopeGlobal", "shortcutReferenceScopeMain", "shortcutReferenceScopeOther"],
    );
    const ids = groups.flatMap((group) => group.entries.map((entry) => entry.id));
    assert.equal(new Set(ids).size, ids.length);
    assert.deepEqual(
      entriesFor(platform, "main").map((entry) => entry.id),
      MAIN_SCOPE_IDS,
    );
    assert.deepEqual(
      entriesFor(platform, "auxiliary").map((entry) => entry.id),
      AUXILIARY_SCOPE_IDS,
    );
  }
});

test("main window footer actions derive their keycaps from the footer data source", () => {
  for (const platform of ["macos", "other"]) {
    const entries = entriesFor(platform, "main");
    for (const action of ["clearHistory", "preferences", "quit"]) {
      assert.deepEqual(
        entries.find((entry) => entry.id === `main.${action}`).keys,
        getMainWindowShortcutKeys(action, platform),
      );
    }
  }
});

test("platform dependent keys follow the footer symbols on macOS and plain labels elsewhere", () => {
  // 规格：macOS 上清空历史显示 ⌥、⌘、⌫；Windows 与 Linux 显示 Ctrl、Alt、⌫。
  assert.deepEqual(keysOf(entriesFor("macos", "main")), [
    ["↑", "↓"], ["Enter"], ["⇧", "Enter"], ["1–9", "0"], ["Delete", "⌫"],
    ["←", "→"], ["↑", "↓"], ["Enter"], ["⇧", "Enter"], ["←", "→"],
    ["Esc"], ["⌘", "F"], ["⌥", "⌘", "⌫"], ["⌘", ","], ["⌘", "Q"],
  ]);
  assert.deepEqual(keysOf(entriesFor("other", "main")), [
    ["↑", "↓"], ["Enter"], ["Shift", "Enter"], ["1–9", "0"], ["Delete", "⌫"],
    ["←", "→"], ["↑", "↓"], ["Enter"], ["Shift", "Enter"], ["←", "→"],
    ["Esc"], ["Ctrl", "F"], ["Ctrl", "Alt", "⌫"], ["Ctrl", ","], ["Ctrl", "Q"],
  ]);
  // 图片查看器的复制、仅复制与另存为使用主修饰键；macOS 显示 ⌘，其它平台显示 Ctrl。
  assert.deepEqual(keysOf(entriesFor("macos", "auxiliary")), [
    ["⌘", "C"], ["⇧", "⌘", "C"], ["⌘", "S"], ["Esc"], ["Esc"], ["Esc"], ["Esc"],
  ]);
  assert.deepEqual(keysOf(entriesFor("other", "auxiliary")), [
    ["Ctrl", "C"], ["Shift", "Ctrl", "C"], ["Ctrl", "S"], ["Esc"], ["Esc"], ["Esc"], ["Esc"],
  ]);
});

test("global shortcut entry follows the configured window shortcut", async () => {
  const constants = await readSource("src/constants.ts");
  assert.match(constants, /windowShortcut:\s*"CommandOrControl\+Shift\+V"/);

  assert.deepEqual(keysOf(entriesFor("macos", "global")), [["⌘", "⇧", "V"]]);
  assert.deepEqual(keysOf(entriesFor("other", "global")), [["Ctrl", "Shift", "V"]]);
  assert.deepEqual(
    keysOf(entriesFor("macos", "global", "CommandOrControl+Alt+K")),
    [["⌘", "⌥", "K"]],
  );
  assert.deepEqual(
    keysOf(entriesFor("other", "global", "CommandOrControl+Alt+K")),
    [["Ctrl", "Alt", "K"]],
  );
  assert.equal(entriesFor("macos", "global")[0].actionKey, "shortcutActionToggleMainWindow");
});

test("explicit main window keys exist in the modules that handle them", async () => {
  const expectations = [
    { id: "main.move-focus", source: "src/App.tsx", eventKeys: ["ArrowUp", "ArrowDown"] },
    { id: "main.select", source: "src/App.tsx", eventKeys: ["Enter"] },
    { id: "main.select-copy-only", source: "src/App.tsx", eventKeys: ["Enter"] },
    { id: "main.open-group-preview", source: "src/utils/keyboardNavigation.ts", eventKeys: ["ArrowLeft", "ArrowRight"] },
    { id: "main.move-in-group-preview", source: "src/App.tsx", eventKeys: ["ArrowUp", "ArrowDown"] },
    { id: "main.select-in-group-preview", source: "src/App.tsx", eventKeys: ["Enter"] },
    { id: "main.select-in-group-preview-copy-only", source: "src/App.tsx", eventKeys: ["Enter"] },
    { id: "main.leave-group-preview", source: "src/utils/keyboardNavigation.ts", eventKeys: ["ArrowLeft", "ArrowRight"] },
    { id: "main.escape", source: "src/App.tsx", eventKeys: ["Escape"] },
    { id: "main.focus-search", source: "src/App.tsx", eventKeys: ["f"] },
    { id: "main.delete", source: "src/utils/keyboardNavigation.ts", eventKeys: ["Delete", "Backspace"] },
  ];
  const sources = new Map();
  for (const expectation of expectations) {
    sources.set(expectation.source, sources.get(expectation.source) ?? readSource(expectation.source));
    const source = await sources.get(expectation.source);
    for (const eventKey of expectation.eventKeys) {
      assert.ok(
        source.includes(`"${eventKey}"`),
        `${expectation.source} must still handle "${eventKey}" for ${expectation.id}`,
      );
    }
  }
  const app = await sources.get("src/App.tsx");
  assert.match(app, /hasMetaModifier && normalizedKey === "f"/);
  // Shift+Enter 与 Enter 走同一分支，以 shiftKey 区分是否跳过自动粘贴。
  assert.match(app, /selectHighlightedHistoryItem\(event\.shiftKey\)/);
  assert.match(app, /selectKeyboardPreviewGroupItem\(keyboardPreviewGroupIndex, event\.shiftKey\)/);
  assert.match(app, /getGroupPreviewEntryKey\(activePreviewSide\)/);
  assert.match(app, /getGroupPreviewReturnKey\(activePreviewSide\)/);
});

test("group preview arrows enter toward the preview and return away from it", () => {
  assert.equal(getGroupPreviewEntryKey("left"), "ArrowLeft");
  assert.equal(getGroupPreviewEntryKey("right"), "ArrowRight");
  assert.equal(getGroupPreviewReturnKey("left"), "ArrowRight");
  assert.equal(getGroupPreviewReturnKey("right"), "ArrowLeft");
});

test("digit keys select ordinary items by row number and Delete or Backspace removes the active item", () => {
  const items = Array.from({ length: 12 }, (_, index) => ({
    id: `item-${index}`,
    isPinned: index === 3,
  }));
  const context = {
    hasModifier: false,
    isEditing: false,
    isComposing: false,
    repeat: false,
    blocked: false,
  };
  // 置顶条目不占序号：item-3 被跳过，0 对应第十条普通条目。
  assert.equal(getNumericHistoryTargetId(items, { ...context, key: "1" }), "item-0");
  assert.equal(getNumericHistoryTargetId(items, { ...context, key: "3" }), "item-2");
  assert.equal(getNumericHistoryTargetId(items, { ...context, key: "4" }), "item-4");
  assert.equal(getNumericHistoryTargetId(items, { ...context, key: "9" }), "item-9");
  assert.equal(getNumericHistoryTargetId(items, { ...context, key: "0" }), "item-10");
  assert.equal(getNumericHistoryTargetId(items, { ...context, key: "a" }), null);
  assert.equal(getNumericHistoryTargetId(items, { ...context, key: "1", blocked: true }), null);

  const activeTarget = { itemId: "item-7", kind: "history-item" };
  const deleteContext = {
    activeTarget,
    hasModifier: false,
    isClearConfirmOpen: false,
    isEditingText: false,
    isKeyboardPreviewGroupActive: false,
  };
  assert.equal(getMainHistoryDeleteTargetId({ ...deleteContext, key: "Delete" }), "item-7");
  assert.equal(getMainHistoryDeleteTargetId({ ...deleteContext, key: "Backspace" }), "item-7");
  assert.equal(getMainHistoryDeleteTargetId({ ...deleteContext, key: "PageDown" }), null);
  assert.equal(getMainHistoryDeleteTargetId({ ...deleteContext, key: "Delete", hasModifier: true }), null);
});

test("auxiliary window Escape entries match each window's keydown handler", async () => {
  const expectations = [
    ["auxiliary.image-viewer", "src/components/FullscreenImageViewer.tsx"],
    ["auxiliary.quick-action", "src/components/QuickActionWindow.tsx"],
    ["auxiliary.about", "src/components/AboutWindow.tsx"],
    ["auxiliary.preferences", "src/components/PreferencesWindow.tsx"],
  ];
  for (const [id, sourcePath] of expectations) {
    const source = await readSource(sourcePath);
    assert.ok(source.includes('"Escape"'), `${sourcePath} must still handle Escape for ${id}`);
  }
  // 文本操作窗口的 Esc 分层：替换确认中取消确认，否则丢弃结果并关闭。
  const quickAction = await readSource("src/components/QuickActionWindow.tsx");
  assert.match(
    quickAction,
    /event\.key !== "Escape"[\s\S]*if \(isConfirmingReplace\) \{\s*setIsConfirmingReplace\(false\);\s*\} else \{\s*void discardAndHide\(\);/,
  );
  const app = await readSource("src/App.tsx");
  // 主窗口 Esc 分层：清空确认 → 分组预览 → 隐藏主窗口。
  assert.match(
    app,
    /event\.key === "Escape"[\s\S]*isClearConfirmOpen[\s\S]*previewHistoryGroupIndex !== null[\s\S]*void hideWindow\(\);/,
  );
});

test("image viewer copy and save keys match the viewer keydown handler", async () => {
  const viewer = await readSource("src/components/FullscreenImageViewer.tsx");
  // ⌘C / Ctrl+C 与 ⌘S / Ctrl+S 都要求主修饰键且不带 Alt；Shift 只决定复制是否跳过自动粘贴。
  assert.match(viewer, /if \(!event\.metaKey && !event\.ctrlKey\) \{\s*return;\s*\}/);
  assert.match(viewer, /if \(event\.altKey\) \{\s*return;\s*\}/);
  assert.match(viewer, /normalizedKey = event\.key\.toLowerCase\(\)/);
  assert.match(viewer, /normalizedKey !== "c" && normalizedKey !== "s"/);
  assert.match(viewer, /if \(normalizedKey === "c"\) \{\s*void requestCopy\(event\.shiftKey\);\s*\} else \{\s*void requestSave\(\);\s*\}/);
  // 捕获阶段监听，与 Esc 共用同一个监听器。
  assert.match(viewer, /window\.addEventListener\("keydown", handleKeyDown, true\)/);
  // 保存进行中 Esc 不关闭查看器：关闭请求被记下，保存结束后再执行。
  assert.match(viewer, /if \(isSavingRef\.current\) \{\s*closeRequestedWhileSavingRef\.current = true;\s*return;\s*\}/);
  assert.match(viewer, /if \(closeRequestedWhileSavingRef\.current\) \{\s*closeRequestedWhileSavingRef\.current = false;\s*void requestClose\(\);/);
});

test("catalog text keys exist in every language dictionary", async () => {
  const dictionaries = await Promise.all(
    ["en", "zhCn", "ja"].map((language) => readSource(`src/i18n/${language}.ts`)),
  );
  const textKeys = new Set();
  for (const platform of ["macos", "other"]) {
    for (const group of catalogFor(platform)) {
      textKeys.add(group.titleKey);
      for (const entry of group.entries) textKeys.add(entry.actionKey);
    }
  }
  for (const key of textKeys) {
    for (const dictionary of dictionaries) {
      assert.match(dictionary, new RegExp(`\\b${key}:`), `${key} must exist in every dictionary`);
    }
  }
});

test("shortcut reference search aliases point at keys the catalog really shows", () => {
  const destinations = navigation.createPreferencesDestinations((key) => key);
  const [entry] = navigation
    .createPreferenceSettingIndex(destinations, (key) => key)
    .filter((setting) => setting.id === "general.shortcut-reference");

  assert.equal(entry.destinationId, "general");
  assert.equal(entry.focusTargetId, "preference-setting-general-shortcut-reference");
  const shownCombos = new Set(
    ["macos", "other"].flatMap((platform) =>
      catalogFor(platform).flatMap((group) => group.entries.map((item) => item.keys.join(""))),
    ),
  );
  for (const alias of ["Shift+Enter", "⌘F", "Ctrl+F", "⌘C", "Ctrl+C", "⌘S", "Ctrl+S", "Esc"]) {
    assert.ok(entry.aliases.includes(alias), `${alias} must be a search alias`);
    assert.ok(shownCombos.has(alias.replaceAll("+", "")), `${alias} must be a real catalog key`);
  }
  for (const alias of ["快捷键", "shortcut", "ショートカット", "キー"]) {
    assert.ok(entry.aliases.includes(alias), `${alias} must be a search alias`);
  }
});
