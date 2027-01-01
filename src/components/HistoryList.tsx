// 主历史列表：展示设置允许的最新记录或搜索结果，并支持点击复制。

import { useMemo } from "react";

import type { AppTranslations } from "../i18n";
import type { HistoryListItem } from "../types";
import { historyItem, historyItemRow, ui } from "../uiStyles";
import { getHistoryListDisplayText } from "../utils/history";
import { serializeMainKeyboardNavigationTarget } from "../utils/keyboardNavigation";
import { normalizeHighlightQuery } from "../utils/searchHighlight";
import { isSensitiveTextEntry } from "../utils/sensitiveContent";
import { HighlightedText } from "./HighlightedText";
import { PinIcon } from "./UiIcons";
import { HistoryThumbnail } from "./HistoryThumbnail";
import { HistoryListText } from "./HistoryListText";

// Props 类型让组件的输入更清晰：数据在父组件中维护，列表只发出用户操作。
type HistoryListProps = {
  hasHistory: boolean;
  isKeyboardNavigating: boolean;
  items: HistoryListItem[];
  translations: AppTranslations["history"];
  onOpenItemPreview: (
    item: HistoryListItem,
    anchorRow: HTMLButtonElement,
    targetId: string,
    source: "focus" | "pointer",
  ) => void;
  onScheduleClosePreview: () => void;
  onSelectItem: (id: string, copyOnly: boolean) => void;
  // 搜索框原文；去掉筛选前缀后用于高亮命中片段。
  searchQuery: string;
  showItemNumbers: boolean;
  selectedItemId?: string;
};

export function HistoryList({
  hasHistory,
  isKeyboardNavigating,
  items,
  translations,
  onOpenItemPreview,
  onScheduleClosePreview,
  onSelectItem,
  searchQuery,
  showItemNumbers,
  selectedItemId,
}: HistoryListProps) {
  // 每次渲染只规范化一次，行内只做 indexOf 扫描。
  const highlight = useMemo(
    () => normalizeHighlightQuery(searchQuery),
    [searchQuery],
  );

  if (items.length === 0) {
    // 同一个空状态组件根据 hasHistory 区分“没有记录”和“搜索无匹配”。
    return (
      <div className={ui.historyGroup}>
        <div className={ui.empty}>
          {hasHistory ? translations.noMatches : translations.empty}
        </div>
      </div>
    );
  }

  return (
    <div className={ui.historyGroup}>
      {items.map((item, index) => {
        const displayText = getHistoryListDisplayText(item);
        const targetId = serializeMainKeyboardNavigationTarget({
          itemId: item.id,
          kind: "history-item",
        });

        return (
          <div key={item.renderId}>
            {index > 0 && items[index - 1]?.isPinned && !item.isPinned ? (
              <div aria-hidden="true" className={ui.historyPinnedDivider} />
            ) : null}
            <div
              className={historyItemRow(
                item.kind,
                selectedItemId === item.id,
                isKeyboardNavigating,
              )}
              // key 不会作为 prop 传给子组件；它只给 React 的列表 diff 算法使用。
              onMouseLeave={onScheduleClosePreview}
            >
              <button
                className={historyItem(item.kind, showItemNumbers || item.isPinned)}
                aria-label={
                  isSensitiveTextEntry(item)
                    ? translations.copySensitiveItemAriaLabel
                    : undefined
                }
                data-main-keyboard-target={targetId}
                onClick={(event) => onSelectItem(item.id, event.shiftKey)}
                onFocus={(event) => {
                  onOpenItemPreview(
                    item,
                    event.currentTarget,
                    targetId,
                    "focus",
                  );
                }}
                onPointerMove={(event) => {
                  onOpenItemPreview(
                    item,
                    event.currentTarget,
                    targetId,
                    "pointer",
                  );
                }}
                type="button"
              >
                {item.isPinned ? (
                  <span className={ui.itemIndex} aria-label={translations.pinnedStatus} role="img">
                    <PinIcon className="size-3 opacity-75" />
                  </span>
                ) : showItemNumbers ? (
                  <span className={ui.itemIndex}>{item.position}.</span>
                ) : null}
                {item.kind === "image" ? (
                  <span className={ui.itemThumbnailWrap}>
                    <HistoryThumbnail
                      alt={displayText}
                      imagePath={item.imagePath}
                    />
                    <span className={ui.itemText}>
                      <HighlightedText highlight={highlight} text={displayText} />
                    </span>
                  </span>
                ) : item.kind === "text" ? (
                  <HistoryListText
                    className={ui.itemText}
                    displayText={displayText}
                    highlight={highlight}
                    isSensitive={isSensitiveTextEntry(item)}
                    sensitiveLabel={translations.sensitiveBadge}
                    text={item.text}
                  />
                ) : (
                  <span className={ui.itemText}>
                    <HighlightedText highlight={highlight} text={displayText} />
                  </span>
                )}
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
