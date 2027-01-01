import type { AppTranslations } from "../i18n";
import {
  getMainWindowShortcutKeys,
  type MainWindowShortcutAction,
  type MainWindowShortcutPlatform,
} from "./mainWindowShortcuts";
import { formatWindowShortcut } from "./windowShortcut";

type PreferencesTranslations = AppTranslations["preferences"];

export type ShortcutCatalogTextKey = {
  [Key in keyof PreferencesTranslations]: PreferencesTranslations[Key] extends string
    ? Key
    : never;
}[keyof PreferencesTranslations];

export type ShortcutCatalogScope = "global" | "main" | "auxiliary";

export type ShortcutCatalogEntry = {
  actionKey: ShortcutCatalogTextKey;
  id: string;
  keys: readonly string[];
};

export type ShortcutCatalogGroup = {
  entries: readonly ShortcutCatalogEntry[];
  scope: ShortcutCatalogScope;
  titleKey: ShortcutCatalogTextKey;
};

// 只读目录。主窗口三个动作的 keycap 与 footer 共用 mainWindowShortcuts；其余键位与各窗口的 keydown
// 处理逐项对应，由 tests/shortcutCatalog.test.mjs 对照处理模块，改按键时两处同步。
export function getShortcutCatalog(
  platform: MainWindowShortcutPlatform,
  windowShortcut: string,
): ShortcutCatalogGroup[] {
  const isMacOs = platform === "macos";
  const primaryModifier = isMacOs ? "⌘" : "Ctrl";
  const shiftModifier = isMacOs ? "⇧" : "Shift";
  const footerAction = (
    action: MainWindowShortcutAction,
    actionKey: ShortcutCatalogTextKey,
  ): ShortcutCatalogEntry => ({
    actionKey,
    id: `main.${action}`,
    keys: getMainWindowShortcutKeys(action, platform),
  });

  return [
    {
      scope: "global",
      titleKey: "shortcutReferenceScopeGlobal",
      entries: [
        {
          id: "global.toggle-main-window",
          actionKey: "shortcutActionToggleMainWindow",
          // macOS 以 en space 分隔符号，其它平台以 + 连接。
          keys: formatWindowShortcut(windowShortcut, isMacOs).split(/[\u2002+]/),
        },
      ],
    },
    {
      scope: "main",
      titleKey: "shortcutReferenceScopeMain",
      entries: [
        { id: "main.move-focus", actionKey: "shortcutActionMoveFocus", keys: ["↑", "↓"] },
        { id: "main.select", actionKey: "shortcutActionSelect", keys: ["Enter"] },
        { id: "main.select-copy-only", actionKey: "shortcutActionSelectCopyOnly", keys: [shiftModifier, "Enter"] },
        { id: "main.select-by-number", actionKey: "shortcutActionSelectByNumber", keys: ["1–9", "0"] },
        { id: "main.delete", actionKey: "shortcutActionDelete", keys: ["Delete", "⌫"] },
        { id: "main.open-group-preview", actionKey: "shortcutActionOpenGroupPreview", keys: ["←", "→"] },
        { id: "main.move-in-group-preview", actionKey: "shortcutActionMoveInGroupPreview", keys: ["↑", "↓"] },
        { id: "main.select-in-group-preview", actionKey: "shortcutActionSelectInGroupPreview", keys: ["Enter"] },
        { id: "main.select-in-group-preview-copy-only", actionKey: "shortcutActionSelectCopyOnly", keys: [shiftModifier, "Enter"] },
        { id: "main.leave-group-preview", actionKey: "shortcutActionLeaveGroupPreview", keys: ["←", "→"] },
        { id: "main.escape", actionKey: "shortcutActionEscape", keys: ["Esc"] },
        { id: "main.focus-search", actionKey: "shortcutActionFocusSearch", keys: [primaryModifier, "F"] },
        footerAction("clearHistory", "shortcutActionClearHistory"),
        footerAction("preferences", "shortcutActionPreferences"),
        footerAction("quit", "shortcutActionQuit"),
      ],
    },
    {
      scope: "auxiliary",
      titleKey: "shortcutReferenceScopeOther",
      entries: [
        { id: "auxiliary.image-viewer-copy", actionKey: "shortcutActionCopyImageViewer", keys: [primaryModifier, "C"] },
        { id: "auxiliary.image-viewer-copy-only", actionKey: "shortcutActionCopyImageViewerCopyOnly", keys: [shiftModifier, primaryModifier, "C"] },
        { id: "auxiliary.image-viewer-save", actionKey: "shortcutActionSaveImageViewer", keys: [primaryModifier, "S"] },
        { id: "auxiliary.image-viewer", actionKey: "shortcutActionCloseImageViewer", keys: ["Esc"] },
        { id: "auxiliary.quick-action", actionKey: "shortcutActionQuickActionEscape", keys: ["Esc"] },
        { id: "auxiliary.about", actionKey: "shortcutActionCloseAbout", keys: ["Esc"] },
        { id: "auxiliary.preferences", actionKey: "shortcutActionClosePreferences", keys: ["Esc"] },
      ],
    },
  ];
}
