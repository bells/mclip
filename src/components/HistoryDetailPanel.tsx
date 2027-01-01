// 通用历史详情面板：单条详情 preview 和分组 hover 详情共用同一套三段式结构。

import { useEffect, useMemo, useState, type ReactNode } from "react";

import { getTranslations } from "../i18n";
import { useHistoryDetailHeight } from "../hooks/useHistoryDetailHeight";
import type {
  AppLanguage,
  AppearanceTheme,
  HistoryListItem,
  SensitiveHistoryRevealErrorCode,
  TextQuickActionSettings,
} from "../types";
import { ui } from "../uiStyles";
import { getDisplayLocale } from "../utils/language";
import { revealSensitiveHistoryText } from "../services/ipc/commands";
import { listenToSensitiveRevealReset } from "../services/ipc/events";
import {
  getDisplayTextForStats,
  isSensitiveTextMasked,
  normalizeSensitiveHistoryRevealError,
} from "../utils/sensitiveContent";
import { formatByteSize, getTextStats, LARGE_TEXT_DETAIL_RENDER_BYTES, takeTextPrefixWithinBytes } from "../utils/textStats";
import { HistoryPreviewDetailContent } from "./HistoryPreviewDetailContent";
import { TextQuickActions } from "./TextQuickActions";

type HistoryTranslations = ReturnType<typeof getTranslations>["history"];

type HistoryDetailPanelProps = {
  ariaLabel: string;
  appearanceTheme: AppearanceTheme;
  item: HistoryListItem;
  language: AppLanguage;
  translations: HistoryTranslations;
  className?: string;
  draggableHeader?: boolean;
  headerAction?: ReactNode;
  // 已规范化的搜索关键词，用于高亮正文；不传或为 null 时不高亮。
  highlight?: string | null;
  onCopyFilePaths?: (filePaths: readonly string[], copyOnly: boolean) => void;
  onSensitiveItemStale?: () => void;
  performanceInteractionId?: string | null;
  presentation?: "compact" | "viewer";
  role?: "dialog" | "region";
  textQuickActions?: TextQuickActionSettings;
};

function formatHistoryTimestamp(timestamp: number, language: AppLanguage) {
  return new Intl.DateTimeFormat(getDisplayLocale(language), {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date(timestamp));
}

function formatHistoryCount(value: number, language: AppLanguage) {
  return value.toLocaleString(getDisplayLocale(language));
}

export function HistoryDetailPanel({
  ariaLabel,
  appearanceTheme,
  item,
  language,
  translations,
  className = "",
  draggableHeader = false,
  headerAction,
  highlight = null,
  onCopyFilePaths,
  onSensitiveItemStale,
  performanceInteractionId = null,
  presentation = "compact",
  role = "dialog",
  textQuickActions = { base64: true, json: true, urlComponent: true },
}: HistoryDetailPanelProps) {
  const panelRef = useHistoryDetailHeight(presentation === "compact");
  const [revealedText, setRevealedText] = useState<{
    item: HistoryListItem;
    text: string;
  } | null>(null);
  // 记录用户展开过的完整文本引用：换条目或重新揭示得到新字符串时自动回到片段渲染。
  const [expandedLargeText, setExpandedLargeText] = useState<string | null>(
    null,
  );
  const [revealError, setRevealError] =
    useState<SensitiveHistoryRevealErrorCode | null>(null);
  const isMaskedSensitiveText = isSensitiveTextMasked(item);
  const isRevealed = revealedText?.item === item;
  const displayItem =
    isRevealed && item.kind === "text"
      ? {
          ...item,
          displayText: revealedText.text,
          text: revealedText.text,
        }
      : item;
  // 统计以展示文本为输入：被遮罩且未揭示时没有可统计的文本，统计节点随之不渲染。
  // 按文本引用缓存，只在详情计算；截断渲染不影响这里的完整文本。
  const statsText = getDisplayTextForStats(displayItem);
  const textStats = useMemo(
    () => (statsText === null ? null : getTextStats(statsText)),
    [statsText],
  );
  const textStatRows = textStats
    ? [
        [translations.characterCountLabel, formatHistoryCount(textStats.codePoints, language)],
        [translations.lineCountLabel, formatHistoryCount(textStats.lines, language)],
        [translations.textSizeLabel, formatByteSize(textStats.bytes)],
      ]
    : [];
  // 超大文本首屏只渲染开头片段，点「显示全部」后才整段渲染。
  // 统计与复制仍基于完整文本，这里的截断只影响内容区渲染。
  const displayText = displayItem.kind === "text" ? displayItem.text : null;
  const largeTextPrefix = useMemo(
    () =>
      displayText === null
        ? null
        : takeTextPrefixWithinBytes(displayText, LARGE_TEXT_DETAIL_RENDER_BYTES),
    [displayText],
  );
  const isLargeTextTruncated =
    displayText !== null &&
    largeTextPrefix !== null &&
    largeTextPrefix.length < displayText.length;
  const isLargeTextExpanded = displayText !== null && expandedLargeText === displayText;
  const contentItem =
    isLargeTextTruncated && !isLargeTextExpanded && displayItem.kind === "text"
      ? { ...displayItem, text: largeTextPrefix }
      : displayItem;

  useEffect(() => {
    setRevealedText(null);
    setRevealError(null);
  }, [item]);

  useEffect(() => {
    let isActive = true;
    let unlisten: (() => void) | undefined;
    void listenToSensitiveRevealReset(() => {
      setRevealedText(null);
      setRevealError(null);
    }).then((unsubscribe) => {
      if (isActive) {
        unlisten = unsubscribe;
      } else {
        unsubscribe();
      }
    });
    return () => {
      isActive = false;
      unlisten?.();
    };
  }, []);

  const toggleSensitiveReveal = async () => {
    if (isRevealed) {
      setRevealedText(null);
      return;
    }

    setRevealError(null);
    try {
      const text = await revealSensitiveHistoryText(item.id);
      setRevealedText({ item, text });
    } catch (error: unknown) {
      const revealCommandError = normalizeSensitiveHistoryRevealError(error);
      setRevealError(revealCommandError.code);
      if (
        revealCommandError.code === "itemNotFound" ||
        revealCommandError.code === "classificationStale"
      ) {
        onSensitiveItemStale?.();
      }
    }
  };
  const revealErrorMessage =
    revealError === "itemNotFound"
      ? translations.revealSensitiveItemNotFound
      : revealError === "classificationStale"
        ? translations.revealSensitiveClassificationStale
        : translations.revealSensitiveHistoryUnavailable;
  const panelClassName = [ui.historyPreview, ui.historyDetailPreview, className]
    .filter(Boolean)
    .join(" ");

  return (
    <div aria-label={ariaLabel} className={panelClassName} ref={panelRef} role={role}>
      <div
        data-detail-header
        className={ui.historyPreviewHeader}
        data-dialog-drag-region={draggableHeader ? true : undefined}
      >
        <span className={ui.historyPreviewKicker}>
          {translations.itemPreviewKicker}
        </span>
        <span className={ui.historyPreviewHeaderActions}>
          {isMaskedSensitiveText ? (
            <button
              aria-label={
                isRevealed
                  ? translations.hideSensitiveAriaLabel
                  : translations.revealSensitiveAriaLabel
              }
              className={ui.historySensitiveAction}
              onClick={() => void toggleSensitiveReveal()}
              type="button"
            >
              {isRevealed
                ? translations.hideSensitiveAction
                : translations.revealSensitiveAction}
            </button>
          ) : null}
          {headerAction}
          <span className={ui.historyPreviewRange}>
            {translations.kindLabels[item.kind]} #{item.position}
          </span>
        </span>
      </div>

      <div className={ui.historyDetailBody}>
        <div className={ui.historyDetailContentRegion} data-detail-content-region>
          <div data-detail-natural-content className={presentation === "viewer" ? "h-full" : "flow-root"}>
            <HistoryPreviewDetailContent
              highlight={highlight}
              item={contentItem}
              onCopyFilePaths={onCopyFilePaths}
              performanceInteractionId={performanceInteractionId}
              presentation={presentation}
              translations={translations}
            />
            {displayItem.kind === "text" ? (
              <TextQuickActions
                appearanceTheme={appearanceTheme}
                isContentAvailable={!isSensitiveTextMasked(displayItem)}
                item={displayItem}
                language={language}
                settings={textQuickActions}
              />
            ) : null}
          </div>
        </div>

        <div className="shrink-0" data-detail-footer>
          {isLargeTextTruncated && !isLargeTextExpanded ? (
            <div className={ui.historyDetailFooterActions}>
              <button
                className={ui.historyDetailShowAllButton}
                onClick={() => setExpandedLargeText(displayText)}
                type="button"
              >
                {translations.showFullTextAction}
              </button>
            </div>
          ) : null}
          {revealError ? (
            <div className={ui.historySensitiveError} role="status">
              {revealErrorMessage}
            </div>
          ) : null}

          <dl className={ui.historyDetailMeta}>
            <div className={ui.historyDetailMetaItem}>
              <dt className={ui.historyDetailMetaLabel}>{translations.sourceAppLabel}</dt>
              <dd className={ui.historyDetailMetaValue}>
                {item.sourceApp ?? translations.sourceAppFallback}
              </dd>
            </div>
            <div className={ui.historyDetailMetaItem}>
              <dt className={ui.historyDetailMetaLabel}>{translations.firstCopiedTimeLabel}</dt>
              <dd className={ui.historyDetailMetaValue}>
                {formatHistoryTimestamp(item.firstCopiedAt, language)}
              </dd>
            </div>
            <div className={ui.historyDetailMetaItem}>
              <dt className={ui.historyDetailMetaLabel}>{translations.lastCopiedTimeLabel}</dt>
              <dd className={ui.historyDetailMetaValue}>
                {formatHistoryTimestamp(item.lastCopiedAt, language)}
              </dd>
            </div>
            <div className={ui.historyDetailMetaItem}>
              <dt className={ui.historyDetailMetaLabel}>{translations.copyCountLabel}</dt>
              <dd className={ui.historyDetailMetaValue}>{item.copyCount}</dd>
            </div>
            {textStatRows.map(([label, value]) => (
              <div className={ui.historyDetailMetaItem} key={label}>
                <dt className={ui.historyDetailMetaLabel}>{label}</dt>
                <dd className={ui.historyDetailMetaValue}>{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </div>
  );
}
