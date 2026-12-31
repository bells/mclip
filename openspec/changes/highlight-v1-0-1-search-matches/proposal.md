## Why

搜索只告诉用户「这一条命中了」，不告诉命中在哪里。主窗口一行只显示开头几十个字符，分组预览与详情里的命中位置更难找，长文本的搜索结果辨识度低。

## What Changes

- 搜索含关键词时，在主列表行、分组预览行与详情正文中高亮全部命中片段，大小写不敏感。
- 匹配只作用于前端已持有的可见文本；Rust 搜索契约、排序、分页与结果格式不变。
- 被遮罩的敏感条目在高亮下不暴露原文：未揭示时只有固定遮罩串参与高亮。
- 高亮不改变文本/文件行 28px 与图片行 64px 的行高节奏，深浅主题各自满足对比度。
- 搜索词进入 preview 家族 payload，供独立预览窗口高亮。

## Capabilities

### New Capabilities

- `search-match-highlighting`：搜索命中片段的展示范围、匹配规则与敏感内容边界。

### Modified Capabilities

## Impact

- 纯前端：新增 `src/utils/searchHighlight.ts` 与 `src/components/HighlightedText.tsx`；`HistoryList.tsx`、`HistoryListText.tsx`、`HistoryGroupPreviewWindow.tsx`、`HistoryPreviewDetailContent.tsx` 与 `src/styles.css` 的主题 token。
- `HistoryItemPreviewPayload`、`HistoryGroupPreviewPayload` 与 preview-detail 的激活项 payload 新增可空的 `highlight` 字段；`useHistoryPreviewController` 与 `src/utils/previewHistory.ts` 的 reconciliation 需同步。
- 不改 Rust 搜索（`history_query.rs`）、SQLite、CLI 或事件名。
- 与 `refine-v1-0-1-text-and-file-detail` 同批合并时，串行处理 `HistoryDetailPanel` 与 preview payload。规划见 [v1.0.1 开发范围](../../../docs/v1.0.1-roadmap.md)。
