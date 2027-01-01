// 前后端共享的数据结构。字段命名需要和 Rust serde 的 camelCase 输出保持一致。

export type ResolvedAppLanguage = "zhCn" | "en" | "ja";
export type AppLanguage = "system" | ResolvedAppLanguage;
export type HistoryKind = "text" | "image" | "files";
export type MenuBarIconStyle = "appIcon" | "light" | "m";
export type AppearanceTheme = "system" | "light" | "dark";
export type SecretType =
  | "pemPrivateKey"
  | "jwt"
  | "awsAccessKeyId"
  | "openAiApiKey";
export type PerformanceClock = "rust" | "frontend";
export type PerformanceMilestoneName =
  | "processEntry"
  | "setupStart"
  | "trayReady"
  | "bootstrapReady"
  | "routeReady"
  | "listenersReady"
  | "historyReady"
  | "mainShowRequest"
  | "mainNativeVisible"
  | "mainPainted"
  | "previewRequest"
  | "previewNativeVisible"
  | "previewPainted"
  | "viewerRequest"
  | "viewerNativeVisible"
  | "viewerPainted"
  | "imageCacheHit"
  | "imageCacheMiss"
  | "imageReady"
  | "imageError"
  | "pageProbeReady"
  | "pageRequest"
  | "pageDispatchReady"
  | "pagePainted"
  | "historySnapshotRead"
  | "textTransformComplete";

export type PerformancePageAction =
  | "openAbout" | "openPreferences" | "openQuickAction" | "mainSearch"
  | "preferencesGeneral" | "preferencesAppearance" | "preferencesHistory"
  | "preferencesPrivacy" | "preferencesTextActions" | "preferencesCli"
  | "preferencesSearch" | "preferencesSave";

export interface PerformancePageRequest {
  action: PerformancePageAction;
  interactionId: string;
}
export type PerformanceWindowLabel =
  | "main"
  | "preview"
  | "preview-detail"
  | "image-viewer"
  | "about"
  | "quick-action"
  | "preferences";
export type PerformanceOutcome = "success" | "failure";
export type PerformanceAutomationAction = "openViewer" | "closeViewer";
export type AuxiliaryWindowLabel =
  | "preview"
  | "preview-detail"
  | "image-viewer"
  | "about"
  | "quick-action"
  | "preferences";

export type PerformanceMilestone = {
  clock: PerformanceClock;
  elapsedMs: number;
  fixtureSize: number | null;
  interactionId: string | null;
  milestone: PerformanceMilestoneName;
  outcome: PerformanceOutcome;
  windowLabel: PerformanceWindowLabel | null;
  textTransformAction?: TextTransformAction;
  durationMs?: number;
};

export type TextTransformAction =
  | "jsonPrettify"
  | "jsonMinify"
  | "base64Encode"
  | "base64Decode"
  | "urlComponentEncode"
  | "urlComponentDecode";

export type TextQuickActionSettings = {
  json: boolean;
  base64: boolean;
  urlComponent: boolean;
};

export type TextTransformRequest = {
  action: TextTransformAction;
  input: string;
};

export type TextTransformResult = {
  action: TextTransformAction;
  output: string;
  inputBytes: number;
  outputBytes: number;
};

export type TextTransformErrorCode =
  | "inputTooLarge"
  | "outputTooLarge"
  | "invalidJson"
  | "invalidBase64"
  | "nonUtf8Base64"
  | "invalidPercentEncoding"
  | "nonUtf8PercentEncoding"
  | "workerFailed";

export type TextTransformError = {
  action: TextTransformAction;
  code: TextTransformErrorCode;
  inputBytes: number;
  outputBytes: number | null;
};

export type QuickActionPayload = TextTransformResult & {
  appearanceTheme: AppearanceTheme;
  language: AppLanguage;
  targetId: string;
};

export type EnabledHistoryTypes = Record<HistoryKind, boolean>;
export type CliInstallState =
  | "notInstalled"
  | "current"
  | "outdated"
  | "newer"
  | "unknown";

export type AppSettings = {
  autoCheckUpdates: boolean;
  autoPaste: boolean;
  enabledHistoryTypes: EnabledHistoryTypes;
  language: AppLanguage;
  launchAtLogin: boolean;
  windowShortcut: string;
  maxHistoryCount: number;
  maxPinnedItems: number;
  menuBarIconStyle: MenuBarIconStyle;
  mainWindowItemCount: number;
  historyGroupItemCount: number;
  showHistoryItemNumbers: boolean;
  showMainWindowBrand: boolean;
  appearanceTheme: AppearanceTheme;
  maskSensitiveContent: boolean;
  ignoredSourceAppIds: string[];
  textQuickActions: TextQuickActionSettings;
};

export type UpdateCheckResult =
  | { kind: "available"; latestVersion: string }
  | { kind: "upToDate"; currentVersion: string }
  | { kind: "notFound" };

export type CliInstallStatus = {
  executableName: string;
  installCommand: string;
  installDir: string;
  installPath: string;
  installedVersion: string | null;
  isInstalled: boolean;
  isOnPath: boolean;
  platformSupported: boolean;
  state: CliInstallState;
  targetVersion: string;
};

export type AutoPastePermissionStatus = {
  appPath: string | null;
  isGranted: boolean;
  requiresPermission: boolean;
  settingsUrl: string | null;
};

export type SourceAppDetectionStatus = {
  capability: "available" | "degraded" | "unavailable";
  reasonCode: string;
};

export interface SourceApplicationOption {
  id: string;
  displayName: string;
  iconDataUrl: string | null;
}

export type DesktopCapabilityStatus =
  | "available"
  | "degraded"
  | "unavailable";

export type DesktopSessionKind =
  | "macOs"
  | "windows"
  | "x11"
  | "xWayland"
  | "wayland"
  | "unknown";

export type DesktopCapability = {
  reasonCode: string;
  status: DesktopCapabilityStatus;
};

export type DesktopCapabilities = {
  autoPaste: DesktopCapability;
  clipboardHistory: DesktopCapability;
  clipboardWrite: DesktopCapability;
  globalShortcut: DesktopCapability;
  launchAtLogin: DesktopCapability;
  platform: string;
  sessionKind: DesktopSessionKind;
  sourceAppDetection: DesktopCapability;
  trayActivation: DesktopCapability;
};

export type ImageCacheStats = {
  hits: number;
  misses: number;
  peakEncodedBytes: number;
  retainedEncodedBytes: number;
};

export type HistoryEntryBase = {
  copyCount: number;
  displayText: string;
  firstCopiedAt: number;
  id: string;
  lastCopiedAt: number;
  sourceApp: string | null;
  isPinned: boolean;
  pinnedAt: number | null;
};

export type TextHistoryEntry = HistoryEntryBase & {
  kind: "text";
  text: string;
  secretType: SecretType | null;
  secretDetectorVersion: number | null;
};

export type ImageHistoryEntry = HistoryEntryBase & {
  kind: "image";
  imagePath: string;
  width: number;
  height: number;
  byteSize: number;
  contentHash: string;
};

export type FilesHistoryEntry = HistoryEntryBase & {
  kind: "files";
  filePaths: string[];
};

export type HistoryEntry =
  | TextHistoryEntry
  | ImageHistoryEntry
  | FilesHistoryEntry;

export type HistorySnapshot = {
  entries: HistoryEntry[];
  revision: number;
};

export interface PinLimitError {
  code: "pinnedHistoryLimitReached";
  message: string;
  current: number;
  max: number;
}
export interface HistoryMutationError {
  code: "historyMutationFailed";
  message: string;
}

export interface CaptureStatus {
  paused: boolean;
  saveFailed: boolean;
  // Epoch milliseconds at which a timed pause resumes capture; null for an indefinite pause.
  resumeAt: number | null;
}
export type HistoryCommandError = PinLimitError | HistoryMutationError;
export type PinFailureNotice =
  | Omit<PinLimitError, "message">
  | { code: "historyMutationFailed" };

export type SensitiveHistoryRevealErrorCode =
  | "itemNotFound"
  | "classificationStale"
  | "historyUnavailable";

export type SensitiveHistoryRevealError = {
  code: SensitiveHistoryRevealErrorCode;
};

type RevisionedHistoryChange = {
  baseRevision: number;
  revision: number;
};

export type HistoryChange =
  | (RevisionedHistoryChange & {
      entries: HistoryEntry[];
      kind: "replace";
    })
  | (RevisionedHistoryChange & {
      entry: HistoryEntry;
      kind: "upsert";
      removedIds: string[];
    })
  | (RevisionedHistoryChange & {
      kind: "remove";
      removedIds: string[];
    })
  | (RevisionedHistoryChange & {
      kind: "clear";
    });

export type HistoryPreviewInvalidation =
  | (RevisionedHistoryChange & {
      closeCurrentPreview: true;
      kind: "replace" | "clear";
    })
  | (RevisionedHistoryChange & {
      closeCurrentPreview: boolean;
      kind: "remove";
      removedIds: string[];
    })
  | (RevisionedHistoryChange & {
      closeCurrentPreview: boolean;
      entry: HistoryEntry;
      kind: "upsert";
      removedIds: string[];
    });

export type HistoryListItem = HistoryEntry & {
  renderId: string;
  position: number;
};

export interface HistoryQuery {
  text: string;
  kind?: HistoryKind;
  pinned?: boolean;
  offset: number;
  limit: number;
  expectedRevision?: number;
}

export interface HistoryPage {
  revision: number;
  entries: Array<HistoryEntry & { position: number }>;
  totalCount: number;
  pinnedCount: number;
  matchedOrdinaryCount: number;
  nextOffset: number | null;
}

export type HistoryGroupInfo = {
  endPosition: number;
  index: number;
  label: string;
  startPosition: number;
};

export type HistoryGroupPreviewPayload = {
  autoPaste: boolean;
  appearanceTheme: AppearanceTheme;
  kind: "group";
  group: HistoryGroupInfo;
  // 已规范化的搜索关键词，供独立窗口高亮；null 表示没有搜索词。
  highlight: string | null;
  historyRevision: number;
  items: HistoryListItem[];
  language: AppLanguage;
  maskSensitiveContent: boolean;
  performanceInteractionId: string | null;
  showHistoryItemNumbers: boolean;
  textQuickActions: TextQuickActionSettings;
};

export type HistoryItemPreviewPayload = {
  autoPaste: boolean;
  appearanceTheme: AppearanceTheme;
  highlight: string | null;
  historyRevision: number;
  kind: "item";
  item: HistoryListItem;
  language: AppLanguage;
  maskSensitiveContent: boolean;
  performanceInteractionId: string | null;
  textQuickActions: TextQuickActionSettings;
};

export type ImageViewerPayload = {
  appearanceTheme: AppearanceTheme;
  autoPaste: boolean;
  item: Extract<HistoryListItem, { kind: "image" }>;
  language: AppLanguage;
  performanceInteractionId: string | null;
};

export type ImageSaveOutcome = "saved" | "cancelled";

// `imageSaveUnavailable` / `imageSaveBusy` 是命令边界与并发拒绝，不是用户可见的保存失败。
export type ImageSaveErrorCode =
  | "imageSaveUnavailable"
  | "imageSaveBusy"
  | "imageSaveFailed"
  | "imageSourceMissing";

export type PerformanceInteraction = {
  interactionId: string;
};

export type HistoryPreviewPayload =
  | HistoryGroupPreviewPayload
  | HistoryItemPreviewPayload;

export type HistoryPreviewKeyboardNavigationPayload =
  | {
      groupIndex: number;
      kind: "activate-first-group-item";
    }
  | {
      groupIndex: number;
      kind: "move-group-item";
      offset: -1 | 1;
    }
  | {
      groupIndex: number;
      kind: "clear-group-item";
    }
  | {
      groupIndex: number;
      kind: "select-group-item";
      copyOnly: boolean;
    };

export type HistoryPreviewGroupItemActivatedPayload = {
  groupIndex: number;
};

export type HistoryPreviewMeasuredPayload = {
  groupIndex: number;
  height: number;
};
