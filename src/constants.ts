// 前端常量与默认偏好。后端会做最终校验，这里用于界面初始值和输入约束。

import type { AppSettings } from "./types";

export const APP_NAME = "MClip";
export const DEFAULT_APP_VERSION = "1.0.0";
export const ITEM_PREVIEW_WIDTH = 304;
export const GROUP_PREVIEW_WIDTH = 320;
// Group details use the same visual and native width as main-item details so
// their surface can sit flush against the group window without a dead gap.
export const GROUP_PREVIEW_DETAIL_WINDOW_WIDTH = ITEM_PREVIEW_WIDTH;
export const GROUP_PREVIEW_WITH_DETAIL_WIDTH =
  GROUP_PREVIEW_WIDTH + GROUP_PREVIEW_DETAIL_WINDOW_WIDTH;

export const MIN_MAX_PINNED_ITEMS = 5;
export const MAX_MAX_PINNED_ITEMS = 20;
export const DEFAULT_MAX_PINNED_ITEMS = 10;

export const MIN_MAX_HISTORY_COUNT = 10;
export const MAX_MAX_HISTORY_COUNT = 5_000;
export const DEFAULT_MAIN_WINDOW_ITEM_COUNT = 10;
export const MAX_HISTORY_PAGE_SIZE = 1_000;
export const DEFAULT_HISTORY_GROUP_ITEM_COUNT = 50;
export const MIN_VISIBLE_ITEM_COUNT = 5;
export const MAX_HISTORY_GROUP_ITEM_COUNT = 100;
export const MAX_IGNORED_SOURCE_APP_COUNT = 100;
export const MAX_SOURCE_APP_IDENTIFIER_LENGTH = 255;

export const DEFAULT_SETTINGS: AppSettings = {
  autoCheckUpdates: false,
  autoPaste: false,
  enabledHistoryTypes: {
    files: true,
    image: true,
    text: true,
  },
  language: "system",
  launchAtLogin: false,
  windowShortcut: "CommandOrControl+Shift+V",
  maxHistoryCount: 200,
  maxPinnedItems: DEFAULT_MAX_PINNED_ITEMS,
  menuBarIconStyle: "light",
  mainWindowItemCount: DEFAULT_MAIN_WINDOW_ITEM_COUNT,
  historyGroupItemCount: DEFAULT_HISTORY_GROUP_ITEM_COUNT,
  showHistoryItemNumbers: true,
  showMainWindowBrand: true,
  appearanceTheme: "system",
  maskSensitiveContent: true,
  ignoredSourceAppIds: [],
  textQuickActions: {
    json: true,
    base64: true,
    urlComponent: true,
  },
};

export function clampHistoryCount(value: number) {
  // 手动输入和步进按钮共用同一套边界限制。
  return Math.min(MAX_MAX_HISTORY_COUNT, Math.max(MIN_MAX_HISTORY_COUNT, value));
}

export function getMaxMainWindowItemCount(maxHistoryCount: number) {
  return Math.min(MAX_HISTORY_PAGE_SIZE, clampHistoryCount(maxHistoryCount));
}

export function clampMainWindowItemCount(value: number, maxHistoryCount: number) {
  return Math.min(
    getMaxMainWindowItemCount(maxHistoryCount),
    Math.max(MIN_VISIBLE_ITEM_COUNT, value),
  );
}

export function clampHistoryGroupItemCount(value: number) {
  return Math.min(
    MAX_HISTORY_GROUP_ITEM_COUNT,
    Math.max(MIN_VISIBLE_ITEM_COUNT, value),
  );
}

export function clampMaxPinnedItems(value: unknown): number {
  return typeof value === "number" && Number.isInteger(value)
    ? Math.min(MAX_MAX_PINNED_ITEMS, Math.max(MIN_MAX_PINNED_ITEMS, value))
    : DEFAULT_MAX_PINNED_ITEMS;
}
