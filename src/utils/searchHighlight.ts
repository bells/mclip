// 搜索命中定位：只作用于前端已持有的可见文本，用小写后的 indexOf 循环找出全部出现位置。
// 不用关键词构造 RegExp，避免正则符号与回溯问题；Rust 搜索契约、排序与分页不受影响。

import { parseHistoryQuery } from "./historyQuery";

// 与 Rust `HistoryQuery` 的上限一致（history_query.rs 按 UTF-8 字节判断）。超过时 Rust 已拒绝
// 查询，前端不必再扫描。
export const MAX_HIGHLIGHT_QUERY_BYTES = 16_384;

// 每个 UTF-16 单元最多编成 3 个 UTF-8 字节，不超过这个长度一定在上限内，无需真正编码。
const MAX_HIGHLIGHT_QUERY_UNITS_FAST_PATH = Math.floor(
  MAX_HIGHLIGHT_QUERY_BYTES / 3,
);

export type SearchMatchRange = readonly [start: number, end: number];

// 返回 null 表示没有可高亮的关键词：搜索框为空，或只剩 type: / is:pinned 等筛选前缀。
export function normalizeHighlightQuery(input: string): string | null {
  const query = parseHistoryQuery(input).text.trim();

  if (
    query === "" ||
    (query.length > MAX_HIGHLIGHT_QUERY_UNITS_FAST_PATH &&
      new TextEncoder().encode(query).byteLength > MAX_HIGHLIGHT_QUERY_BYTES)
  ) {
    return null;
  }

  return query;
}

export function findMatchRanges(
  text: string,
  query: string | null,
): SearchMatchRange[] {
  // 同时挡住运行时的 undefined，例如性能脚本推送的旧 payload 没有 highlight 字段。
  if (!query) {
    return [];
  }

  const loweredText = text.toLowerCase();
  const loweredQuery = query.toLowerCase();
  // 个别字符（如土耳其语 İ）小写后 UTF-16 长度会变化，小写索引无法映射回原文。
  // 与其高亮错位或切出半个代理对，不如不高亮：该行仍会显示，只是没有标记。
  if (loweredText.length !== text.length || loweredQuery.length !== query.length) {
    return [];
  }

  const ranges: SearchMatchRange[] = [];
  let from = 0;
  for (;;) {
    const start = loweredText.indexOf(loweredQuery, from);
    if (start === -1) {
      return ranges;
    }
    const end = start + loweredQuery.length;
    ranges.push([start, end]);
    from = end;
  }
}
