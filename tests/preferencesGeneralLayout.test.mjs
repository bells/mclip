import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

async function readSource(path) {
  return readFile(path, "utf8");
}

test("preferences use the six-page searchable settings center", async () => {
  const [windowSource, centerSource, navigationSource] = await Promise.all([
    readSource("src/components/PreferencesWindow.tsx"),
    readSource("src/components/preferences/PreferencesSettingsCenter.tsx"),
    readSource("src/components/preferences/preferencesNavigation.ts"),
  ]);

  assert.match(windowSource, /<PreferencesSettingsCenter/);
  assert.match(windowSource, /<DialogStatusBar\s+centerTitle/);
  for (const destination of [
    "general",
    "appearance",
    "history",
    "privacy",
    "textActions",
    "cli",
  ]) {
    assert.match(navigationSource, new RegExp(`id: "${destination}"`));
  }
  assert.match(centerSource, /filterPreferenceSettings/);
  assert.match(centerSource, /requestAnimationFrame/);
  assert.match(centerSource, /scrollIntoView/);
  assert.match(centerSource, /control\?\.focus\(\)/);
  assert.match(centerSource, /event\.key === "Escape" && query/);
  assert.match(centerSource, /event\.stopPropagation\(\)/);
});

test("settings rows expose accessible right-aligned switches", async () => {
  const [controlsSource, windowSource, stylesSource] = await Promise.all([
    readSource("src/components/preferences/PreferenceControls.tsx"),
    readSource("src/components/PreferencesWindow.tsx"),
    readSource("src/uiStyles.ts"),
  ]);

  assert.match(controlsSource, /role="switch"/);
  assert.match(controlsSource, /aria-checked=\{checked\}/);
  assert.match(windowSource, /role="switch"/);
  assert.match(stylesSource, /preferenceRowControl: "flex shrink-0 items-center justify-end/);
  assert.match(stylesSource, /preferenceSwitch: \(isOn: boolean\)/);
  assert.match(stylesSource, /preferenceSwitch:[\s\S]*h-\[22px\] w-\[38px\]/);
  assert.match(stylesSource, /preferenceSwitch:[\s\S]*translate-x-\[18px\]/);
  assert.match(
    stylesSource,
    /preferenceSwitchThumb:[\s\S]*left-px top-px size-\[18px\]/,
  );
});

test("appearance and history keep their established controls and bounds", async () => {
  const source = await readSource("src/components/PreferencesWindow.tsx");
  const appearanceIndex = source.indexOf("appearance: (");
  const historyIndex = source.indexOf("history: (");

  assert.ok(appearanceIndex >= 0 && historyIndex > appearanceIndex);
  assert.match(source.slice(appearanceIndex, historyIndex), /t\.appearanceThemeLabel/);
  assert.match(source.slice(appearanceIndex, historyIndex), /t\.menuBarIconStyleLabel/);
  assert.match(source.slice(appearanceIndex, historyIndex), /t\.showMainWindowBrandLabel/);
  assert.match(source.slice(appearanceIndex, historyIndex), /t\.showHistoryItemNumbersLabel/);
  assert.match(source.slice(historyIndex), /max=\{MAX_MAX_HISTORY_COUNT\}/);
  assert.match(source.slice(historyIndex), /max=\{mainWindowItemCountMax\}/);
  assert.match(source.slice(historyIndex), /max=\{MAX_HISTORY_GROUP_ITEM_COUNT\}/);
  assert.match(
    source.slice(historyIndex),
    /<SettingsGroup label=\{t\.retentionGroupLabel\}>[\s\S]*t\.maxHistoryCountLabel[\s\S]*t\.maxPinnedItemsLabel[\s\S]*<\/SettingsGroup>/,
  );
});

test("preferences keep a fixed lazy auxiliary window at 820 by 600", async () => {
  const [stylesSource, descriptorSource] = await Promise.all([
    readSource("src/uiStyles.ts"),
    readSource("src-tauri/src/auxiliary_window_contract.rs"),
  ]);

  assert.match(stylesSource, /grid-cols-\[220px_minmax\(0,1fr\)\]/);
  const preferencesDescriptor = descriptorSource.slice(
    descriptorSource.indexOf('label: "preferences"'),
  );
  assert.match(preferencesDescriptor, /width: 820\.0,[\s\S]*height: 600\.0/);
  assert.match(preferencesDescriptor, /min_size: Some\(LogicalWindowSize \{[\s\S]*width: 820\.0,[\s\S]*height: 600\.0/);
  assert.match(preferencesDescriptor, /max_size: Some\(LogicalWindowSize \{[\s\S]*width: 820\.0,[\s\S]*height: 600\.0/);
  assert.match(preferencesDescriptor, /focusable: true/);
});

test("menu bar icon selector retains listbox keyboard behavior", async () => {
  const source = await readSource("src/components/PreferencesWindow.tsx");

  assert.match(source, /aria-haspopup="listbox"/);
  assert.match(source, /role="listbox"/);
  assert.match(source, /role="option"/);
  assert.match(source, /case "Escape":[\s\S]*event\.stopPropagation\(\)/);
  assert.match(source, /document\.addEventListener\("focusin", handleFocusIn\)/);
});

test("behavior page adds a read-only shortcut reference after the behavior group", async () => {
  const [windowSource, groupSource, stylesSource, footerSource] = await Promise.all([
    readSource("src/components/PreferencesWindow.tsx"),
    readSource("src/components/preferences/ShortcutReferenceGroup.tsx"),
    readSource("src/uiStyles.ts"),
    readSource("src/components/AppFooter.tsx"),
  ]);
  const generalPage = windowSource.slice(
    windowSource.indexOf("general: ("),
    windowSource.indexOf("appearance: ("),
  );
  const behaviorGroupEnd = generalPage.indexOf("</SettingsGroup>");
  const shortcutIndex = generalPage.indexOf("<ShortcutReferenceGroup");
  const capabilitiesIndex = generalPage.indexOf('desktopCapabilities?.platform === "linux"');

  // 位置：紧跟「窗口快捷键」所在的「行为」分组，位于检查更新之后、Linux 能力分组之前。
  assert.ok(behaviorGroupEnd >= 0 && shortcutIndex > behaviorGroupEnd);
  assert.ok(capabilitiesIndex > shortcutIndex);
  assert.match(
    generalPage,
    /<SettingsGroup\s+focusableTitle\s+label=\{t\.shortcutReferenceGroupLabel\}\s+settingId="general\.shortcut-reference"/,
  );
  assert.match(generalPage, /isMacOs=\{isMacOs\}/);
  assert.match(generalPage, /windowShortcut=\{settingsDraft\.windowShortcut\}/);

  // 紧凑只读两列表格：动作与按键，keycap 复用 footer 的同一套样式。
  assert.match(groupSource, /<table className=\{ui\.shortcutReferenceTable\}>/);
  assert.match(groupSource, /<th scope="col">\{t\.shortcutReferenceActionColumn\}<\/th>/);
  assert.match(groupSource, /<th scope="col">\{t\.shortcutReferenceKeyColumn\}<\/th>/);
  assert.match(groupSource, /<kbd className=\{ui\.menuShortcut\}>/);
  assert.match(groupSource, /<span className=\{ui\.menuShortcutKey\}/);
  assert.match(footerSource, /<kbd aria-hidden="true" className=\{ui\.menuShortcut\}>/);
  assert.doesNotMatch(groupSource, /<button|<input|<select|<textarea/);
  assert.match(
    stylesSource,
    /shortcutReferenceRow: "border-b border-\[var\(--mclip-line\)\] last:border-b-0"/,
  );
  assert.match(stylesSource, /shortcutReferenceKeys: "w-\[1%\] whitespace-nowrap px-4 py-1\.5 text-right"/);

  // 分组变长只让内容区滚动，不改变固定窗口尺寸与侧栏栅格。
  assert.match(stylesSource, /preferencesContent:\s*"mclip-scrollbar min-h-0 overflow-y-auto/);
  assert.match(stylesSource, /grid-cols-\[220px_minmax\(0,1fr\)\]/);
});
