# M3 托盘暂停验证

2026-11-30，v1.0.0 工作分支。Rust 测试覆盖暂停持久化、重启加载、暂停前 generation 在恢复后仍失效、恢复序号、安全签名基线和保存失败时原状态保留。默认与 SQLite 候选均编译通过，macOS 根前端契约 240/240。Windows 源检查纳入候选矩阵。

已接入三语托盘菜单与主窗口状态。macOS／Windows 在恢复时读系统序号，Linux 通过 broker 获取当前可读签名；基线不可用时跳过第一个可读状态。原生性能 fixture 禁用系统剪贴板监听。真实托盘切换、跨重启暂停、暂停期间的三种内容和手动复制／CLI add 在原生会话中待验。

2026-12-01 独立评审后补充写锁忙的回归。重试释放采集锁并再次核对 generation，暂停期间不会提交旧读取。失败不会提前确认为已采集。

2026-12-01 macOS、Windows 和 Linux 的候选源码门禁通过，校验覆盖默认与 SQLite 构建。Windows 和 Linux 的暂停、重启与首次新剪贴板采集交由 Watson 在原生会话执行。[同一提交的候选与验收步骤](../prepare-v1-0-0-release/verification.md)

2026-12-02 使用同批 macOS ARM64 候选，原生右键菜单选择 `Pause capture` 后写入 `paused: true`。退出并重启后菜单显示 `Resume capture`，选择后状态持久化为 `false`。此轮使用隔离配置，真实剪贴板采集与手动回填仍待验证。

当前候选 `a8c2d7c` 的 macOS Actions DMG 回归通过同一流程。该提交修复了左键关闭后立即重开，右键暂停和继续行为也通过复验。[当前候选](../prepare-v1-0-0-release/verification.md#当前候选下载)
