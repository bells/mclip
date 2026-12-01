## Context

三个平台识别剪贴板变化的方式不同。macOS 有 changeCount，Windows 有更新事件和序列号，Linux 通过有界的 broker 轮询。

## Goals / Non-Goals

暂停和恢复由用户显式触发。采集切换覆盖进程运行期间和重启。原生能力按平台验证。

## Decisions

- 以独立 `capture-state.json` 持久化一项布尔设置。这样偏好页的整份设置提交不会覆盖托盘选项。若读取状态失败，自动采集保持暂停并显示错误。
- Rust 在持锁期间完成状态写入，给每次变更一个 generation。采集读取前取 generation，最终写历史前持同一把锁复核。状态保存成功后才更换 generation 并广播，锁顺序为采集状态、桌面仓储、持久化写事务。
- macOS 和 Windows 显式恢复时采样平台序号。无可用序号时，从当前状态建立签名基线。采样失败时暂不采集，首次可用内容用于建立基线。Linux 仍轮询，恢复阶段的基线读取通过现有 broker。
- Rust 与 TS 共享 camelCase `CaptureStatus { paused, saveFailed }`，主窗口用已有紧凑状态位置显示，托盘更新已有菜单项。
- 状态错误只含有界标识，不包含剪贴板内容。

## Risks / Trade-offs

平台无法读取序号或签名时，恢复后的首个可读内容可能用作基线。需要原生验证 macOS、Windows 和命名 Linux 会话的时间窗口与手动动作。
