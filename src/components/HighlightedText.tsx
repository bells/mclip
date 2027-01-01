// 搜索命中高亮：把文本按命中范围拆成普通文本节点与 <mark>。只做字符串切片，
// 不生成「命中上下文」字符串，也不写日志、性能记录或事件。

import { memo, useMemo, type ReactNode } from "react";

import { ui } from "../uiStyles";
import { findMatchRanges } from "../utils/searchHighlight";

type HighlightedTextProps = {
  // 已规范化（去掉筛选前缀并 trim）的关键词；null 表示没有搜索词。
  highlight?: string | null;
  text: string;
};

export const HighlightedText = memo(function HighlightedText({
  highlight = null,
  text,
}: HighlightedTextProps) {
  const ranges = useMemo(() => findMatchRanges(text, highlight), [text, highlight]);

  // 没有搜索词或没有命中时保持单个文本节点，与接入高亮前的渲染完全一致。
  if (ranges.length === 0) {
    return text;
  }

  const parts: ReactNode[] = [];
  let cursor = 0;
  for (const [start, end] of ranges) {
    if (start > cursor) {
      parts.push(text.slice(cursor, start));
    }
    parts.push(
      <mark className={ui.searchMatchHighlight} key={start}>
        {text.slice(start, end)}
      </mark>,
    );
    cursor = end;
  }
  if (cursor < text.length) {
    parts.push(text.slice(cursor));
  }

  return <>{parts}</>;
});
