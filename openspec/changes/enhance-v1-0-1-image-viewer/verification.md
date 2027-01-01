# v1.0.1 图片查看器复制与另存为验证

2027-01-01，在 macOS 本地工作区（基于 e603b3b）执行。对应 change：`enhance-v1-0-1-image-viewer`。

## 自动化

- `pnpm run check` 通过：前端 `tsc` 与 Vite 构建、Rust 格式检查、编译检查和 Clippy 通过；Rust 264 项单测（基线 257，新增 7）、29 项 CLI 集成和 9 项安装测试通过，3 项默认忽略的基准未运行。运行时取消 `HTTP_PROXY` / `ALL_PROXY` 并设置 `NO_PROXY=127.0.0.1,localhost`，原因见 `refine-v1-0-1-text-and-file-detail` 的验证记录。
- 新增 `src-tauri/src/image_export.rs` 的 7 项单测：默认文件名零填充（`MClip-20270102-090503.png`）、本地时间分量为合法日历值、只有 `image-viewer` 可调用（`main` / `preview` / `preview-detail` / `preferences` / 空标签均返回 `imageSaveUnavailable`）、并发守卫在释放前拒绝第二个对话框、条目缺失 / 非图片条目 / 文件不存在都在弹对话框前失败、存在的图片文件解析为存储路径、outcome 序列化为 `saved` / `cancelled`。
- `node --test tests/*.test.mjs` 全部 298 项通过（基线 291，新增 7）。
  - 扩展 `tests/clipboardInteractions.test.mjs`（+2）：`copyHistoryItemFromImageViewer` 的顺序为 `closeViewer → selectionStarted → copyImage → hide → paste`，`autoPaste: false` 时不粘贴；关闭后复制失败与 `itemMissing` 在主窗口提示并取消收起态；关闭查看器本身失败时只向查看器上报 `copyFailed`，不进入也不取消收起态。
  - 扩展 `tests/imageFullscreenViewer.test.mjs`（+4）：`ImageViewerPayload.autoPaste` 与三处 `openImageViewer` 透传；`restoreHistoryItem` 的 `reportFailure` 钩子默认发到主窗口、查看器关闭后才进入收起态并按 `viewerClosed` 切换提示窗口；保存进行中复制 / 另存为 / 最大化 / 删除 / 关闭禁用而置顶不受影响；header 顺序与 `size-7` 宽度契约；`save_image_viewer_item` 的窗口校验、原子防重入、`spawn_blocking` + `set_parent` + `blocking_save_file`、`fs::copy`、资源缺失先于对话框；`libc::localtime_r` / `GetLocalTime` 与 Cargo 依赖；`log_*` 调用实参不含 `destination` / `source` / `file_name`；两个 capability 文件不含 `dialog`；`getImageSaveFailureNotice` 的收窄（`imageSaveBusy` → 不提示）；三语文案与「另存为」不承诺原图。
  - 扩展 `tests/shortcutCatalog.test.mjs`（+1）：`auxiliary` 作用域 7 条（新增 `⌘ C`、`⇧ ⌘ C`、`⌘ S`，其它平台 `Ctrl C`、`Shift Ctrl C`、`Ctrl S`）；查看器 `keydown` 对 `c` / `s` 的修饰键判断、`requestCopy(event.shiftKey)` 与保存中 Esc 的延迟关闭；搜索别名新增 `⌘C`、`Ctrl+C`、`⌘S`、`Ctrl+S` 且都对应目录真实键位。
  - 扩展 `tests/preferencesSettingsCenter.test.mjs`：四个新键位别名都只返回 `general.shortcut-reference`，既有结果与焦点目标不变。
- `openspec validate enhance-v1-0-1-image-viewer --strict --no-interactive` 与 `openspec validate --all --strict --no-interactive` 41 项通过；`git diff --check` 通过。
- `XWIN_ARCH=x86_64 cargo xwin check --locked --manifest-path src-tauri/Cargo.toml --target x86_64-pc-windows-msvc --all-targets` 通过。该检查抓到一个真实错误：初稿把 `GetLocalTime` / `SYSTEMTIME` 写在 `windows_sys::Win32::System::Time` 并启用 `Win32_System_Time`，windows-sys 0.60 实际位于 `Win32::System::SystemInformation` 与 `Win32::Foundation`；同时修掉了 Windows 构建下未使用的 `SystemTime` 导入。这只证明条件编译与 API 兼容，不替代真机。
- `Cargo.lock` 只在 `mclip` 的依赖列表新增 `libc` 一行，没有新增 crate。`README.md`、`PRODUCT.md`、`AGENTS.md` 有改动，未触及 `site/`，未运行 `pnpm run site:test` / `site:build`；官网三语 changelog 按任务约定在公开发布前更新。

## 浏览器模拟

临时 Playwright 脚本（仓库外）加载本地 `dist` 的 `image-viewer` 窗口，mock `window.__TAURI_INTERNALS__` 的 `invoke`、`transformCallback` 与事件回投，`get_all_windows` 返回窗口列表，`save_image_viewer_item` / `close_image_viewer` 可按场景延迟、成功或拒绝，不读写真实剪贴板。Chromium 与 WebKit 分别运行 24 个组合（中 / 英 / 日 × 浅色 / 深色 × `navigator.userAgent` 为 mac / win），每个组合 28 项检查，共 672 项全部通过：

- header 在 720×520 下无横向溢出、单行 34px；六个动作顺序为置顶 · 复制 · 另存为 · 恢复 · 删除 · 关闭（打开即最大化，所以显示「恢复」），`size-7` 实测 21px（12px 根字号）；`title` 带平台 keycap（「复制图片 ⌘C」/「Copy image Ctrl+C」），`aria-label` 为纯动作名；`data-app-theme` 跟随主题。另在 480 与 360 宽下 header 仍为单行。
- 另存为进行中：复制、另存为、恢复、删除、关闭禁用，置顶可用；`save_image_viewer_item` 只携带 `{ id }`；此间按 Esc 不触发 `close_image_viewer`，按 `⌘C` 不触发复制；保存返回 `cancelled` 后按钮恢复，并补执行一次被记下的关闭；取消不发出 `history-action-failed`。
- 另存为失败：`imageSourceMissing` 经 `emit_to("image-viewer", "history-action-failed")` 回投后，查看器出现三语对应的 toast，动作恢复可用；`imageSaveBusy` 不发出失败通知；`saved` 不弹 toast 且查看器保持打开。
- 复制管线（键盘）：`⌘C` / `Ctrl+C` 的调用序列为 `close_image_viewer → emit_to(main, history-preview-selection-started) → copy_history_item → get_all_windows → plugin:window|hide(main)`，`autoPaste` 开启时再跟 `paste_current_clipboard`；`⇧⌘C` / `Shift+Ctrl+C` 不粘贴；Shift+点击「复制」不粘贴。
- 关闭失败：`close_image_viewer` 被拒绝时查看器保持打开、出现 `copyFailed` toast，不进入收起态也不复制，动作恢复可用；非保存中按 Esc 调用 `close_image_viewer`。
- 页面无运行时错误。

模拟抓到并修正的只有脚本自身的问题：`plugin:event|listen` 记录的应是 `args.handler` 回调 id；`emit_to` 需回投给本窗口监听器；`emit_to` 的 `target` 是 `{ kind: "AnyLabel", label }` 对象；`getByLabel("main")` 先调 `get_all_windows`。

边界：浏览器模拟不等于原生。Playwright 的 WebKit 不是 WKWebView，`⌘C` / `⌘S` 在 WKWebView 与系统菜单 `performKeyEquivalent:` 之间的实际分发、原生保存对话框的形态与父窗口定位、Tauri 透明窗口与圆角裁剪均未验证；`close_image_viewer` 对主窗口层级的恢复只在源码层面核对。

## 实现与设计差异

见 [design.md Implementation Notes](design.md#implementation-notes2027-01-01)。其中第 4 条修订了规格场景：查看器关闭后它已不可见，发到查看器的失败通知会丢失，因此关闭后的复制失败在主窗口提示（与列表选中一致），只有关闭查看器本身失败才留在查看器提示；规格「写入失败」拆成「写入失败」与「关闭查看器失败」两条，与 `refine-v1-0-1-text-and-file-detail` 的先例一致。

## 原生待验

- macOS（任务 4.2）：最大化与恢复两种帧下另存为的保存、覆盖、取消、资源缺失，记录对话框为 sheet 还是独立窗口；复制后可粘贴为图片、主窗口层级恢复、回填后再采集不新增重复条目；`⌘S`、`⌘C`、`⇧⌘C` 与 Esc 在 WKWebView 中的分发（design 第 5 节预留了只保留 `⌘S` 的退路）。
- Windows（任务 4.3）：同上流程并记录混合 DPI 下的对话框定位；cargo-xwin 已通过但不以其替代真机。
- Linux（任务 4.4）：DEB 与 AppImage、X11 与命名 Wayland 会话分别记录对话框可用性；不可用时验证明确报错；记录文件选择器是否自动补 `.png` 扩展名。
- 保存进行中通过原生菜单 `⌘W` 触发的 `CloseRequested` 走 `close_image_viewer`，未经过前端的延迟关闭守卫，需观察对话框关闭与窗口隐藏的先后。

未执行打包发布。
