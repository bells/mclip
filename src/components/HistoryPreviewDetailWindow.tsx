// 分组 hover 详情使用独立 preview 窗口，避免被分组列表高度牵连。

import { useEffect, useRef, useState } from "react";

import { reportHistoryFailure } from "../services/ipc/events";
import { usePinHistory } from "../hooks/usePinHistory";
import { useApplyAppTheme } from "../hooks/useApplyAppTheme";
import { useHistoryPreviewConnector } from "../hooks/useHistoryPreviewConnector";
import { getTranslations } from "../i18n";
import {
  deleteHistoryItem,
  hideHistoryPreviewDetailWindow,
  listenToHistoryPreviewDetailUpdated,
  listenToHistoryPreviewInvalidated,
  listenToHistoryPreviewPlacementUpdated,
  notifyHistoryPreviewPointerEntered,
  openImageViewer,
  requestHistoryPreviewClose,
  type PreviewWindowSide,
} from "../lib/tauri";
import { copyHistoryFilePathsFromPreview } from "../services/restoreHistoryItem";
import type { HistoryItemPreviewPayload } from "../types";
import { recordFrontendPerformanceAfterPaint } from "../services/performance";
import { reportAuxiliaryListenerReady } from "../services/auxiliaryWindows";
import { maskSensitiveHistoryEntry } from "../utils/sensitiveContent";
import { shouldAutoPasteAfterHistoryPreviewSelection } from "../utils/selectionBehavior";
import { HistoryDetailPanel } from "./HistoryDetailPanel";
import { HistoryDetailDeleteButton } from "./HistoryDetailDeleteButton";
import { HistoryDetailFullscreenButton } from "./HistoryDetailFullscreenButton";
import { HistoryPinButton } from "./HistoryPinButton";
import { HistoryPreviewFrame } from "./HistoryPreviewFrame";

export function HistoryPreviewDetailWindow() {
  const [preview, setPreview] = useState<HistoryItemPreviewPayload | null>(null);
  const [previewSide, setPreviewSide] = useState<PreviewWindowSide>("right");
  const [isDeleting, setIsDeleting] = useState(false);
  const lastPointerNotifyAtRef = useRef(0);
  const { isPinPending, togglePin } = usePinHistory(preview);
  const connector = useHistoryPreviewConnector("preview-detail", preview?.performanceInteractionId ?? null);
  useApplyAppTheme(preview?.appearanceTheme ?? "system");

  useEffect(() => {
    let unlisten: (() => void) | undefined;

    void listenToHistoryPreviewDetailUpdated((payload) => {
      setPreview(payload);
      setIsDeleting(false);
    }).then((unsubscribe) => {
      unlisten = unsubscribe;
      reportAuxiliaryListenerReady("previewDetailUpdated");
    });

    return () => {
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    void listenToHistoryPreviewInvalidated((invalidation) => {
      if (invalidation.kind !== "upsert" || invalidation.closeCurrentPreview) {
        return;
      }
      setPreview((current) =>
        current && current.item.id === invalidation.entry.id
          ? {
              ...current,
              historyRevision: invalidation.revision,
              item: maskSensitiveHistoryEntry(
                {
                  ...invalidation.entry,
                  position: current.item.position,
                  renderId: current.item.renderId,
                },
                current.maskSensitiveContent,
              ),
            }
          : current,
      );
    }).then((unsubscribe) => {
      unlisten = unsubscribe;
    });
    return () => unlisten?.();
  }, []);

  useEffect(() => {
    if (preview) {
      recordFrontendPerformanceAfterPaint("previewPainted", {
        interactionId: preview.performanceInteractionId,
        windowLabel: "preview-detail",
      });
    }
  }, [preview]);

  useEffect(() => {
    let unlisten: (() => void) | undefined;

    void listenToHistoryPreviewPlacementUpdated((placement) => {
      setPreviewSide(placement.side);
    }).then((unsubscribe) => {
      unlisten = unsubscribe;
      reportAuxiliaryListenerReady("placementUpdated");
    });

    return () => {
      unlisten?.();
    };
  }, []);

  const notifyPointerInside = () => {
    const now = Date.now();

    if (now - lastPointerNotifyAtRef.current < 80) {
      return;
    }

    lastPointerNotifyAtRef.current = now;
    void notifyHistoryPreviewPointerEntered();
  };

  if (!preview) {
    return null;
  }

  const translations = getTranslations(preview.language).history;
  const imageItem = preview.item.kind === "image" ? preview.item : null;
  const deletePreviewItem = async () => {
    if (isDeleting) {
      return;
    }

    setIsDeleting(true);

    try {
      await deleteHistoryItem(preview.item.id);
    } catch {
      setIsDeleting(false);
      reportHistoryFailure("deleteFailed");
      return;
    }
    setPreview(null);
    await hideHistoryPreviewDetailWindow().catch(() => console.error("previewDetailHideFailed"));
  };
  // 「复制路径」与分组列表选中条目走同一条收起与粘贴管线，只是写入的是路径文本。
  const copyPreviewFilePaths = (filePaths: readonly string[], copyOnly: boolean) =>
    copyHistoryFilePathsFromPreview({
      autoPaste: shouldAutoPasteAfterHistoryPreviewSelection(preview, copyOnly),
      filePaths,
    });

  return (
    <HistoryPreviewFrame
      className="items-start"
      connector={connector}
      data-preview-side={previewSide}
      onMouseEnter={notifyPointerInside}
      onMouseMove={notifyPointerInside}
      onMouseLeave={() => {
        void requestHistoryPreviewClose();
      }}
    >
      <HistoryDetailPanel
        ariaLabel={translations.itemPreviewAriaLabel}
        appearanceTheme={preview.appearanceTheme}
        headerAction={
          <>
            <HistoryPinButton
              disabled={isDeleting || isPinPending}
              isPinned={preview.item.isPinned}
              label={preview.item.isPinned ? translations.unpinItemAriaLabel : translations.pinItemAriaLabel}
              onToggle={() => {
                void togglePin(preview.item.id);
              }}
            />
            {imageItem ? (
              <HistoryDetailFullscreenButton
                disabled={isDeleting}
                label={translations.viewImageFullscreenAriaLabel}
                onOpen={() =>
                  openImageViewer({
                    appearanceTheme: preview.appearanceTheme,
                    autoPaste: preview.autoPaste,
                    item: imageItem,
                    language: preview.language,
                  })
                }
              />
            ) : null}
            <HistoryDetailDeleteButton
              disabled={isDeleting}
              label={translations.deleteItemAriaLabel}
              onDelete={() => {
                void deletePreviewItem();
              }}
            />
          </>
        }
        highlight={preview.highlight}
        item={preview.item}
        language={preview.language}
        onCopyFilePaths={copyPreviewFilePaths}
        onSensitiveItemStale={() => {
          setPreview(null);
          void hideHistoryPreviewDetailWindow();
        }}
        performanceInteractionId={preview.performanceInteractionId}
        textQuickActions={preview.textQuickActions}
        role="region"
        translations={translations}
      />
    </HistoryPreviewFrame>
  );
}
