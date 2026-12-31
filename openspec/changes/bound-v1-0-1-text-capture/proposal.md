## Why

采集链路对文本没有大小上限：`read_clipboard_text_with` 直接读取全部文本，`clipboard.rs`、`history.rs`、`sqlite_history.rs` 与 `desktop_state.rs` 中只有图片的大小限制。一次误复制整个大文件内容或巨型日志，会让超大文本进入内存、SQLite 行和 trigram 索引，详情也会全量渲染。作为对照，JSON / Base64 / URL 变换的输入上限与 CLI 的 stdin 输入上限都已是 1 MiB。

## What Changes

- 自动采集新增单条文本上限 `MAX_TEXT_CAPTURE_BYTES` = 1 MiB（UTF-8 字节），与变换输入上限、CLI stdin 上限共用同一数值。
- 超限文本不记录：不产生历史条目，不改变去重状态，不截断。日志只记录 reason code 与字节数。
- 超限后推进采集游标，避免 Linux 轮询每 500ms 重复读取同一超大文本。
- 上限只约束自动采集入口。CLI `add` 已有同值上限；quick-action 替换（输出上限 4 MiB）与旧数据导入不受此上限约束，作为显式边界记录。
- 已有的大文本条目保持可读、可复制、可删除；其详情渲染保护由 `refine-v1-0-1-text-and-file-detail` 承担。
- 不提供设置项，上限写入 README 的「当前限制」与 `llms.txt`。

## Capabilities

### New Capabilities

- `text-capture-bounds`：自动采集的单条文本上限、超限处理与日志边界。

### Modified Capabilities

## Impact

- Rust：`src-tauri/src/clipboard.rs`（读取后校验、游标推进）与常量定义；单测在 `clipboard.rs` 的测试模块，`CaptureCursor` 新增跳过当前签名的方法。
- 不改前端、设置、SQLite 结构、CLI 输出或事件名。
- 行为变化对用户可见：超过 1 MiB 的文本不再出现在历史中。阈值与策略由 Watson 于 2026-12-31 确认。
- 文档：`README.md` 中英「当前限制」、`site/public/llms.txt`、`PRODUCT.md`。规划见 [v1.0.1 开发范围](../../../docs/v1.0.1-roadmap.md)。
