## Why

粘贴密码或一次性令牌前暂停采集，事后忘记恢复是真实痛点：用户以为恢复记录了，实际一直暂停，之后的复制全部丢失。一个能自动到期的暂停，让「暂停」成为不需要记住要撤销的动作。

## What Changes

- 托盘菜单保留「暂停记录」一键无限期入口，新增「定时暂停」子菜单：5 分钟、15 分钟、30 分钟。Linux 托盘以同级平铺项提供同样三档。
- `capture-state.json` 新增可选字段 `resumeAt`，跨重启保留；旧文件缺省为无期限。
- 到期后自动恢复，走与手动恢复完全相同的路径：建立新基线，恢复瞬间剪贴板里已有的内容不会被记录。
- 定时器为主路径，轮询检查为兜底。Windows 的事件驱动监听没有周期触发点，不能只靠轮询。
- 主窗口 footer 显示「已暂停 · 将于 HH:MM 自动恢复」。
- 手动「继续记录」清除定时；重新选择时长覆盖截止时间。

## Capabilities

### New Capabilities

- `timed-capture-pause`：有期限的采集暂停、到期恢复、跨重启保留与隐私边界。

### Modified Capabilities

## Impact

- Rust：`src-tauri/src/capture_pause.rs`（状态、到期恢复、定时器）、`src-tauri/src/lib.rs`（托盘菜单结构、事件分发、状态通知）、`src-tauri/src/clipboard.rs` 的轮询入口兜底检查；单测在 `src-tauri/src/capture_pause/tests.rs`。
- 前端：`CaptureStatus` 类型新增 `resumeAt`、`useCaptureStatus`、`App.tsx` footer 文案、三语词典。
- 现有 `capture-pause` 的 ADDED requirement（`add-capture-pause` 尚未归档）保持成立：无限期暂停与手动恢复行为不变，本 change 只新增有期限的暂停。两者在后续显式同步时合并。
- 原生验收增量：三平台托盘子菜单或平铺项、到期恢复、重启保留。规划见 [v1.0.1 开发范围](../../../docs/v1.0.1-roadmap.md)。
