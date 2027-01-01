import { useCallback, useEffect, useRef, useState } from "react";

import { reportHistoryFailure } from "../services/ipc/events";
import { copyHistoryItemFromImageViewer } from "../services/restoreHistoryItem";
import { usePinHistory } from "../hooks/usePinHistory";
import { useApplyAppTheme } from "../hooks/useApplyAppTheme";
import { getTranslations } from "../i18n";
import {
  closeImageViewer,
  deleteHistoryItem,
  getHistoryDetail,
  listenToImageViewerUpdated,
  listenToHistoryPreviewInvalidated,
  saveImageViewerItem,
  toggleImageViewerMaximize,
} from "../lib/tauri";
import type { ImageViewerPayload } from "../types";
import { ui } from "../uiStyles";
import { getImageSaveFailureNotice } from "../utils/imageExport";
import { getMainWindowShortcutPlatform } from "../utils/mainWindowShortcuts";
import { shouldAutoPasteAfterHistorySelection } from "../utils/selectionBehavior";
import { recordFrontendPerformanceAfterPaint } from "../services/performance";
import { reportAuxiliaryListenerReady } from "../services/auxiliaryWindows";
import { DialogWindowFrame } from "./DialogWindowFrame";
import { HistoryDetailDeleteButton } from "./HistoryDetailDeleteButton";
import { HistoryDetailPanel } from "./HistoryDetailPanel";
import { PinToastHost } from "./PinToastHost";
import { HistoryPinButton } from "./HistoryPinButton";
import { CloseIcon, CopyIcon, ExpandIcon, RestoreIcon, SaveIcon } from "./UiIcons";

const EXPORT_SHORTCUT_MODIFIER = getMainWindowShortcutPlatform() === "macos" ? "⌘" : "Ctrl";

export function FullscreenImageViewer() {
  const [payload, setPayload] = useState<ImageViewerPayload | null>(null);
  const [isClosing, setIsClosing] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isChangingSize, setIsChangingSize] = useState(false);
  const [isCopying, setIsCopying] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const isClosingRef = useRef(false);
  const isCopyingRef = useRef(false);
  const isSavingRef = useRef(false);
  // 另存为期间查看器必须保持打开；此期间的关闭请求记下，保存结束后再执行。
  const closeRequestedWhileSavingRef = useRef(false);
  const payloadRef = useRef<ImageViewerPayload | null>(null);
  const applyPayload = useCallback((next: ImageViewerPayload | null) => {
    payloadRef.current = next;
    setPayload(next);
  }, []);
  const translations = getTranslations(payload?.language ?? "system");
  const { isPinPending, togglePin } = usePinHistory(payload);
  useApplyAppTheme(payload?.appearanceTheme ?? "system");

  useEffect(() => {
    let isActive = true;
    let unlisten: (() => void) | undefined;

    void listenToImageViewerUpdated((nextPayload) => {
      isClosingRef.current = false;
      isCopyingRef.current = false;
      isSavingRef.current = false;
      closeRequestedWhileSavingRef.current = false;
      setIsClosing(false);
      setIsCopying(false);
      setIsDeleting(false);
      setIsChangingSize(false);
      setIsSaving(false);
      setIsMaximized(true);
      applyPayload(nextPayload);
    }).then((unsubscribe) => {
      if (isActive) {
        unlisten = unsubscribe;
        reportAuxiliaryListenerReady("imageViewerUpdated");
        return;
      }

      unsubscribe();
    });

    return () => {
      isActive = false;
      unlisten?.();
    };
  }, [applyPayload]);

  const requestToggleMaximize = useCallback(async () => {
    if (isChangingSize || isClosingRef.current || isSavingRef.current) {
      return;
    }

    setIsChangingSize(true);

    try {
      setIsMaximized(await toggleImageViewerMaximize());
    } catch (error) {
      console.error("切换图片查看器窗口尺寸失败:", error);
    } finally {
      setIsChangingSize(false);
    }
  }, [isChangingSize]);

  // 关闭查看器并在成功后清空 payload；失败时恢复可交互状态并向上抛出，让「复制」按阶段上报失败。
  const closeViewerWindow = useCallback(async () => {
    const closingPayload = payloadRef.current;
    isClosingRef.current = true;
    setIsClosing(true);

    try {
      await closeImageViewer();
      if (payloadRef.current === closingPayload) {
        applyPayload(null);
      }
    } catch (error) {
      isClosingRef.current = false;
      setIsClosing(false);
      console.error("关闭图片查看器失败:", error);
      throw error;
    }
  }, [applyPayload]);

  const requestClose = useCallback(async () => {
    if (isSavingRef.current) {
      closeRequestedWhileSavingRef.current = true;
      return;
    }
    if (isClosingRef.current) {
      return;
    }

    try {
      await closeViewerWindow();
    } catch {
      // closeViewerWindow 已记录错误并恢复状态。
    }
  }, [closeViewerWindow]);

  useEffect(() => {
    let active = true;
    let unlisten: (() => void) | undefined;
    void listenToHistoryPreviewInvalidated((change) => {
      const current = payloadRef.current;
      if (!active || !current || isClosingRef.current) return;
      if (change.kind === "clear" || (
        (change.kind === "remove" || change.kind === "upsert") &&
        change.removedIds.includes(current.item.id)
      )) {
        void requestClose();
        return;
      }
      if (change.kind === "upsert" && change.entry.id === current.item.id &&
          change.entry.kind === "image") {
        applyPayload({
          ...current,
          item: { ...change.entry, position: current.item.position, renderId: current.item.renderId },
        });
      } else if (change.kind === "replace") {
        void getHistoryDetail(current.item.id).then((item) => {
          if (!active || payloadRef.current !== current || isClosingRef.current) return;
          if (item?.kind !== "image") {
            void requestClose();
          } else {
            applyPayload({
              ...current,
              item: { ...item, position: current.item.position, renderId: current.item.renderId },
            });
          }
        }).catch(() => {
          if (active) console.error("无法确认图片记录是否仍可用");
        });
      }
    }).then((unsubscribe) => {
      if (active) unlisten = unsubscribe;
      else unsubscribe();
    });
    return () => {
      active = false;
      unlisten?.();
    };
  }, [applyPayload, requestClose]);

  const requestDelete = useCallback(async () => {
    if (!payload || isDeleting || isClosingRef.current || isSavingRef.current) {
      return;
    }

    setIsDeleting(true);

    try {
      await deleteHistoryItem(payload.item.id);
    } catch {
      setIsDeleting(false);
      reportHistoryFailure("deleteFailed", "image-viewer");
      return;
    }

    await requestClose();
    setIsDeleting(false);
  }, [isDeleting, payload, requestClose]);

  // 与列表选中图片条目同一管线：关闭查看器 → 写系统剪贴板 → 隐藏主窗口 → 遵循自动粘贴；
  // Shift 触发时跳过自动粘贴。
  const requestCopy = useCallback(async (copyOnly: boolean) => {
    if (!payload || isClosingRef.current || isCopyingRef.current || isSavingRef.current) {
      return;
    }

    isCopyingRef.current = true;
    setIsCopying(true);

    try {
      await copyHistoryItemFromImageViewer({
        autoPaste: shouldAutoPasteAfterHistorySelection(payload, copyOnly),
        closeViewer: closeViewerWindow,
        id: payload.item.id,
      });
    } finally {
      isCopyingRef.current = false;
      setIsCopying(false);
    }
  }, [closeViewerWindow, payload]);

  // 另存为期间查看器保持打开；取消不是失败，并发拒绝说明对话框已经打开，都不提示。
  const requestSave = useCallback(async () => {
    if (!payload || isClosingRef.current || isSavingRef.current || isCopyingRef.current) {
      return;
    }

    isSavingRef.current = true;
    setIsSaving(true);

    try {
      await saveImageViewerItem(payload.item.id);
    } catch (error) {
      const notice = getImageSaveFailureNotice(error);
      if (notice) {
        reportHistoryFailure(notice, "image-viewer");
      }
    } finally {
      isSavingRef.current = false;
      setIsSaving(false);
      if (closeRequestedWhileSavingRef.current) {
        closeRequestedWhileSavingRef.current = false;
        void requestClose();
      }
    }
  }, [payload, requestClose]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        void requestClose();
        return;
      }

      // ⌘C / Ctrl+C 复制、⌘S / Ctrl+S 另存为，与主窗口聚焦搜索的修饰键判断一致；Shift 只影响复制是否跳过自动粘贴。
      if (!event.metaKey && !event.ctrlKey) {
        return;
      }
      if (event.altKey) {
        return;
      }

      const normalizedKey = event.key.toLowerCase();
      if (normalizedKey !== "c" && normalizedKey !== "s") {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      if (normalizedKey === "c") {
        void requestCopy(event.shiftKey);
      } else {
        void requestSave();
      }
    };

    window.addEventListener("keydown", handleKeyDown, true);

    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [requestClose, requestCopy, requestSave]);

  useEffect(() => {
    if (payload) {
      recordFrontendPerformanceAfterPaint("viewerPainted", {
        interactionId: payload.performanceInteractionId,
        windowLabel: "image-viewer",
      });
    }
  }, [payload]);

  if (!payload) {
    return null;
  }

  const exportDisabled = isClosing || isCopying || isSaving || isDeleting;
  const t = translations.imageViewer;

  return (
    <DialogWindowFrame className={ui.imageViewerWindowFrame}>
      <PinToastHost language={payload.language} />
      <HistoryDetailPanel
        ariaLabel={t.ariaLabel}
        appearanceTheme={payload.appearanceTheme}
        className={ui.imageViewerDetail}
        draggableHeader
        headerAction={
          <>
            <HistoryPinButton
              disabled={isClosing || isDeleting || isPinPending || isCopying}
              isPinned={payload.item.isPinned}
              label={payload.item.isPinned ? translations.history.unpinItemAriaLabel : translations.history.pinItemAriaLabel}
              onToggle={() => {
                void togglePin(payload.item.id);
              }}
            />
            <button
              aria-label={t.copyAriaLabel}
              className={ui.historyDetailExportButton}
              disabled={exportDisabled}
              onClick={(event) => {
                event.stopPropagation();
                void requestCopy(event.shiftKey);
              }}
              title={`${t.copyAriaLabel} ${EXPORT_SHORTCUT_MODIFIER}C`}
              type="button"
            >
              <CopyIcon className={ui.fullscreenIcon} />
            </button>
            <button
              aria-label={t.saveAriaLabel}
              className={ui.historyDetailExportButton}
              disabled={exportDisabled}
              onClick={(event) => {
                event.stopPropagation();
                void requestSave();
              }}
              title={`${t.saveAriaLabel} ${EXPORT_SHORTCUT_MODIFIER}S`}
              type="button"
            >
              <SaveIcon className={ui.fullscreenIcon} />
            </button>
            <button
              aria-label={
                isMaximized
                  ? t.restoreAriaLabel
                  : t.maximizeAriaLabel
              }
              aria-pressed={isMaximized}
              className={ui.historyDetailFullscreenButton}
              disabled={isChangingSize || isClosing || isDeleting || isSaving || isCopying}
              onClick={() => {
                void requestToggleMaximize();
              }}
              title={
                isMaximized
                  ? t.restoreAriaLabel
                  : t.maximizeAriaLabel
              }
              type="button"
            >
              {isMaximized ? (
                <RestoreIcon className={ui.fullscreenIcon} />
              ) : (
                <ExpandIcon className={ui.fullscreenIcon} />
              )}
            </button>

            <HistoryDetailDeleteButton
              disabled={isDeleting || isClosing || isSaving || isCopying}
              label={translations.history.deleteItemAriaLabel}
              onDelete={() => {
                void requestDelete();
              }}
            />

            <button
              aria-label={t.closeAriaLabel}
              className={ui.historyDetailFullscreenButton}
              disabled={isClosing || isDeleting || isSaving || isCopying}
              onClick={() => {
                void requestClose();
              }}
              title={t.closeAriaLabel}
              type="button"
            >
              <CloseIcon className={ui.fullscreenIcon} />
            </button>
          </>
        }
        item={payload.item}
        language={payload.language}
        performanceInteractionId={payload.performanceInteractionId}
        presentation="viewer"
        role="dialog"
        translations={translations.history}
      />
    </DialogWindowFrame>
  );
}
