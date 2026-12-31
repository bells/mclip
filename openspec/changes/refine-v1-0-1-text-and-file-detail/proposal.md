## Why

文本详情只显示来源、时间和复制次数，开发者无法判断一段文本是否超过接口长度限制、有多少行；文件详情只能回填文件，无法取得路径本身；超大文本在详情里一次性渲染，打开即卡顿。三项都落在同一个详情面板（`HistoryDetailPanel`），该面板由单条详情 preview 与分组 hover 详情共用，适合一起处理。

## What Changes

- 文本详情新增字符数、行数与大小三项元信息，按 Unicode code point 与 UTF-8 字节计算，仅对文本条目显示。
- 敏感遮罩条目在未揭示时不显示统计；揭示后显示，揭示状态重置后立即撤下。
- 文件详情新增「复制路径」：单文件复制绝对路径，多文件以换行分隔；走与选中条目相同的粘贴管线，遵循自动粘贴设置。
- 详情正文超过渲染阈值（64 KiB）时只渲染开头片段并提供「显示全部」；复制与统计始终基于完整文本。
- 三语文案、深浅主题与详情高度测量同步。

## Capabilities

### New Capabilities

- `text-detail-statistics`：文本详情的字符数、行数与大小展示，以及敏感遮罩下的披露边界。
- `file-path-copy`：从文件详情复制绝对路径的行为、剪贴板副作用与粘贴管线。
- `large-text-detail`：超大文本详情的渲染保护与完整内容保证。

### Modified Capabilities

## Impact

- 纯前端：`src/components/HistoryDetailPanel.tsx`、`src/components/HistoryPreviewDetailContent.tsx`、`src/services/restoreHistoryItem.ts`、新增 `src/utils/textStats.ts`，以及 `src/i18n/{zhCn,en,ja}.ts`。
- 复用既有 `copy_text_to_clipboard` 命令，不新增 Rust 命令、事件、窗口或 capability 权限。
- 详情 footer 高度由 `useHistoryDetailHeight` 实测，Rust `resize_history_detail_window` 的高度上限不变。
- 自动采集的文本大小上限由 `bound-v1-0-1-text-capture` 单独处理；本 change 只保护已有与残留的大文本展示。规划见 [v1.0.1 开发范围](../../../docs/v1.0.1-roadmap.md)。
