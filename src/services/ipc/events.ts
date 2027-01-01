import {
  emitTo,
  listen as listenRaw,
  type EventCallback,
  type EventName,
  type Options,
  type UnlistenFn,
} from "@tauri-apps/api/event";

import type {
  CaptureStatus,
  AppSettings,
  PinFailureNotice,
  HistoryChange,
  HistoryItemPreviewPayload,
  HistoryPreviewGroupItemActivatedPayload,
  HistoryPreviewKeyboardNavigationPayload,
  HistoryPreviewMeasuredPayload,
  HistoryPreviewInvalidation,
  HistoryPreviewPayload,
  ImageViewerPayload,
  PerformanceAutomationAction,
  PerformanceInteraction,
  QuickActionPayload,
  SensitiveHistoryRevealError,
} from "../../types";
import type { PreviewWindowPosition } from "./commands";

const HISTORY_CHANGED_EVENT = "history-changed";
const HISTORY_PREVIEW_INVALIDATED_EVENT = "history-preview-invalidated";
const SETTINGS_UPDATED_EVENT = "settings-updated";
const HISTORY_PREVIEW_UPDATED_EVENT = "history-preview-updated";
const HISTORY_PREVIEW_DETAIL_UPDATED_EVENT =
  "history-preview-detail-updated";
const HISTORY_PREVIEW_PLACEMENT_UPDATED_EVENT =
  "history-preview-placement-updated";
const HISTORY_PREVIEW_CONNECTOR_UPDATED_EVENT = "history-preview-connector-updated";
const HISTORY_PREVIEW_KEYBOARD_NAVIGATION_EVENT =
  "history-preview-keyboard-navigation";
const HISTORY_PREVIEW_GROUP_ITEM_ACTIVATED_EVENT =
  "history-preview-group-item-activated";
const HISTORY_PREVIEW_MEASURED_EVENT = "history-preview-measured";
const HISTORY_PREVIEW_CLOSE_REQUESTED_EVENT = "history-preview-close-requested";
const HISTORY_PREVIEW_POINTER_ENTERED_EVENT = "history-preview-pointer-entered";
const HISTORY_PREVIEW_SELECTION_STARTED_EVENT =
  "history-preview-selection-started";
const HISTORY_PREVIEW_SELECTION_CANCELLED_EVENT =
  "history-preview-selection-cancelled";
const IMAGE_VIEWER_UPDATED_EVENT = "image-viewer-updated";
const QUICK_ACTION_UPDATED_EVENT = "quick-action-updated";
const MAIN_WINDOW_SHOWN_EVENT = "main-window-shown";
const PERFORMANCE_AUTOMATION_EVENT = "performance-automation";
const SENSITIVE_REVEAL_RESET_EVENT = "sensitive-reveal-reset";
const SENSITIVE_HISTORY_REVEAL_FAILED_EVENT =
  "sensitive-history-reveal-failed";
const MAIN_WINDOW_LABEL = "main";
const PREVIEW_WINDOW_LABEL = "preview";
const PREVIEW_DETAIL_WINDOW_LABEL = "preview-detail";
const IMAGE_VIEWER_WINDOW_LABEL = "image-viewer";
const QUICK_ACTION_WINDOW_LABEL = "quick-action";

export type PreviewConnectorFrame = {
  edge: "left" | "right";
  sourceOffsetY: number;
  height: number;
};

export type PreviewConnectorUpdate =
  | { kind: "frame"; frame: PreviewConnectorFrame | null }
  | { kind: "row"; interactionId: string; centerY: number | null };

type RuntimeUnlistenFn = () => void | Promise<void>;

export function createIdempotentUnlisten(
  unlisten: RuntimeUnlistenFn,
): UnlistenFn {
  let didUnlisten = false;

  return () => {
    if (didUnlisten) {
      return;
    }

    didUnlisten = true;
    try {
      const result = unlisten();
      if (result instanceof Promise) {
        void result.catch(() => undefined);
      }
    } catch {
      // Listener teardown is best-effort while a WebView is being replaced.
    }
  };
}

function listen<T>(
  event: EventName,
  handler: EventCallback<T>,
  options?: Options,
): Promise<UnlistenFn> {
  return listenRaw(event, handler, options).then(createIdempotentUnlisten);
}

export function updateQuickActionWindow(payload: QuickActionPayload) {
  return emitTo(QUICK_ACTION_WINDOW_LABEL, QUICK_ACTION_UPDATED_EVENT, payload);
}

export function listenToQuickActionUpdated(
  handler: (payload: QuickActionPayload) => void,
) {
  return listen<QuickActionPayload>(QUICK_ACTION_UPDATED_EVENT, (event) =>
    handler(event.payload),
  );
}

export function updateHistoryPreviewWindow(payload: HistoryPreviewPayload) {
  return emitTo(PREVIEW_WINDOW_LABEL, HISTORY_PREVIEW_UPDATED_EVENT, payload);
}

export function listenToSensitiveRevealReset(handler: () => void) {
  return listen<void>(SENSITIVE_REVEAL_RESET_EVENT, handler);
}

export function listenToSensitiveHistoryRevealFailed(
  handler: (error: SensitiveHistoryRevealError) => void,
) {
  return listen<SensitiveHistoryRevealError>(
    SENSITIVE_HISTORY_REVEAL_FAILED_EVENT,
    (event) => handler(event.payload),
  );
}

export function updateHistoryPreviewDetailWindow(
  payload: HistoryItemPreviewPayload,
) {
  return emitTo(
    PREVIEW_DETAIL_WINDOW_LABEL,
    HISTORY_PREVIEW_DETAIL_UPDATED_EVENT,
    payload,
  );
}

export function updateImageViewerWindow(payload: ImageViewerPayload) {
  return emitTo(IMAGE_VIEWER_WINDOW_LABEL, IMAGE_VIEWER_UPDATED_EVENT, payload);
}

export function sendHistoryPreviewKeyboardNavigation(
  payload: HistoryPreviewKeyboardNavigationPayload,
) {
  return emitTo(
    PREVIEW_WINDOW_LABEL,
    HISTORY_PREVIEW_KEYBOARD_NAVIGATION_EVENT,
    payload,
  );
}

export function notifyHistoryPreviewGroupItemActivated(
  payload: HistoryPreviewGroupItemActivatedPayload,
) {
  return emitTo(
    MAIN_WINDOW_LABEL,
    HISTORY_PREVIEW_GROUP_ITEM_ACTIVATED_EVENT,
    payload,
  );
}

export function reportHistoryPreviewMeasured(
  payload: HistoryPreviewMeasuredPayload,
) {
  return emitTo(MAIN_WINDOW_LABEL, HISTORY_PREVIEW_MEASURED_EVENT, payload);
}

export function updateHistoryPreviewConnectorRow(
  windowLabel: typeof PREVIEW_WINDOW_LABEL | typeof PREVIEW_DETAIL_WINDOW_LABEL,
  interactionId: string,
  centerY: number | null,
) {
  return emitTo<PreviewConnectorUpdate>(windowLabel, HISTORY_PREVIEW_CONNECTOR_UPDATED_EVENT, {
    kind: "row",
    interactionId,
    centerY,
  });
}

export function listenToHistoryPreviewConnectorUpdated(
  windowLabel: typeof PREVIEW_WINDOW_LABEL | typeof PREVIEW_DETAIL_WINDOW_LABEL,
  handler: (update: PreviewConnectorUpdate) => void,
) {
  return listen<PreviewConnectorUpdate>(HISTORY_PREVIEW_CONNECTOR_UPDATED_EVENT, ({ payload }) => {
    handler(payload);
  }, { target: windowLabel });
}

export function notifyHistoryPreviewPlacementUpdated(
  placement: PreviewWindowPosition,
) {
  return emitTo(
    MAIN_WINDOW_LABEL,
    HISTORY_PREVIEW_PLACEMENT_UPDATED_EVENT,
    placement,
  );
}

export function requestHistoryPreviewClose() {
  return emitTo(MAIN_WINDOW_LABEL, HISTORY_PREVIEW_CLOSE_REQUESTED_EVENT);
}

export function notifyHistoryPreviewPointerEntered() {
  return emitTo(MAIN_WINDOW_LABEL, HISTORY_PREVIEW_POINTER_ENTERED_EVENT);
}

export function notifyHistoryPreviewSelectionStarted() {
  return emitTo(MAIN_WINDOW_LABEL, HISTORY_PREVIEW_SELECTION_STARTED_EVENT);
}

export function notifyHistoryPreviewSelectionCancelled() {
  return emitTo(MAIN_WINDOW_LABEL, HISTORY_PREVIEW_SELECTION_CANCELLED_EVENT);
}

export function listenToHistoryChanged(
  handler: (change: HistoryChange) => void,
): Promise<UnlistenFn> {
  return listen<HistoryChange>(HISTORY_CHANGED_EVENT, (event) => {
    handler(event.payload);
  });
}

export function listenToHistoryPreviewInvalidated(
  handler: (invalidation: HistoryPreviewInvalidation) => void,
): Promise<UnlistenFn> {
  return listen<HistoryPreviewInvalidation>(
    HISTORY_PREVIEW_INVALIDATED_EVENT,
    (event) => {
      handler(event.payload);
    },
  );
}

export function listenToCaptureStatus(handler: (status: CaptureStatus) => void): Promise<UnlistenFn> {
  return listen<CaptureStatus>("capture-status-updated", ({ payload }) => handler(payload));
}

export function listenToSettingsUpdated(
  handler: (settings: AppSettings) => void,
): Promise<UnlistenFn> {
  return listen<AppSettings>(SETTINGS_UPDATED_EVENT, (event) => {
    handler(event.payload);
  });
}

export function listenToMainWindowShown(
  handler: (interactionId: string | null) => void,
): Promise<UnlistenFn> {
  return listen<PerformanceInteraction>(MAIN_WINDOW_SHOWN_EVENT, (event) => {
    handler(event.payload?.interactionId ?? null);
  });
}

export function listenToPerformanceAutomation(
  handler: (action: PerformanceAutomationAction) => void,
): Promise<UnlistenFn> {
  return listen<PerformanceAutomationAction>(
    PERFORMANCE_AUTOMATION_EVENT,
    (event) => {
      handler(event.payload);
    },
  );
}

export function listenToHistoryPreviewUpdated(
  handler: (payload: HistoryPreviewPayload) => void,
): Promise<UnlistenFn> {
  return listen<HistoryPreviewPayload>(HISTORY_PREVIEW_UPDATED_EVENT, (event) => {
    handler(event.payload);
  });
}

export function listenToHistoryPreviewDetailUpdated(
  handler: (payload: HistoryItemPreviewPayload) => void,
): Promise<UnlistenFn> {
  return listen<HistoryItemPreviewPayload>(
    HISTORY_PREVIEW_DETAIL_UPDATED_EVENT,
    (event) => {
      handler(event.payload);
    },
  );
}

export function listenToImageViewerUpdated(
  handler: (payload: ImageViewerPayload) => void,
): Promise<UnlistenFn> {
  return listen<ImageViewerPayload>(IMAGE_VIEWER_UPDATED_EVENT, (event) => {
    handler(event.payload);
  });
}

export function listenToHistoryPreviewPlacementUpdated(
  handler: (placement: PreviewWindowPosition) => void,
): Promise<UnlistenFn> {
  return listen<PreviewWindowPosition>(
    HISTORY_PREVIEW_PLACEMENT_UPDATED_EVENT,
    (event) => {
      handler(event.payload);
    },
  );
}

export function listenToHistoryPreviewKeyboardNavigation(
  handler: (payload: HistoryPreviewKeyboardNavigationPayload) => void,
): Promise<UnlistenFn> {
  return listen<HistoryPreviewKeyboardNavigationPayload>(
    HISTORY_PREVIEW_KEYBOARD_NAVIGATION_EVENT,
    (event) => {
      handler(event.payload);
    },
  );
}

export function listenToHistoryPreviewGroupItemActivated(
  handler: (payload: HistoryPreviewGroupItemActivatedPayload) => void,
): Promise<UnlistenFn> {
  return listen<HistoryPreviewGroupItemActivatedPayload>(
    HISTORY_PREVIEW_GROUP_ITEM_ACTIVATED_EVENT,
    (event) => {
      handler(event.payload);
    },
  );
}

export function listenToHistoryPreviewMeasured(
  handler: (payload: HistoryPreviewMeasuredPayload) => void,
): Promise<UnlistenFn> {
  return listen<HistoryPreviewMeasuredPayload>(
    HISTORY_PREVIEW_MEASURED_EVENT,
    (event) => {
      handler(event.payload);
    },
  );
}

export function listenToHistoryPreviewCloseRequested(
  handler: () => void,
): Promise<UnlistenFn> {
  return listen(HISTORY_PREVIEW_CLOSE_REQUESTED_EVENT, () => {
    handler();
  });
}

export function listenToHistoryPreviewPointerEntered(
  handler: () => void,
): Promise<UnlistenFn> {
  return listen(HISTORY_PREVIEW_POINTER_ENTERED_EVENT, () => {
    handler();
  });
}

export function listenToHistoryPreviewSelectionStarted(
  handler: () => void,
): Promise<UnlistenFn> {
  return listen(HISTORY_PREVIEW_SELECTION_STARTED_EVENT, () => {
    handler();
  });
}

export function listenToHistoryPreviewSelectionCancelled(
  handler: () => void,
): Promise<UnlistenFn> {
  return listen(HISTORY_PREVIEW_SELECTION_CANCELLED_EVENT, () => {
    handler();
  });
}

export function listenToPreferencesOpening(handler: () => void) {
  return listen<void>("preferences-opening", handler);
}

export function sendPinFailureNotice(target: "main" | "image-viewer", notice: PinFailureNotice) {
  return emitTo(target, "pin-failure", notice);
}

export function listenToPinFailureNotice(handler: (notice: unknown) => void) {
  return listen<unknown>("pin-failure", (event) => handler(event.payload));
}

const HISTORY_ACTION_FAILED = "history-action-failed";
const historyFailures = [
  "copyFailed", "itemMissing", "hideFailed", "pasteFailed", "deleteFailed", "clearFailed",
  "imageSaveFailed", "imageSourceMissing",
] as const;
export type HistoryFailure = (typeof historyFailures)[number];

export function reportHistoryFailure(code: HistoryFailure, target: "main" | "image-viewer" = "main") {
  void emitTo(target, HISTORY_ACTION_FAILED, code).catch(() => {
    console.error("historyFailureNoticeUndelivered");
  });
}

export function listenToHistoryFailure(handler: (code: HistoryFailure) => void) {
  return listen<unknown>(HISTORY_ACTION_FAILED, ({ payload }) => {
    const code = historyFailures.find((candidate) => candidate === payload);
    if (code) handler(code);
  });
}
