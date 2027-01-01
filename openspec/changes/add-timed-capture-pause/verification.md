# v1.0.1 定时暂停验证

2027-01-01，在 macOS 本地工作区（基于 d23c80c）执行。对应 change：`add-timed-capture-pause`。

## 自动化

- `pnpm run check` 通过：前端 `tsc` 与 Vite 构建（141 个模块）、Rust 格式检查、编译检查和 Clippy 通过；Rust 281 项单测（基线 264，新增 17）、29 项 CLI 集成和 9 项安装测试通过，3 项默认忽略的基准未运行。运行时取消 `HTTP_PROXY` / `ALL_PROXY` 并设置 `NO_PROXY=127.0.0.1,localhost`，原因见 `refine-v1-0-1-text-and-file-detail` 的验证记录。
- `capture_pause/tests.rs` 新增 14 项：
  - 三档（5 / 15 / 30 分钟）到期都经与手动恢复相同的路径：到期前 `expire_if_due` 返回 `None` 且不读基线；到期时写 `{"paused":false}`、采样基线、generation 递增；游标把基线视为「已见」，下一个变化才采集。
  - 暂停态再选时长只移动截止时间，新截止前一刻未到期、到点即恢复；无限期暂停可转为定时暂停。
  - 手动「继续记录」清除截止时间并写回 v1.0.0 原样字节；再次暂停不携带旧截止。
  - 重启加载矩阵：未过期保留原截止且不改写文件；已过期以运行态启动，`prime` 把启动时剪贴板当作基线；缺 `resumeAt` 的 v1.0.0 文件行为不变；`paused:false` 带 `resumeAt` 归一化为无截止；缺 `paused`、非 JSON、空文件都失败关闭为暂停 + 未保存。
  - 保存失败：进入定时暂停失败时采集继续运行；覆盖失败保留旧截止；到期失败保持暂停与截止且不采样基线；目录可写后下一次检查重试成功。
  - 时钟回拨到截止之前不恢复、不改文件；不晚于当前的截止被拒绝且不落盘。
  - 隐私边界：运行中进入定时暂停 → 暂停期间无票据（不读取）→ 到期恢复把剪贴板现有内容当作已见，序号与签名两种基线都验证；读取开始后进入定时暂停，该读取在恢复后仍不能提交。
  - 定时器 `CaptureResumeTimer`：到期只触发一次；按请求的延迟重试直到 `Settled`；重新调度后旧链不再询问 gate；`cancel` 后不再唤醒。
  - `CaptureStatus` 以 camelCase 序列化 `resumeAt`（含 `null`）；剩余分钟向上取整、到点返回 `None`。
- `lib.rs` 新增 3 项：三语托盘文案（`system` 解析为三者之一）；菜单 id 只映射 `pause-5` / `pause-15` / `pause-30` 且升序，`toggle-capture`、`pause-1`、`show-main`、`preferences`、`quit` 都不命中；`tray_capture_label` 在运行态与无限期暂停保持 v1.0.0 文案，定时暂停显示「继续记录（N 分钟后自动恢复）」，向上取整、不显示 0，截止已到回落为纯「继续记录」。
- `node --test tests/*.test.mjs` 全部 306 项通过（基线 298，新增 8，均在 `tests/captureStatus.test.mjs`）：`formatCaptureResumeTime` 在 zh-CN / ja-JP 为 24 小时 `HH:MM`、en-US 为 12 小时制，都是本机时区且 `system` 解析为三者之一；`getCapturePausedMessage` 运行态为空、无限期暂停不调用带时间的词条、保存失败不影响取舍、定时暂停按显示语言格式化；三语词典都新增 `pausedTimed` 且 `paused` 原文案不变；`App.tsx` footer 经共享 helper 渲染且没有定时器；IPC 契约两侧的 `resumeAt`（TS `number | null`，Rust `Option<u64>` 且 `SavedCapture` 带 `#[serde(default)]`）；`check_clipboard` 在取票据前调用同一个 `expire_timed_capture_pause`；`lib.rs` 的五条定时暂停日志都只含 reason code、`minutes` 与 `remainingMs`，并复用同一条通知路径；托盘结构（非 Linux 子菜单保留「暂停记录」、Linux 平铺三项、按 id 分发、macOS 打开前刷新标签、启动时管理并同步定时器）。
- `openspec validate add-timed-capture-pause --strict --no-interactive` 通过；`openspec validate --all --strict --no-interactive` 41 项通过；`git diff --check` 通过。
- `XWIN_ARCH=x86_64 cargo xwin check --locked --manifest-path src-tauri/Cargo.toml --target x86_64-pc-windows-msvc --all-targets` 通过（退出码 0，无 error / warning）。Windows 走 `Submenu` 分支，该检查证明子菜单代码与 `event.id.as_ref()` 分发在 Windows 目标下可编译；只验证条件编译与 API 兼容，不替代真机。
- Linux 分支（平铺菜单项）本机无法编译：`rustup target list --installed` 没有 Linux target。靠审读处理了两处只在特定平台触发的问题：`timed_pause_label` 在 Linux 下未使用、`tray_timed_pause_title` 在 Linux 非测试构建下 dead_code，后者以 `cfg(any(not(target_os = "linux"), test))` 与 `tray_show_main_label` 对称。最终以 CI 的 ubuntu job 为准。
- `Cargo.lock` 无改动，没有新增 crate（`tokio` 已含 `time` feature）。`README.md`、`PRODUCT.md`、`AGENTS.md` 有改动，未触及 `site/`，未运行 `pnpm run site:test` / `site:build`；官网三语 changelog 按任务约定在公开发布前更新。

## time driver 确认

任务 2.1 要求确认运行时的 time driver：Tauri 2.10.3 的 `async_runtime` 默认运行时是 `tokio::runtime::Runtime::new()`，即 `Builder::new_multi_thread().enable_all().build()`（见 `tauri-2.10.3/src/async_runtime.rs` 与 `tokio-1.52.1/src/runtime/runtime.rs`），I/O 与 time driver 都已启用，`tokio::time::sleep` 可用，无需退化为独立线程。

## 实现与设计差异

见 [design.md Implementation Notes](design.md#implementation-notes2027-01-01)。两条待 Watson 表态：

1. 托盘主项在定时暂停期间显示「继续记录（N 分钟后自动恢复）」而不是 design 第 4 节字面的「定时暂停（剩余 N 分钟）」。design 同一节既写「暂停态主项仍为『继续记录』」又写「主项标签更新为『定时暂停（剩余 N 分钟）』」，两者矛盾；保留动作词是为了让该项仍读作「点击即恢复」。
2. 快捷键目录不新增条目。F5 没有新增键盘按键（托盘菜单只能用鼠标打开，三个时长项没有 accelerator），而目录每条都有 keycap、作用域固定；`add-v1-0-1-shortcut-reference` 任务 3.3 的 F5 部分按「无按键可补」闭合。roadmap 3.4「F5 托盘菜单必须同步进入目录」的表述未改。

其余差异：到期时保存失败每 5 秒重试（design 未规定；Windows 没有轮询兜底，不重试会永久暂停）；未到期的唤醒每 60 秒顺带刷新托盘标签但不向主窗口发事件（Windows / Linux 没有打开前钩子）；`load` 保持只读，已过期的截止只在内存中转为运行态；日志 reason code 为 `timedPauseSet` / `timedPauseOverridden` / `timedPauseCancelled` / `timedPauseExpired` / `timedPauseRestored`，保存失败为 `timedPauseSaveFailed`。

## 原生待验

- macOS（任务 4.2）：`show_macos_tray_menu` 走 `set_menu` + `performClick`，需确认子菜单可展开；三语主项标签的括号文案；选择时长后到期恢复，新复制可记录且暂停期间的内容未入库；剩余 10 分钟时退出重启，保留原截止时间（日志 `timedPauseRestored`）；到期后重启以运行态启动且不记录启动前内容；打开菜单前标签已刷新；右键打开子菜单再移到菜单项的 hover 行为（临时挂载菜单的已知风险）。
- Windows（任务 4.3）：同上流程，重点记录事件驱动监听下定时器恢复的时刻精度（规格要求约 500ms 量级）；托盘菜单由系统展示、没有打开前钩子，记录标签每分钟刷新的实际呈现；cargo-xwin 已通过但不以其替代真机。
- Linux（任务 4.4）：X11 与命名 Wayland 会话分别记录三项平铺与「暂停记录」同级的呈现、到期恢复；先以 CI 的 ubuntu job 确认 Linux 构建通过。
- 三平台共同：定时暂停期间打开偏好设置切换语言，子菜单标题与三个时长项跟随更新。

未执行打包发布。
