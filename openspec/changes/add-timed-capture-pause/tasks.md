## 1. 状态与到期恢复

- [ ] 1.1 在 `capture_pause.rs` 为 `CaptureStatus` 与 `SavedCapture` 新增可空 `resume_at`（camelCase `resumeAt`，旧文件缺省为空），实现 `pause_with_deadline` 与 `expire_if_due`，`toggle` 的恢复分支清空截止时间；保存失败保持原状态。
- [ ] 1.2 在 `capture_pause/tests.rs` 覆盖：三档到期、暂停态覆盖截止时间、手动恢复清除、重启加载（未过期 / 已过期 / 缺字段 / 损坏）、保存失败不改状态、时钟回拨时未到期不恢复。
- [ ] 1.3 单测守住隐私边界：暂停后剪贴板变化 → 到期恢复 → 建立新基线 → 暂停期间的内容不入库；读取期间进入定时暂停后该读取在提交前失效。

## 2. 定时器与兜底

- [ ] 2.1 新增定时任务管理：设置截止时间时终止旧任务，基于 `tauri::async_runtime` 与 `tokio::time` 等待剩余时长，到期后以 wall clock 复核并调用 `expire_if_due`，时钟回拨时按新的剩余时长重新调度；确认运行时的 time driver 可用，否则退化为独立线程。
- [ ] 2.2 在 `check_clipboard` 取票据之前加入同一个 `expire_if_due` 作为兜底；启动加载时对已过期的截止时间按运行态启动并以 `prime` 建立基线，未过期则重建定时器。
- [ ] 2.3 从 `toggle_capture_from_tray` 抽出状态通知（主线程刷新托盘标签并向 `main` 发送 `capture-status-updated`），到期恢复复用；日志只记 reason code、分钟数与剩余时间。

## 3. 托盘菜单与主窗口提示

- [ ] 3.1 在 `build_tray` 新增「定时暂停」子菜单（`pause-5` / `pause-15` / `pause-30`），Linux 以 `cfg` 构建为同级平铺项；`on_menu_event` 分发到 `pause_with_deadline`，保留 `toggle-capture` 无限期入口。
- [ ] 3.2 `configure_tray_menu` 在定时暂停期间显示剩余分钟，并在 macOS `show_macos_tray_menu` 之前刷新标签；补齐中、英、日菜单文案。
- [ ] 3.3 `CaptureStatus` 前端类型与 `capture-status-updated` payload 新增 `resumeAt`，`App.tsx` footer 在定时暂停期间显示按显示语言格式化的自动恢复时间，不引入前端倒计时；新增 footer 时间格式化的契约测试。

## 4. 验证与文档

- [ ] 4.1 运行 `pnpm run check`、`node --test tests/*.test.mjs`、`git diff --check` 与 `openspec validate add-timed-capture-pause --strict --no-interactive`，在 `verification.md` 记录结果。
- [ ] 4.2 macOS 原生：子菜单展开与选择、剩余时间标签、到期恢复后新复制可记录且暂停期间的内容未入库、重启保留。
- [ ] 4.3 Windows 原生：同上流程，重点记录事件驱动监听下定时器恢复的时刻精度；运行 cargo-xwin 交叉检查但不以其替代真机。
- [ ] 4.4 Linux：在 X11 与命名 Wayland 会话记录平铺菜单呈现与到期恢复。
- [ ] 4.5 把托盘新菜单项交给 `add-v1-0-1-shortcut-reference` 的目录收尾任务；更新 `PRODUCT.md` 暂停描述、`AGENTS.md` 核心体验与 `README.md` 中英「主要功能」；官网三语 changelog 在公开发布前更新。
