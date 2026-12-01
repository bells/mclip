# mclip v1.0.0 候选包与原生验收

记录日期 2026-11-30。源码候选和本地构建版本为 1.0.0。官网公开下载及结构化数据指向已发布的 v0.2.0。正式发布的 tag、正式下载资产、公开文案及结构化版本由发布授权控制。

## 当前验收矩阵

| 平台／会话 | 已有证据 | 待验场景 |
| --- | --- | --- |
| macOS ARM64，27.2.1（26B131） | 本地 1.0.0 DMG、CLI、SHA-256、ad-hoc 签名、原生 WebKit 的隔离历史启动与搜索 | Developer ID／公证、下载安装及升级、三种图标、托盘按钮与快捷键、混合缩放、文件回填、真实暂停、自启 |
| Windows x64 | SQLite 候选全部 Rust 目标交叉检查 | MSI/NSIS 安装、WebView2、真实 x64／模拟状态、托盘与混合 DPI、文件粘贴、代码签名／SmartScreen、升级和占用错误 |
| Linux x86_64 X11／XWayland | 构建流程已配置 | DEB/AppImage、原生托盘入口、文件／图片／文本、CLI 退出后所有权、暂停与恢复、自启及多屏 |
| Linux x86_64 Wayland | 纯 Wayland 来源排除不可用的已有产品约束仍适用 | 指定 compositor 名称和版本，分别记录三个剪贴板类型、托盘、全局唤起、暂停、自动粘贴、CLI 与自启 |

macOS 原生样本使用合成历史配置，禁用真实采集及自启副作用。Windows 交叉编译与 Linux 构建流程属于源码与制品证据。DevID、公证和 Windows 代码签名需由负责人提供权限或确认签名范围。

## 数据升级和回退

1. 停止旧桌面与正在写入的旧 CLI。备份旧配置中的 `history.json`、`settings.json`、`history-assets/`。SQLite 候选按原样保留旧库与旧图片，默认目录新建 `history-v1/`。
2. 候选桌面与同版本 CLI 共用迁移激活。首次打开失败可先修复原配置后重试。缺失图片会保留对应记录并显示降级。迁移成功后，显式旧 JSON 路径与 SQLite 默认库的写入独立。
3. 回退前关闭桌面和写入进程，备份完整 `history-v1/` 与设置。回到升级前状态时使用原备份。需要保留升级后新增记录时，先在隔离的、尚不存在的目录使用 SQLite 版 `mclip-cli export-v02 --directory PATH`，运行旧版 `mclip-cli --history-path PATH/history.json list --json` 验证导出。导出记录的图片采用绝对路径，整目录移动时需同步重写引用。旧应用按自己的容量规则裁剪。
4. 两个恢复路径都在临时数据中执行。真实发行版安装后恢复还须做三平台演练。

## 软件构建

[`candidate.yml`](../../../.github/workflows/candidate.yml) 从开发分支生成 Actions artifacts，矩阵要求安装包和同版本 CLI／SHA-256。候选 job 使用 `sqlite-history`；正式启用条件见 M1/M2 验证。现有正式发布工作流维持单独授权门禁。
