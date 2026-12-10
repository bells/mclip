## Why

长历史应能从剪贴板主窗口或 CLI 检索，主窗口开启和搜索时整库传入 WebView 会增加输入延迟和内存。

## What Changes

- 复用 Rust 匹配语义，支持类型、置顶、Unicode 子串、绝对路径和图片尺寸。
- 按 revision 分页，每次送有界行信息，通过 ID 读取预览详情。
- 以 SQLite trigram 缩小候选，依照确定性匹配检查结果。用 M0 同协议比较候选性能并确定发布容量。
- SQLite 默认库支持保留最多 5,000 条普通历史，默认仍为 200 条。主窗口单页依照现有查询上限展示，置顶独立计数。

## Capabilities

### New Capabilities

- `long-history-search`：桌面和 CLI 本地匹配、分页和敏感查询边界。

### Modified Capabilities

## Impact

涉及历史存储查询、Rust 与 TypeScript IPC、窗口历史状态及 CLI search。旧保留设置在已验证容量内继续有效。
