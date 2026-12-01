## Why

用户需要在复制临时或敏感内容时暂停自动采集，仍然能检索、复制和管理已有历史。

## What Changes

- 在托盘菜单提供暂停记录和继续记录。
- 主窗口显示暂停及保存失败状态。退出再启动保留用户选择。
- 为恢复建立基线，丢弃暂停期间的内容和跨越状态切换的读取结果。

## Capabilities

### New Capabilities

- `capture-pause`：对自动剪贴板采集进行可见、持久的控制。

### Modified Capabilities

## Impact

涉及 Rust 剪贴板、托盘与 IPC，及三语主窗口状态。手动使用历史以及显式 CLI 写入沿用原契约。
