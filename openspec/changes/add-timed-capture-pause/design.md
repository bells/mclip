## Context

`CaptureGate` 是两态开关：状态持久化为 `capture-state.json` 的 `{"paused": bool}`，跨重启保留。`toggle` 在持锁期间写文件、递增 generation，并在恢复时采样平台序号或内容签名作为基线；`CaptureCursor::is_new_state` 看到 generation 变化后重置游标并把基线当作「已见」，因此恢复瞬间剪贴板里已有的内容不会被记录。

三个平台进入 `check_clipboard` 的方式不同：macOS 与 Linux 每 500ms 轮询，Windows 由 `WM_CLIPBOARDUPDATE` 事件驱动，没有周期性触发点。

托盘由 `build_tray` 构建：单项「暂停记录 / 继续记录」（id `toggle-capture`）、「偏好设置…」、分隔线、「退出」。macOS 右键时通过 `show_macos_tray_menu` 临时挂载菜单并触发状态栏按钮点击。`configure_tray_menu` 在语言变化或状态切换后更新标签。

主窗口通过 `capture-status-updated` 接收 `CaptureStatus { paused, saveFailed }`，在 footer 显示暂停与保存失败。

## Goals / Non-Goals

**Goals:**

- 暂停自动到期，用户不需要记住恢复。
- 到期恢复与手动恢复在隐私上完全等价。
- 跨重启保留截止时间。

**Non-Goals:**

- 自定义时长、可配置档位。
- 按应用或按内容类型暂停。
- 主窗口内的暂停控件（仍只从托盘触发）。
- 修改 CLI 的暂停状态。

## Decisions

### 1. 隐私边界先于实现（规格硬约束）

1. 暂停期间不读取、不保存剪贴板，现有行为不变。
2. 到期恢复沿用基线语义：恢复瞬间剪贴板中已存在的内容不会被记录。暂停期间复制的密码或令牌不会在到期后被补录。必须有单测覆盖「暂停 → 剪贴板变化 → 到期恢复 → 不入库」。
3. 手动「继续记录」清除截止时间；重新选择时长覆盖截止时间。
4. 截止时间以 wall clock 持久化。系统时钟前拨会提前恢复、回拨会延后恢复，两者都受第 2 条保护，不做双时钟。
5. 重启后截止时间随状态文件保留：启动时已过期则按「未暂停且需建立基线」启动（`prime` 保证不记录启动前已在剪贴板的内容）；未过期则继续暂停并重建定时器。
6. 保存失败遵循现有 `save_failed` 语义：不改变运行状态，主窗口显示失败提示。
7. 日志只记录 reason code、时长档位与剩余时间，不记录剪贴板内容。

### 2. 状态扩展：一个可空的截止时间

`CaptureStatus` 新增 `resume_at: Option<u64>`（epoch 毫秒），以 camelCase 序列化为 `resumeAt`。`SavedCapture` 新增 `#[serde(default)] resume_at`，旧文件缺省为 `None`。v1.0.0 读到含该字段的文件会忽略未知字段，定时暂停退化为无限期暂停，方向安全。

`CaptureGate` 新增：

- `pause_with_deadline(deadline, now)`：进入或更新定时暂停。运行态下进入暂停；已暂停时只更新截止时间。写文件成功后才更新内存状态。
- `expire_if_due(now, baseline)`：已暂停且截止时间已到时执行恢复，路径与 `toggle` 的恢复分支完全相同（写文件、采样基线、generation 递增、更新状态），返回新的 `CaptureStatus`。
- `toggle` 的恢复分支显式清空 `resume_at`。

### 3. 定时器为主路径，轮询检查为兜底

新增定时任务管理，持有当前定时任务句柄：

- 设置截止时间时终止旧任务，基于 `tauri::async_runtime::spawn` 与 `tokio::time::sleep`（依赖已含 `time` feature）等待剩余时长。实现时确认运行时启用了 time driver；若未启用，退化为独立线程等待。
- 到期后以 wall clock 复核并调用 `expire_if_due`；若因时钟回拨尚未到期，按新的剩余时长重新调度。
- 恢复成功后复用从 `toggle_capture_from_tray` 抽出的通知逻辑：在主线程刷新托盘标签并向 `main` 发送 `capture-status-updated`。

兜底：`check_clipboard` 在取票据之前调用同一个 `expire_if_due`。macOS 与 Linux 的 500ms 轮询因此即使定时器丢失也能恢复；Windows 没有周期触发点，完全依赖定时器，其兜底只有启动加载时的过期判定。

备选：只靠轮询检查。否决——Windows 无周期触发点，会永久暂停。

### 4. 托盘菜单：子菜单为主，Linux 平铺

- 运行态：保留「暂停记录」（id `toggle-capture`，无限期，行为不变）；新增「定时暂停」子菜单，含「暂停 5 分钟」「暂停 15 分钟」「暂停 30 分钟」（id `pause-5` / `pause-15` / `pause-30`）。
- 暂停态：主项仍为「继续记录」；子菜单保持可用，选择即覆盖截止时间。
- Linux（`cfg(target_os = "linux")`）不构建子菜单，三个时长项与「暂停记录」同级平铺，共用同一组 id 与事件分发。AppIndicator 的子菜单支持取决于面板实现，平铺无需运行期探测，在三平台最可靠。
- `configure_tray_menu` 在定时暂停期间把主项标签更新为「定时暂停（剩余 N 分钟）」；打开菜单前刷新一次标签，使剩余时间不过期。

备选：三平台统一平铺。否决——macOS 与 Windows 的子菜单可用且更紧凑，保留「暂停记录」一键入口也不破坏现有肌肉记忆。此项由 Watson 于 2026-12-31 确认。

### 5. 主窗口提示

`capture-status-updated` 与 `get_capture_status` 的 payload 新增 `resumeAt`。`App.tsx` footer 在定时暂停期间显示「已暂停 · 将于 HH:MM 自动恢复」，时间按当前显示语言用 `Intl.DateTimeFormat` 格式化；无限期暂停保持现有文案。不引入前端倒计时，避免额外定时器与重渲染。

## Risks / Trade-offs

- [到期恢复把暂停期间的内容补录] → 恢复路径与手动恢复相同并复用基线机制，以单测守住。
- [定时器丢失导致永久暂停] → 轮询兜底加启动时过期判定；记录 Windows 完全依赖定时器。
- [macOS 临时挂载菜单对子菜单的呈现] → `show_macos_tray_menu` 走 `set_menu` 加 `performClick`，需原生确认子菜单可展开。
- [Linux 平铺让菜单变长] → 可接受；记录各命名会话的呈现。
- [时钟跳变] → 只影响恢复时刻，隐私边界不受影响，文档说明。
- [状态文件新增字段的回退] → v1.0.0 忽略未知字段，退化为无限期暂停，方向安全。

## Implementation Notes（2027-01-01）

实现时相对上文做了以下调整；均不改变规格要求，第 1 条与第 9 条 Watson 尚未表态：

1. **托盘主项标签措辞**。上文第 4 节同时写了「暂停态主项仍为『继续记录』」与「主项标签更新为『定时暂停（剩余 N 分钟）』」，两句矛盾，且后者作为「点击即恢复」的按钮标签会误导。实现保留动作词、把剩余时间放进括号：「继续记录（14 分钟后自动恢复）」/ "Resume capture (auto-resumes in 14 min)" /「記録を再開（14 分後に自動で再開）」。剩余分钟向上取整且最小为 1；截止已到但恢复尚未落地时回落为纯「继续记录」，不显示过期倒计时。子菜单标题固定为「定时暂停」，Linux 平铺项同样适用。
2. **标签刷新节奏**。上文只要求「打开菜单前刷新一次」，但只有 macOS 在 `show_macos_tray_menu` 之前有钩子；Windows 与 Linux 的菜单由系统展示，没有打开前钩子。定时器在未到期的唤醒（最多每 60 秒一次）顺带刷新托盘标签，但不向主窗口发 `capture-status-updated`，footer 没有倒计时因此不需要重渲染。
3. **定时器结构**。`CaptureResumeTimer` 独立于 `CaptureGate`，gate 保持纯状态机、可脱离 tokio 单测。同一时刻只有一条唤醒链：`schedule` 终止旧任务并以 revision 让被替代的任务在唤醒后直接退出；`check` 在 `spawn_blocking` 上执行，因为它写状态文件并采样剪贴板。time driver 已确认可用：Tauri 2.10.3 的默认运行时是 `tokio::runtime::Runtime::new()`（多线程 + `enable_all()`），无需退化为独立线程。
4. **同一到期入口**。定时器唤醒与轮询兜底都调用 `lib.rs` 的 `expire_timed_capture_pause`，由它调用 `expire_if_due` 并复用抽出的 `notify_capture_status`。`CaptureGate::resume` 是手动恢复与到期恢复的唯一路径（写文件 → 采样基线 → generation + 1），`toggle` 的恢复分支与 `expire_if_due` 都走它。
5. **到期时保存失败**。上文未规定。实现保持暂停、原截止与 `save_failed`，首次失败即通知主窗口（footer 显示保存失败），定时器每 5 秒重试直到成功；macOS / Linux 的轮询兜底每 500ms 也会重试写入，但只在状态变化时通知。不重试的话 Windows 会永久暂停，直到用户手动恢复。
6. `pause_with_deadline(deadline, now)` 拒绝不晚于 `now` 的截止，不写文件、不改状态。
7. **启动加载保持只读**。`load` 不改写文件（与 v1.0.0 一致），已过期的截止只在内存中转为运行态，文件要到下一次 toggle 才改写。若此时回退到 v1.0.0，文件仍是过期的 `{"paused":true,"resumeAt":…}`，会被当作无限期暂停——与上文「方向安全」的结论一致。
8. **状态文件格式**。运行态与无期限暂停仍写 v1.0.0 的原样字节（`{"paused":false}` / `{"paused":true}`），只有定时暂停多出 `resumeAt`。`paused:false` 却带 `resumeAt` 的不一致文件在加载时归一化为无截止。
9. **快捷键目录**。F5 没有新增键盘按键：托盘菜单只能用鼠标打开，三个时长项不设 accelerator。`src/utils/shortcutCatalog.ts` 每条目都有 keycap、作用域固定为 global / main / auxiliary，因此不新增条目；`add-v1-0-1-shortcut-reference` 任务 3.3 的 F5 部分按「无按键可补」闭合。roadmap 3.4「F5 托盘菜单必须同步进入目录」的表述未改；若希望目录列出无键位的托盘菜单项，需要先为目录定义新作用域，另行决定。
10. **日志**。五条 reason code：`timedPauseSet` / `timedPauseOverridden` / `timedPauseCancelled` / `timedPauseExpired` / `timedPauseRestored`，保存失败记 `timedPauseSaveFailed`；只附带 `minutes` 与 `remainingMs`，到期日志不带分钟档位（gate 不保存档位）。
11. **Linux cfg 构建**。本机没有 Linux target，Linux 分支只能靠审读与 CI 的 ubuntu job。`tray_timed_pause_title` 加 `cfg(any(not(target_os = "linux"), test))`，避免 Linux 非测试构建下因只在子菜单使用而触发 `dead_code`，与 `tray_show_main_label` 的写法对称。
