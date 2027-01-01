import { memo } from "react";

import { ui } from "../uiStyles";
import { getTextHistoryAffordance } from "../utils/historyAffordance";
import { HighlightedText } from "./HighlightedText";

type HistoryListTextProps = {
  className: string;
  displayText: string;
  // 已规范化的搜索关键词；null 时不拆分，保持单个文本节点。
  highlight: string | null;
  sensitiveLabel: string;
  isSensitive: boolean;
  text: string;
};

export const HistoryListText = memo(function HistoryListText({
  className,
  displayText,
  highlight,
  sensitiveLabel,
  isSensitive,
  text,
}: HistoryListTextProps) {
  if (isSensitive) {
    return (
      <span className={`${className} ${ui.historySensitiveText}`}>
        <span aria-label={sensitiveLabel} className={ui.historySensitiveBadge}>
          {sensitiveLabel}
        </span>
        <span className={ui.historyDisplayText}>
          <HighlightedText highlight={highlight} text={displayText} />
        </span>
      </span>
    );
  }

  const textAffordance = getTextHistoryAffordance(text);

  if (textAffordance?.kind === "emoji") {
    return (
      <span className={`${className} ${ui.historyTextWithAffordance}`}>
        <span className={ui.historyAffordance}>
          <span className={ui.historyEmojiBadge}>{textAffordance.emoji}</span>
        </span>
      </span>
    );
  }

  return (
    <span
      className={`${className} ${
        textAffordance ? ui.historyTextWithAffordance : ""
      }`}
    >
      {textAffordance?.kind === "color" ? (
        <span className={ui.historyAffordance} aria-hidden="true">
          <span
            className={ui.historyColorSwatch}
            style={{ background: textAffordance.color }}
          />
        </span>
      ) : null}
      <span className={ui.historyDisplayText}>
        <HighlightedText highlight={highlight} text={displayText} />
      </span>
    </span>
  );
});
