// 单条历史详情 preview：只负责展示一个历史项的完整内容和元信息。

import { getTranslations } from "../i18n";
import type { HistoryPreviewConnector } from "../hooks/useHistoryPreviewConnector";
import type { HistoryItemPreviewPayload } from "../types";
import { HistoryDetailPanel } from "./HistoryDetailPanel";
import { HistoryDetailDeleteButton } from "./HistoryDetailDeleteButton";
import { HistoryDetailFullscreenButton } from "./HistoryDetailFullscreenButton";
import { HistoryPinButton } from "./HistoryPinButton";
import { HistoryPreviewFrame } from "./HistoryPreviewFrame";

type HistoryTranslations = ReturnType<typeof getTranslations>["history"];

type HistoryItemPreviewWindowProps = {
  connector: HistoryPreviewConnector | null;
  preview: HistoryItemPreviewPayload;
  isPinPending: boolean;
  translations: HistoryTranslations;
  onCopyFilePaths: (filePaths: readonly string[], copyOnly: boolean) => void;
  onDeleteItem: (id: string) => void;
  onViewFullscreen: () => Promise<void>;
  onPointerInside: () => void;
  onTogglePinned: (id: string) => void;
  onRequestClose: () => void;
  onSensitiveItemStale: () => void;
};

export function HistoryItemPreviewWindow({
  connector,
  preview,
  isPinPending,
  translations,
  onCopyFilePaths,
  onDeleteItem,
  onViewFullscreen,
  onPointerInside,
  onTogglePinned,
  onRequestClose,
  onSensitiveItemStale,
}: HistoryItemPreviewWindowProps) {
  return (
    <HistoryPreviewFrame
      connector={connector}
      onMouseEnter={onPointerInside}
      onMouseMove={onPointerInside}
      onMouseLeave={onRequestClose}
    >
      <HistoryDetailPanel
        ariaLabel={translations.itemPreviewAriaLabel}
        appearanceTheme={preview.appearanceTheme}
        headerAction={
          <>
            <HistoryPinButton
              disabled={isPinPending}
              isPinned={preview.item.isPinned}
              label={preview.item.isPinned ? translations.unpinItemAriaLabel : translations.pinItemAriaLabel}
              onToggle={() => onTogglePinned(preview.item.id)}
            />
            {preview.item.kind === "image" ? (
              <HistoryDetailFullscreenButton
                label={translations.viewImageFullscreenAriaLabel}
                onOpen={onViewFullscreen}
              />
            ) : null}
            <HistoryDetailDeleteButton
              label={translations.deleteItemAriaLabel}
              onDelete={() => onDeleteItem(preview.item.id)}
            />
          </>
        }
        highlight={preview.highlight}
        item={preview.item}
        language={preview.language}
        onCopyFilePaths={onCopyFilePaths}
        onSensitiveItemStale={onSensitiveItemStale}
        performanceInteractionId={preview.performanceInteractionId}
        role="dialog"
        textQuickActions={preview.textQuickActions}
        translations={translations}
      />
    </HistoryPreviewFrame>
  );
}
