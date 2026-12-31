## Context

`check_clipboard` 是三个平台共同的采集入口：取票据、判断新状态、调用平台读取函数得到 `CapturedClipboardSnapshot`，再经 `CaptureCursor::commit_capture` 在采集锁内核对 generation 后写入历史。文本读取 `read_clipboard_text_with` 直接调用 `arboard` 的 `get_text()`，之后没有任何长度校验。

`commit_capture` 只在写入成功后更新 `last_signature`。Linux 的 `platform_capture_token` 没有系统序号，依赖内容签名判断新状态；macOS 依赖 `NSPasteboard.changeCount`，Windows 依赖更新事件。

现有的大小边界：`MAX_TEXT_TRANSFORM_INPUT_BYTES`（1 MiB）与 `MAX_TEXT_TRANSFORM_OUTPUT_BYTES`（4 MiB）约束变换；CLI 的 stdin 经 `read_limited(MAX_TEXT_TRANSFORM_INPUT_BYTES)` 读取；敏感检测只扫描前 64 KiB。

## Goals / Non-Goals

**Goals:**

- 阻止超大文本进入历史与索引。
- 不截断，保持「原始文本是复制真相」。
- 不在日志中留下任何内容痕迹。

**Non-Goals:**

- 约束所有写入入口。quick-action 替换的输出上限是 4 MiB，若对所有入口强制 1 MiB 会让大文本的替换功能失效；旧 JSON 导入是已有数据。
- 降低 `get_text()` 时的内存峰值（需要平台层限制读取）。
- 提供设置项。
- 对已有大文本做迁移或清理。

## Decisions

### 1. 上限与既有边界对齐

新增 `MAX_TEXT_CAPTURE_BYTES = MAX_TEXT_TRANSFORM_INPUT_BYTES`（1 MiB，按 UTF-8 `str::len()` 计）。超过该上限的文本本来也无法在 quick-action 中处理，保存它只剩「复制回去」的价值，却要承担索引与渲染成本。常量与变换上限共用同一数值，两者同步变化。

阈值与策略（1 MiB、超限不记录）由 Watson 于 2026-12-31 确认。

### 2. 超限不记录，不截断

在 `check_clipboard` 读取返回后、`commit_capture` 之前校验：条目为文本且字节数超过上限时跳过写入。不截断——截断会让复制出去的内容与用户复制的原文不一致，违背「原始文本是持久化与复制真相」。超限是静默行为，文档必须说明。

### 3. 超限后推进采集游标

`commit_capture` 只在写入成功后更新 `last_signature`。若超限只是提前返回，Linux 没有系统序号，下一次 500ms 轮询会重新读取同一个超大文本并再次判定超限，持续消耗 CPU 与内存。因此 `CaptureCursor` 新增 `skip_current(signature)`，把当前签名记为已见而不写入。macOS 由 changeCount 挡住重复读取，Windows 由事件驱动，两者不受影响，但共用同一路径以保持一致。

### 4. 只约束自动采集入口

- CLI `add`：stdin 已有同值上限；实现时核对字面量输入形式也一致。
- quick-action 替换历史：输出上限 4 MiB，不强制 1 MiB，否则大文本的替换功能失效。替换产生的超过 1 MiB 的条目由 `large-text-detail` 的分段渲染保护。
- 旧 JSON 导入与迁移：已有数据原样保留，不因新上限丢弃用户历史。

备选：所有写入口统一 1 MiB。否决，理由同上。

### 5. 日志

记录 reason code `textCaptureTooLarge` 与字节数（有界数值），不含任何文本内容、来源应用或路径。遵循「新增日志只能包含稳定 reason code 与有界元数据」的约束。

## Risks / Trade-offs

- [超限不记录是静默的] → 在 README「当前限制」与 `llms.txt` 明确说明上限；不弹通知，因为采集在后台且无目标窗口。
- [`get_text()` 仍产生内存峰值] → 校验在读取之后，峰值不变；平台层限制读取留作后续。
- [1 MiB 对部分开发者偏小] → 阈值是常量，可按反馈调整；CLI 与变换上限同步变化。
- [用户误以为大文本已记录] → 文档说明；详情渲染保护覆盖已有数据。
