## Context

`FullscreenImageViewer` 的 header 当前依次是置顶、最大化/恢复、删除、关闭，仅处理 Esc。查看器打开时主窗口保持可见但临时退出置顶，`close_image_viewer` 负责恢复层级并原位显示主窗口。

图片以限边长后重新编码的 PNG 存放在 `history-assets/images/`，条目记录 `imagePath`。列表选中图片条目时，`copy_history_item` 读取该 PNG、解码为 RGBA 并写入系统剪贴板；前端通过 `restoreHistoryItem` 完成关闭预览、写剪贴板、隐藏主窗口与可选粘贴，失败按阶段上报。

`tauri-plugin-dialog` 已是依赖。忽略应用选择器（`ignored_apps.rs`）确立了原生对话框的使用模式：命令校验调用窗口标签，用原子标志防重入，在 `spawn_blocking` 中调用 `blocking_pick_files`，并以 `set_parent` 绑定父窗口。

## Goals / Non-Goals

**Goals:**

- 不退出查看器即可重新复制或保存当前图片。
- 复制行为与列表选中图片条目完全一致。
- 目标路径只来自原生对话框，前端不获得文件系统写能力。

**Non-Goals:**

- 导出原始剪贴板位图或其它格式（JPEG、WebP）。
- 拖拽导出到其它应用。
- 批量导出、格式转换、画质选项。
- 查看器的缩放、平移与上一张/下一张切换。

## Decisions

### 1. 复制复用选中管线

查看器内的「复制」调用与列表相同的 `copyHistoryItem(id)`，并以 `closeImageViewer`（已含恢复主窗口层级）作为关闭步骤，其余阶段（隐藏主窗口、自动粘贴、失败上报、dismission 取消）与 `restoreHistoryItem` 一致。实现上让 `restoreHistoryItem` 的关闭步骤可替换，避免在查看器侧复制一套阶段逻辑。

Shift 触发时跳过自动粘贴，与主列表和分组列表的临时仅复制语义一致。

### 2. 另存为由 Rust 命令完成，沿用选择器模式

新增 `save_image_viewer_item(app_handle, window, id) -> Result<ImageSaveOutcome, &'static str>`：

- 校验 `window.label() == "image-viewer"`，否则返回 `imageSaveUnavailable`。
- 以原子标志防止重复打开对话框，标志守卫在闭包结束时释放。
- 在 `spawn_blocking` 中调用 `window.dialog().file().set_parent(&window).set_file_name(default).add_filter("PNG", &["png"]).blocking_save_file()`。
- 默认文件名 `MClip-YYYYMMDD-HHMMSS.png`，按本地时间生成。
- 用户取消返回 `cancelled`，不视为错误。
- 确认后用 `fs::copy` 复制已存储的 PNG 字节，不做重新编码。目标已存在时由原生对话框负责覆盖确认。
- 条目的图片文件缺失时返回 `imageSourceMissing`，不打开对话框。

前端只收到 `saved`、`cancelled` 或稳定 reason code，不接触目标路径。日志只记录 outcome 与 reason code，不记录目标路径或文件名。

备选：前端调用 dialog 插件再 invoke 写文件。否决——会把通用文件写能力暴露给 WebView，与「专用 command 限特定窗口调用、不向前端开放通用文件权限」的现有边界不一致。

### 3. 对话框期间保持查看器打开

另存为过程中不关闭查看器，避免对话框与窗口层级切换竞争；保存进行中复制、另存为、删除、关闭按钮禁用，Esc 不触发关闭。完成后恢复按钮并保留查看器。

### 4. 反馈与文案

`historyFailures` 新增 `imageSaveFailed` 与 `imageSourceMissing`，通过既有的 `reportHistoryFailure(code, "image-viewer")` 与 `PinToastHost` 在查看器内显示，不抢焦点。三语文案明确「另存为 PNG」，不使用「原图」「原始图片」。

### 5. 键盘

采纳平台惯例：复制为 `⌘C` / `Ctrl+C`，另存为 `⌘S` / `Ctrl+S`，Esc 关闭保持不变。按键处理沿用查看器现有的捕获阶段 `keydown` 监听，并进入 `add-v1-0-1-shortcut-reference` 的目录。若原生验证发现拦截 `⌘C` 与 WebView 或系统行为冲突，可只保留 `⌘S`。

## Risks / Trade-offs

- [原生保存对话框与最大化查看器、主窗口临时退层的交互] → macOS、Windows 必测；记录对话框形态（sheet 或独立窗口）与父窗口定位。
- [Linux portal 在 DEB / AppImage 下不可用] → 命令必须返回明确错误而非静默失败；按会话记录可用性，不承诺通过。
- [复制后出现重复条目] → `contentHash` 对 PNG 字节取哈希；原生验证回填后再采集是否命中同一哈希，若不稳定记录为既有问题而非本功能引入。
- [覆盖确认行为因平台而异] → 依赖原生对话框，不自行实现覆盖提示。
- [`⌘C` 与 WebView 默认行为冲突] → 可裁剪为仅 `⌘S`，保持 Esc 不变。
- [header 按钮增多在 720×520 恢复帧下溢出] → 以契约测试核对最小宽度下的排布。

## Implementation Notes（2027-01-01）

实现时相对上文做了以下调整；第 4 条修订了规格场景，其余不改变规格要求：

1. `ImageViewerPayload` 新增 `autoPaste: boolean`。查看器是独立窗口，拿不到主窗口的 settings；自动粘贴设置随三处 `openImageViewer` 调用从 preview payload 透传，与 preview 家族携带 `autoPaste` 的做法一致，不让查看器再读一次设置。
2. F2 已让 `restoreHistoryItem` 的收起步骤可替换，本 change 不再改其签名，只新增可选 `reportFailure(code)`（默认发到主窗口）。`copyHistoryItemFromImageViewer({ autoPaste, id, closeViewer })` 要求调用方注入 `closeViewer`，由组件在关闭成功后清空 payload、失败时恢复可交互状态并抛出；`copyHistoryItem(id)`、隐藏主窗口、自动粘贴与 dismissal 取消与 preview 家族一致。
3. 收起态的进入时机与 preview 家族相反：`close_image_viewer` 会以 `main-window-shown` 让主窗口重置选择收起态，所以 `selection-started` 必须在关闭查看器**之后**才发出；照搬 preview 的「先通知再隐藏」会让隐藏主窗口的瞬间 hover 重新拉起预览。只有关闭成功后才进入并取消收起态。
4. **规格修订（复制失败反馈的位置）**：查看器关闭后它已不可见，`PinToastHost` 对隐藏窗口只缓存不显示，发到查看器的失败通知会丢失。沿用 `refine-v1-0-1-text-and-file-detail` 对「写入失败」的先例，保留先关闭再写入的管线：关闭后的复制失败（含资源缺失）在**主窗口**提示，与列表选中同一行为；只有关闭查看器本身失败时查看器仍打开，失败才留在查看器提示。规格场景相应拆成「写入失败」与「关闭查看器失败」两条。
5. 默认文件名的本地时间不引入 `chrono`：它在 `Cargo.lock` 里只是未激活的可选传递依赖，引入会增加二进制体积；`libc` 已在 unix 构建图里。unix 用 `libc::localtime_r`，Windows 用 `windows-sys` 的 `GetLocalTime`（位于 `Win32::System::SystemInformation`，新增 `Win32_System_SystemInformation` feature；`SYSTEMTIME` 已在启用的 `Win32_Foundation` 下），`libc` 作为 `cfg(unix)` 直接依赖，Cargo.lock 只改 `mclip` 自身的依赖列表。格式化函数接收时间分量，纯函数单测。初稿按直觉写成 `Win32::System::Time` / `Win32_System_Time`，被 `cargo xwin check` 抓出后改正——Windows 侧的 cfg 代码只能靠交叉检查发现这类错误。
6. 命令在 `spawn_blocking` 内按「查条目 → 校验图片文件存在 → 弹对话框 → `fs::copy`」执行；仓库读取失败返回 `imageSaveFailed`（不是 `imageSourceMissing`），条目缺失、非图片条目或文件不存在返回 `imageSourceMissing` 且不弹对话框。并发触发返回 `imageSaveBusy`，前端视为「对话框已打开」不提示；`imageSaveUnavailable` 与未知错误都提示为 `imageSaveFailed`。
7. 保存进行中除规格列出的复制、另存为、删除、关闭外，最大化也一并禁用，避免对话框打开时改变窗口几何；置顶不受影响。此期间的关闭请求（Esc、关闭按钮、`history-preview-invalidated` 的删除/清空）记入 `closeRequestedWhileSavingRef`，保存结束后再执行，避免条目被外部删除后查看器停留在已失效的图片上。
8. 键盘除规格的 `⌘C` / `Ctrl+C` 与 `⌘S` / `Ctrl+S` 外，`⇧⌘C` / `Shift+Ctrl+C` 作为仅复制（跳过自动粘贴），与 Shift+点击、主窗口 Shift+Enter 的语义一致；两者都进入快捷键目录，`general.shortcut-reference` 的键位别名补入 `⌘C`、`Ctrl+C`、`⌘S`、`Ctrl+S`。修饰键判断与主窗口聚焦搜索一致（`metaKey || ctrlKey`，排除 Alt）。
9. header 顺序为置顶 · 复制 · 另存为 · 最大化 · 删除 · 关闭；复制与另存为的 `title` 带平台 keycap（如「复制图片 ⌘C」），`aria-label` 保持纯动作名。六个动作为 `size-7`（12px 根字号下实测 21px）、间隔 `gap-2`，共约 156px，远小于 720 宽的恢复帧；浏览器模拟在 720 / 480 / 360 宽下 header 都保持单行 34px。
10. 保存成功与取消都不弹 toast，原生对话框关闭本身即是确认；`fs::copy` 写入用户选择的精确路径，不补 `.png` 扩展名（补扩展名会绕过对话框对同名文件的覆盖确认）。Linux 文件选择器可能不自动补扩展名，记录到任务 4.4 一起验证。
