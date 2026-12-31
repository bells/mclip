## Why

图片查看器目前只能置顶、最大化与恢复、删除、关闭。看到一张截图想存到磁盘，或想重新复制它，只能关掉查看器回列表再选一次。查看器是唯一专注看图的面，却缺了最常用的两个导出动作。

## What Changes

- 查看器 header 新增「复制」：走与列表选中图片条目相同的管线——关闭查看器并恢复主窗口层级、写系统剪贴板、隐藏主窗口、遵循自动粘贴；Shift 触发时跳过自动粘贴。
- 查看器 header 新增「另存为…」：由 Rust 弹出原生保存对话框，把已存储的 PNG 复制到用户选择的位置；取消无副作用。
- 另存为期间查看器保持打开，操作期间相关按钮禁用；失败与资源缺失通过查看器内既有的操作失败通知反馈。
- 复制与另存为支持 `⌘C` / `Ctrl+C` 与 `⌘S` / `Ctrl+S`，Esc 关闭保持不变；新按键进入快捷键目录。
- 保存的是应用已编码的 PNG，不是原始剪贴板位图；文案如实表达。

## Capabilities

### New Capabilities

- `image-viewer-export`：图片查看器内的复制与另存为，包括目标路径来源、窗口约束与反馈。

### Modified Capabilities

## Impact

- Rust：新增 `save_image_viewer_item` 命令（新模块 `src-tauri/src/image_export.rs`），在 `generate_handler!` 注册；沿用 `tauri-plugin-dialog` 与忽略应用选择器的 `spawn_blocking` 加防重入模式。
- 前端：`FullscreenImageViewer.tsx`、`src/services/ipc/commands.ts`、`src/lib/tauri.ts` facade、`src/services/ipc/events.ts` 的失败码、`src/uiStyles.ts`、`UiIcons.tsx`、三语词典。
- 不新增窗口、事件名或前端 capability：对话框由 Rust 调用，前端不获得 dialog 插件权限，也不获得任意路径的读写能力。
- 原生验收增量：三平台原生保存对话框与最大化查看器、主窗口临时退层的交互。规划见 [v1.0.1 开发范围](../../../docs/v1.0.1-roadmap.md)。
