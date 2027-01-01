## 1. 查看器复制

- [x] 1.1 让 `restoreHistoryItem` 的关闭步骤可替换，查看器「复制」调用 `copyHistoryItem(id)` 并以 `closeImageViewer` 作为关闭步骤；在 `tests/imageFullscreenViewer.test.mjs` 覆盖自动粘贴、Shift 跳过与失败时层级恢复。
- [x] 1.2 在 `FullscreenImageViewer` header 新增「复制」按钮与图标，操作期间禁用；补齐三语文案。

## 2. 另存为命令

- [x] 2.1 新增 `src-tauri/src/image_export.rs`：`save_image_viewer_item` 校验调用窗口、原子防重入、在 `spawn_blocking` 中调用 `blocking_save_file`，默认文件名 `MClip-YYYYMMDD-HHMMSS.png`，取消返回 `cancelled`，确认后 `fs::copy` 已存储 PNG；单测覆盖文件名生成、窗口校验与并发拒绝。
- [x] 2.2 在 `generate_handler!` 注册命令，新增 `src/services/ipc/commands.ts` 封装与 `src/lib/tauri.ts` facade；`historyFailures` 新增 `imageSaveFailed`、`imageSourceMissing`，经 `reportHistoryFailure(code, "image-viewer")` 在 `PinToastHost` 显示，三语文案不使用「原图」。
- [x] 2.3 核对日志与诊断只含 outcome 与 reason code，不含目标路径或文件名；核对两个 capability 文件无需变更。

## 3. 查看器集成与键盘

- [x] 3.1 在 header 新增「另存为…」按钮；保存进行中保持查看器打开并禁用复制、另存为、删除、关闭，Esc 不触发关闭，完成后恢复。扩展 `tests/imageFullscreenViewer.test.mjs` 覆盖进行中状态与 Esc。
- [x] 3.2 加入 `⌘C` / `Ctrl+C` 与 `⌘S` / `Ctrl+S`，沿用捕获阶段 `keydown` 监听；以契约测试核对 720×520 恢复帧下 header 不溢出。
- [x] 3.3 把查看器新按键交给 `add-v1-0-1-shortcut-reference` 的目录收尾任务。

## 4. 验证与文档

- [x] 4.1 运行 `pnpm run check`、`node --test tests/*.test.mjs`、`git diff --check` 与 `openspec validate enhance-v1-0-1-image-viewer --strict --no-interactive`，在 `verification.md` 记录结果。
- [ ] 4.2 macOS 原生：最大化与恢复两种帧下另存为（保存、覆盖、取消、资源缺失）；复制后可粘贴为图片、主窗口层级恢复、不新增重复条目；`⌘S`、`⌘C` 与 Esc。
- [ ] 4.3 Windows 原生：同上流程并记录混合 DPI 下的对话框定位；运行 cargo-xwin 交叉检查但不以其替代真机。
- [ ] 4.4 Linux：在 DEB 与 AppImage、X11 与命名 Wayland 会话分别记录对话框可用性；不可用时验证明确报错。
- [x] 4.5 更新 `PRODUCT.md` 图片查看器描述、`AGENTS.md` 代码地图与 `README.md` 中英「主要功能」；官网三语 changelog 在公开发布前更新。
