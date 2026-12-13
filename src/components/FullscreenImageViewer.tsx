import { useCallback, useEffect, useRef, useState } from "react";

import { reportHistoryFailure } from "../services/ipc/events";
import { usePinHistory } from "../hooks/usePinHistory";
import { useApplyAppTheme } from "../hooks/useApplyAppTheme";
import { getTranslations } from "../i18n";
import {
  closeImageViewer,
  deleteHistoryItem,
  getHistoryDetail,
  listenToImageViewerUpdated,
  listenToHistoryPreviewInvalidated,
  toggleImageViewerMaximize,
} from "../lib/tauri";
import type { ImageViewerPayload } from "../types";
import { ui } from "../uiStyles";
import { recordFrontendPerformanceAfterPaint } from "../services/performance";
import { reportAuxiliaryListenerReady } from "../services/auxiliaryWindows";
import { DialogWindowFrame } from "./DialogWindowFrame";
import { HistoryDetailDeleteButton } from "./HistoryDetailDeleteButton";
import { HistoryDetailPanel } from "./HistoryDetailPanel";
import { PinToastHost } from "./PinToastHost";
import { HistoryPinButton } from "./HistoryPinButton";
import { CloseIcon, ExpandIcon, RestoreIcon } from "./UiIcons";

export function FullscreenImageViewer() {
  const [payload, setPayload] = useState<ImageViewerPayload | null>(null);
  const [isClosing, setIsClosing] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isChangingSize, setIsChangingSize] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const isClosingRef = useRef(false);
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
      setIsClosing(false);
      setIsDeleting(false);
      setIsChangingSize(false);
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
    if (isChangingSize || isClosingRef.current) {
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

  const requestClose = useCallback(async () => {
    if (isClosingRef.current) {
      return;
    }

    isClosingRef.current = true;
    setIsClosing(true);

    const closingPayload = payloadRef.current;
    try {
      await closeImageViewer();
      if (payloadRef.current === closingPayload) {
        applyPayload(null);
      }
    } catch (error) {
      isClosingRef.current = false;
      setIsClosing(false);
      console.error("关闭图片查看器失败:", error);
    }
  }, [applyPayload]);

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
    if (!payload || isDeleting || isClosingRef.current) {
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

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      void requestClose();
    };

    window.addEventListener("keydown", handleKeyDown, true);

    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [requestClose]);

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

  return (
    <DialogWindowFrame className={ui.imageViewerWindowFrame}>
      <PinToastHost language={payload.language} />
      <HistoryDetailPanel
        ariaLabel={translations.imageViewer.ariaLabel}
        appearanceTheme={payload.appearanceTheme}
        className={ui.imageViewerDetail}
        draggableHeader
        headerAction={
          <>
            <HistoryPinButton
              disabled={isClosing || isDeleting || isPinPending}
              isPinned={payload.item.isPinned}
              label={payload.item.isPinned ? translations.history.unpinItemAriaLabel : translations.history.pinItemAriaLabel}
              onToggle={() => {
                void togglePin(payload.item.id);
              }}
            />
            <button
              aria-label={
                isMaximized
                  ? translations.imageViewer.restoreAriaLabel
                  : translations.imageViewer.maximizeAriaLabel
              }
              aria-pressed={isMaximized}
              className={ui.historyDetailFullscreenButton}
              disabled={isChangingSize || isClosing || isDeleting}
              onClick={() => {
                void requestToggleMaximize();
              }}
              title={
                isMaximized
                  ? translations.imageViewer.restoreAriaLabel
                  : translations.imageViewer.maximizeAriaLabel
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
              disabled={isDeleting || isClosing}
              label={translations.history.deleteItemAriaLabel}
              onDelete={() => {
                void requestDelete();
              }}
            />

            <button
              aria-label={translations.imageViewer.closeAriaLabel}
              className={ui.historyDetailFullscreenButton}
              disabled={isClosing || isDeleting}
              onClick={() => {
                void requestClose();
              }}
              title={translations.imageViewer.closeAriaLabel}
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
