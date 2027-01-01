// preview 中复用的历史内容展示：详情页和分组 hover 详情都会用到。

import { getTranslations } from "../i18n";
import type { HistoryListItem } from "../types";
import { ui } from "../uiStyles";
import { getTextHistoryAffordance } from "../utils/historyAffordance";
import { formatByteSize } from "../utils/textStats";
import { HighlightedText } from "./HighlightedText";
import { ImageThumb } from "./ImageThumb";

type HistoryTranslations = ReturnType<typeof getTranslations>["history"];

type HistoryPreviewDetailContentProps = {
  item: HistoryListItem;
  // 已规范化的搜索关键词；图片查看器等没有搜索上下文的宿主不传，正文保持单个文本节点。
  highlight?: string | null;
  onCopyFilePaths?: (filePaths: readonly string[], copyOnly: boolean) => void;
  performanceInteractionId?: string | null;
  presentation?: "compact" | "viewer";
  translations: HistoryTranslations;
};

export function HistoryPreviewDetailContent({
  item,
  highlight = null,
  onCopyFilePaths,
  performanceInteractionId = null,
  presentation = "compact",
  translations,
}: HistoryPreviewDetailContentProps) {
  // HistoryListItem 是联合类型，判断 kind 后 TypeScript 会自动收窄字段类型。
  if (item.kind === "image") {
    const isViewer = presentation === "viewer";

    return (
      <div
        className={[
          ui.historyDetailImageWrap,
          isViewer ? ui.historyDetailImageViewerWrap : "",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        <ImageThumb
          alt={item.displayText}
          className={
            isViewer ? ui.historyDetailImageViewer : ui.historyDetailImage
          }
          errorFallback={(
            <div
              className={
                isViewer
                  ? ui.historyDetailImageViewerError
                  : ui.historyDetailImageError
              }
              role="status"
            >
              {translations.imageLoadError}
            </div>
          )}
          imagePath={item.imagePath}
          performanceInteractionId={performanceInteractionId}
          loadingFallback={(
            <div
              aria-live="polite"
              className={
                isViewer
                  ? ui.historyDetailImageViewerLoading
                  : ui.historyDetailImageLoading
              }
              role="status"
            >
              {translations.imageLoading}
            </div>
          )}
        />
        <div className={ui.historyDetailImageCaption}>
          {translations.imageSizeLabel(item.width, item.height)} · {formatByteSize(item.byteSize)}
        </div>
      </div>
    );
  }

  if (item.kind === "files") {
    return (
      <div className={ui.historyDetailFiles}>
        {item.filePaths.map((filePath) => (
          <div className={ui.historyDetailFile} key={filePath}>
            <HighlightedText highlight={highlight} text={filePath} />
          </div>
        ))}
        {onCopyFilePaths ? (
          <button
            className={ui.historyDetailCopyPathsButton}
            onClick={(event) => {
              event.stopPropagation();
              onCopyFilePaths(item.filePaths, event.shiftKey);
            }}
            type="button"
          >
            {translations.copyFilePathsLabel(item.filePaths.length)}
          </button>
        ) : null}
      </div>
    );
  }

  const textAffordance = getTextHistoryAffordance(item.text);

  if (textAffordance?.kind === "emoji") {
    return (
      <div className={ui.historyDetailContent}>
        <span className={ui.historyAffordance}>
          <span className={ui.historyEmojiBadge}>{textAffordance.emoji}</span>
        </span>
      </div>
    );
  }

  return (
    <div className={ui.historyDetailContent}>
      {textAffordance?.kind === "color" ? (
        <div className={ui.historyDetailAffordance}>
          <span className={ui.historyAffordance} aria-hidden="true">
            <span
              className={ui.historyColorSwatch}
              style={{ background: textAffordance.color }}
            />
          </span>
          <span>{textAffordance.color}</span>
        </div>
      ) : null}
      <span>
        <HighlightedText highlight={highlight} text={item.text} />
      </span>
    </div>
  );
}
