# MClip v1.0.0 发布与原生验收

最后更新于 2026-12-13。[v1.0.0](https://github.com/bells/mclip/releases/tag/v1.0.0) 已公开发布。下方早期候选包的文件名、哈希和原生验收结果仅对应当时的构建。

## 正式发布流水线

- 2026-12-03，远端 `refs/tags/v1.0.0` 从 `5f882cb0de69948eaad579a8b5b30dfc5ae6cab1` 启动 [Release run 47117728735](https://github.com/bells/mclip/actions/runs/47117728735)。三个平台都在打包前失败，错误为 `Tag version (1.0.0) does not match site/src/layouts/SiteLayout.astro (0.2.0).`
- 2026-12-04，核对到远端同名分支仍指向 `ebeeaaa`，标签仍指向首次运行 SHA；GitHub 最新公开版为 `v0.2.0`。从旧 run 直接重试会继续使用首次触发的提交。
- 2026-12-04，官网结构化版本改为读取 CI 已检查的 `site/package.json`，公开安装链接由 `site/src/releases.ts` 维护。
- 2026-12-07，Watson 决定从 v1.0.0 起默认使用 SQLite。正式发布、候选包与普通源码构建均沿用 Cargo 的默认特性，桌面与同版本 CLI 共用 SQLite。
- 2026-12-13，[正式发布工作流 49049070995](https://github.com/bells/mclip/actions/runs/49049070995) 在提交 `55160eb971584c8374d9676b7c1b2e181dc33fcb` 完成。三平台打包和三个 Draft 校验作业均成功，覆盖 CLI 校验和与版本，以及 Linux 两个桌面包的存在性。
- GitHub 于 2026-12-13 09:41:46（北京时间）公开 v1.0.0，非草稿、非预发布。以下共 12 个资产，每个 CLI 均另附同名 `.sha256`。

| 平台 | 桌面包 | CLI |
| --- | --- | --- |
| macOS ARM64 | `MClip_1.0.0_aarch64.dmg`、`MClip_aarch64.app.tar.gz` | `mclip-cli-darwin-arm64` |
| Windows x64 | `MClip_1.0.0_x64-setup.exe`、`MClip_1.0.0_x64_en-US.msi` | `mclip-cli-windows-x64.exe` |
| Linux x86_64 预览 | `MClip_1.0.0_amd64.deb`、`MClip_1.0.0_amd64.AppImage` | `mclip-cli-linux-x64` |

<a id="当前候选下载"></a>

## 发布前候选下载（历史记录）

流水线 `46886908380` 的三个作业均成功，提交为 `a8c2d7c64be5131d0e78c7cbefd363cbbfbfb561`。本机核验三份归档的 GitHub SHA-256、三个 `build.json` 和八个制品文件的 SHA-256。三个 runner 实际执行独立 CLI，版本均为 1.0.0。[构建详情](https://github.com/bells/mclip/actions/runs/46886908380)

| 平台 | 安装包及 CLI | Actions 下载 |
| --- | --- | --- |
| macOS ARM64 | DMG、`mclip-cli-darwin-arm64` | [macOS](https://github.com/bells/mclip/actions/runs/46886908380/artifacts/15609285931) |
| Windows x64 | MSI、NSIS EXE、`mclip-cli-windows-x64.exe` | [Windows](https://github.com/bells/mclip/actions/runs/46886908380/artifacts/15606258784) |
| Linux x86_64 | DEB、AppImage、`mclip-cli-linux-x64` | [Linux](https://github.com/bells/mclip/actions/runs/46886908380/artifacts/15606248210) |

Windows MSI 模板为 `x64;0`，独立 CLI 为 PE32+ x64。NSIS 安装器启动器和独立 CLI 均无 PE 签名目录。Linux DEB 声明 `1.0.0` 与 `amd64`，内置 CLI 与独立 CLI 字节相同。AppImage 为 x86-64 type 2。

## 当前验收矩阵

| 平台／会话 | 已有证据 | 待验场景 |
| --- | --- | --- |
| macOS ARM64，27.2.1（26B131） | 同批 DMG 只读挂载、ad-hoc 签名完整性、隔离全新启动、v0.2.0 升级及两条回退路径、原生 WebKit 窗口烟测、托盘左键开关、全局快捷键、右键暂停与重启恢复 | Developer ID／公证、三种图标、混合缩放、文件回填、真实剪贴板采集暂停、自启 |
| Windows x64 | 原生 CI 与 SQLite 候选构建通过，MSI、NSIS 与 CLI SHA-256 已核对 | Watson 验收安装升级、WebView2、真实 x64／模拟状态、托盘与混合 DPI、文件粘贴、SmartScreen、自启及失败恢复 |
| Linux x86_64 X11／XWayland | 原生 CI 与 SQLite 候选构建通过，DEB、AppImage 与 CLI SHA-256 已核对 | Watson 验收 DEB/AppImage 安装升级、托盘、三种剪贴板类型、CLI 退出后所有权、暂停与恢复、自启及多屏 |
| Linux x86_64 Wayland | 纯 Wayland 来源排除不可用的已有产品约束仍适用 | 指定 compositor 名称和版本，分别记录三个剪贴板类型、托盘、全局唤起、暂停、自动粘贴、CLI 与自启 |

macOS 原生样本使用合成历史配置，真实采集和自动登录启动留待设备验证。Windows 和 Linux 的 CI 在对应系统 runner 上验证源码和打包。公开版仍缺少 Windows 代码签名、macOS Developer ID 签名和公证。

## 数据升级和回退

1. 停止旧桌面与正在写入的旧 CLI。备份旧配置中的 `history.json`、`settings.json`、`history-assets/`。v1.0.0 首次访问默认历史时导入旧记录和可用图片，保留旧 JSON 和旧图片，并在 `history-v1/` 下保存数据库和新图片资产。
2. 桌面与同版本 CLI 共用同一个 SQLite 库。首次打开失败可先修复原配置后重试。缺失图片时仍保留对应记录。迁移成功后，通过 `--history-path` 或 `MCLIP_HISTORY_PATH` 指定的 JSON 文件与 SQLite 默认库各自独立写入。
3. 回退前关闭桌面和写入进程，备份完整 `history-v1/` 与设置。回到升级前状态时使用原备份。需要保留升级后新增记录时，使用 v1.0.0 的 `mclip-cli export-v02 --directory PATH` 导出到尚不存在的独立目录，再运行旧版 `mclip-cli --history-path PATH/history.json list --json` 验证导出。导出记录的图片采用绝对路径，整目录移动时需同步重写引用。旧应用按自己的容量规则裁剪，v0.1.1 也会把置顶记录计入普通历史。
4. 2026-12-02 已用公开 v0.2.0 和显式启用 SQLite 的 macOS 候选 DMG，在临时安装位置完成两条恢复路径。Windows 与 Linux 仍须使用各自的安装包演练。

## 软件构建

[`candidate.yml`](../../../.github/workflows/candidate.yml) 从开发分支生成 Actions artifacts，矩阵要求安装包和同版本 CLI／SHA-256。候选与正式工作流都使用 Cargo 默认启用的 `sqlite-history`。正式发布环节仍由发布负责人授权。

## 2026-12-07 默认 SQLite 切换验证

- `pnpm run check` 通过。Rust 库测试 251 项、CLI 集成测试 28 项、CLI 安装测试 9 项通过。默认构建执行了 SQLite 的迁移重试、图片资源隔离、FTS5 和跨进程并发写入测试。根目录契约测试 241 项、官网测试 16 项及 6 页构建、OpenSpec 严格校验和 Windows x64 全目标交叉检查通过。
- 未传入额外 feature 的 macOS ARM64 `.app` 构建及 ad-hoc 签名完整性校验通过，独立 Release CLI 构建通过。另用独立应用标识与临时配置启动桌面，确认 CLI 访问前已创建 SQLite 文件，主窗口读到 25 条合成历史。内置和独立 CLI 复验原 ID、1 条置顶和 8 条图片引用，确认旧 JSON 文件保留、显式 JSON 写入隔离，并回退导出包含新增记录的 26 条历史。
- 本次证据覆盖 macOS 隔离烟测及 Windows 交叉编译。Windows 和 Linux 安装包原生验收与正式发布仍单独跟踪。

## 2026-12-01 本地候选和构建跟踪

- 源版本镜像、`pnpm run check`、默认及 SQLite CLI 集成、SQLite clippy、Node 契约 240/240、官网 16/16 及 6 页构建、安装脚本副本、OpenSpec strict 32/32 和 diff 检查通过。官网展示的稳定版本、download 和结构化版本仍为 v0.2.0。
- 本地 macOS ARM64 `45a23fe` 候选 DMG SHA-256 为 `d53219aaacb9da057f156672cad3b2bb77d394f2b94d26db8c0283f6f56d0fb7`。内置和独立 CLI 均为 1.0.0；独立 CLI SHA-256 为 `e8b7543479b7a69b78923eb8d2bd726a6d2424af19034e118bb180717c59921a`。
- 只读挂载 DMG 后复制 app 到临时目录，签名完整性核验通过。以隔离的 200 条合成历史启动真实 app，验证主窗口、文本／文件／图片独立预览、图片查看器，以及 CLI 删图后的 viewer 关闭。[单次原生记录](../../../performance/v1.0.0-candidate-macos-smoke.json)
- GitHub Actions 在现有开发分支生成候选制品。[首轮构建](https://github.com/bells/mclip/actions/runs/46651256656)
- macOS 的 Gatekeeper 执行评估拒绝当前 ad-hoc app，本机当前可用代码签名身份数为 0。键盘分页分组与独立详情通过隔离候选烟测。复跑开发分支见 [候选构建 46653398021](https://github.com/bells/mclip/actions/runs/46653398021)。

## 首批同一提交的候选下载

候选流水线 `46653398021` 的三平台作业均通过。三个下载的制品清单使用同一源提交 `3a718487a6a6306833c1c698fddbd47ed07a9407` 和 `sqlite-history`。打包时在对应 runner 上运行独立 CLI，均确认版本 `1.0.0`。[构建详情](https://github.com/bells/mclip/actions/runs/46653398021)

2026-12-02 本地逐一复核 `build.json` 和全部 8 个文件的 SHA-256。三个目录均与上述提交、平台、版本和存储配置一致。

| 平台 | 包与独立 CLI | Actions 下载 |
| --- | --- | --- |
| macOS ARM64 | `mclip_1.0.0_aarch64.dmg`、`mclip-cli-darwin-arm64` | [macOS](https://github.com/bells/mclip/actions/runs/46653398021/artifacts/15493535405) |
| Windows x64 | `mclip_1.0.0_x64_en-US.msi`、`mclip_1.0.0_x64-setup.exe`、`mclip-cli-windows-x64.exe` | [Windows](https://github.com/bells/mclip/actions/runs/46653398021/artifacts/15490453028) |
| Linux x86_64 | `mclip_1.0.0_amd64.deb`、`mclip_1.0.0_amd64.AppImage`、`mclip-cli-linux-x64` | [Linux](https://github.com/bells/mclip/actions/runs/46653398021/artifacts/15491348273) |

Linux DEB 元数据为 `mclip` `1.0.0` `amd64`，包内 CLI 和独立 CLI 的 SHA-256 相同。AppImage 头部为 x86-64 type 2。Windows MSI 模板为 `x64;0`，NSIS 包为 PE32 启动器，独立 CLI 为 PE32+ x64。

## 2026-12-02 macOS 同批候选原生验收

- 在 macOS ARM64 27.2.1（26B131）核验同批 DMG 及独立 CLI，SHA-256 分别为 `252c0257a2d4ec6edad0f2a8a48f51298f0d0a19ff3c968c5eebe3e0db17fa32` 和 `41d9c1c754825b62bd7c43c76630c44c2662f3fa8d091bd620ff525a1adb1dc7`。DMG 内部校验、只读挂载和 `codesign --verify --deep --strict` 通过。桌面及内置 CLI 为 ARM64 1.0.0，独立 CLI 运行版本为 1.0.0。签名为 ad-hoc，Gatekeeper 执行评估返回 3（`rejected`）。
- 把实际 DMG 内的 app 复制到临时目录。在空配置上，桌面托盘与主 WebView 就绪，SQLite 历史初始为 0 条。公开 v0.2.0 DMG 的 SHA-256 与 GitHub Release 一致，旧版桌面和 CLI 在原安装位置读入 25 条合成数据。
- 关闭旧版，替换临时安装位置的 app 后，候选桌面启动时迁移 25 个原 ID、1 条置顶和 8 个图片引用。通过候选 CLI 新增 1 条并导出。旧 JSON、设置和旧图片字节均保持原样。重新装回 v0.2.0 后，旧桌面和 CLI 分别读回原备份的 25 条和导出目录的 26 条，导出图片仍可读取。
- 用同批 DMG 内的桌面和 CLI，在 200 条合成历史上复验主窗口、三种详情、图片查看器及独立分组详情。键盘打开了 466 pt 的分页分组。CLI 删除正在查看的图片后，自动化在 467 ms 观察到图片查看器关闭。这是单次原生功能烟测。
- 原生托盘左键可唤起主窗口，完整的 `Command+Shift+V` 系统按键序列可隐藏及再次唤起。右键菜单可暂停，重启后显示继续入口，继续操作也写入持久化状态。
- 测试使用隔离配置，系统级应用目录、真实剪贴板和登录启动项未参与演练。升级脚本以规范化后的路径检查图片资产归属，兼容同一临时路径的 `/var` 与 `/private/var` 表示。

## 2026-12-02 托盘修复及候选重跑

首批候选在 macOS 上可复现菜单栏左键关窗后立即重开。临时诊断构建确认，AppKit 在托盘回调收到鼠标按下前发出主窗口失焦，失焦回调先隐藏窗口，鼠标释放回调再将其打开。

修复仅在 macOS 检测左键按住 mclip 的菜单栏按钮时保留窗口，由原有释放回调完成开关。`pnpm run check`、SQLite 测试和 clippy 通过。修复提交 `a8c2d7c64be5131d0e78c7cbefd363cbbfbfb561` 已推送到开发分支。[三平台候选流水线](https://github.com/bells/mclip/actions/runs/46886908380)

从该提交本机生成的 ad-hoc DMG 已通过内部校验、只读挂载、代码签名完整性和 1.0.0 CLI 校验。DMG SHA-256 为 `2f1bb21f545ec10e84aa8b74ce6d46c1ec386355ecd276550ec5a16d5414cf30`。从 DMG 取出的 app 复跑空配置、25 条升级、25／26 条回退、托盘关闭与暂停恢复，结果通过。另复验原生图片查看器置顶与 9 个 CLI 写入并发执行。[并发验证](../make-history-writes-reliable/verification.md)

同一流水线的 macOS DMG SHA-256 为 `d7b5157c0152b38a2b8d70c6891a5e1e47b2bf18de6b3349c2a67483ec3f8887`。只读挂载后检查桌面和内置 CLI 均为 ARM64 1.0.0，独立 CLI 也为 1.0.0，ad-hoc 签名完整性校验通过，Gatekeeper 执行评估仍返回 `rejected`。使用此 DMG 的空配置启动、升级回退、托盘开关、`Command+Shift+V` 开关、暂停重启、并发置顶和 CLI 写入再次通过。单次 200 条合成历史烟测中，键盘打开 466 pt 分页分组及独立详情，外部 CLI 删图后在约 915 ms 观察到查看器关闭。

## Windows 与 Linux 原生验收交接

Watson 于 2026-12-01 确认由自己执行 Windows 与 Linux 原生验收。复验公开版时请下载上表对应平台的桌面包、CLI 与 CLI 校验文件，记录系统信任提示和实际版本。早期候选包的 build.json 不随公开版分发。

Windows 在解压的目录中用 PowerShell 校验全部制品并运行 CLI。

```powershell
Get-ChildItem *.sha256 | ForEach-Object {
    $expected, $name = (Get-Content -Raw $_.FullName).Trim() -split '\s+', 2
    if ((Get-FileHash -Algorithm SHA256 -LiteralPath $name).Hash -ne $expected) {
        throw "SHA-256 mismatch for $name"
    }
}
.\mclip-cli-windows-x64.exe --version
```

Linux 在解压的目录中校验文件，然后给独立 CLI 与 AppImage 添加执行权限。

```sh
sha256sum -c -- ./*.sha256 &&
  chmod +x mclip-cli-linux-x64 MClip_1.0.0_amd64.AppImage &&
  ./mclip-cli-linux-x64 --version
```

1. 在测试账户用 v0.2.0 准备合成文本、图片、文件和置顶记录。退出旧桌面及 CLI 写入，备份旧历史、设置和图片，再用公开版升级复验。确认源文件保留，候选新增内容可导出给 v0.2.0。
2. Windows 验收 MSI 和 EXE、WebView2、托盘按钮及全局唤起、跨屏混合 DPI、三种内容回填、自启与 SmartScreen。记录系统架构。若使用 ARM64 上的 x64 模拟，单独记下这一条件。
3. Linux 验收 DEB 与 AppImage，记录桌面、会话类型与 Wayland compositor。检查托盘打开入口、三种内容、CLI 进程退出后粘贴、全局唤起、自启和预览定位。
4. 两端复验暂停后重启仍保持、期间复制不入库、恢复后第一次新变化可采集、手动使用已有历史仍可用。窗口可见时用同候选 CLI 插入记录并删除正在查看的图片，确认桌面更新。搜索用两字中文、标识符中段、置顶和类型筛选。
5. 回传平台、版本、会话、包类型、构建 SHA 和通过／失败场景。内容及路径使用合成值。
