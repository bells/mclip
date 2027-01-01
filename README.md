# MClip

`MClip` is a lightweight clipboard history app for macOS and Windows, with Linux x86_64 preview support pending native desktop verification, built with Tauri 2, React 19, TypeScript, and Rust.

[中文](#中文) | [English](#english)

## 中文

### 项目简介

`MClip` 是一个常驻托盘的剪贴板历史工具。它专注于桌面日常复制场景：快速唤起、搜索、回填历史内容，并在不打断当前工作的前提下查看更早的记录。

[MClip v1.0.0](https://github.com/bells/mclip/releases/tag/v1.0.0) 已于 2026-12-13 发布。[中文官网](https://www.mclip.cn/zh/) · [下载安装包](https://www.mclip.cn/zh/#install)。开发和发布状态见 [PRODUCT.md](PRODUCT.md)、[AGENTS.md](AGENTS.md) 与 [OpenSpec 索引](openspec/README.md)。

![MClip v1.0.0 用示例数据展示文本筛选和 JSON 详情](site/public/screenshots/mclip-v1.0.0-zh.png)

### v1.0.0 更新重点

- 桌面和 CLI 共享 SQLite 历史。在「偏好设置 → 历史」可将普通历史上限设为 10–5,000 条，默认 200 条。置顶记录另计。
- 历史支持用中文短词、标识符片段和 `type:text`、`type:image`、`type:files`、`is:pinned` 筛选。较早记录按页加载，桌面和 CLI 可并发写入同一份本地历史。
- 托盘菜单可暂停或继续记录，也可选择定时暂停 5 / 15 / 30 分钟，到期自动恢复。暂停状态与定时截止会在重启后保留，恢复时不会记录暂停期间复制的内容；期间仍可搜索、复制已有历史。
- 「偏好设置 → 行为」可自定义或恢复全局快捷键，手动检查更新或开启默认关闭的每日自动检查。
- 桌面应用现以 MClip 显示。应用和托盘更新枫叶图标，保留原有图标选项。macOS 菜单栏左键切换窗口，右键打开原生菜单。
- `mclip-cli get --latest --kind text --raw` 可输出最近一条文本的本地原文。安装脚本会校验预构建 CLI 的 SHA-256。

[完整更新日志](https://www.mclip.cn/zh/changelog/) · [v1.0.0 验收与恢复记录](openspec/changes/prepare-v1-0-0-release/verification.md)

### 主要功能

- 托盘常驻，点击托盘图标显示或隐藏主窗口。
- 全局快捷键默认 `CommandOrControl+Shift+V`，用于显示或隐藏主窗口，可在「偏好设置 → 行为」更改或恢复默认。
- 支持文本、图片、文件三类剪贴板历史；文件历史可回填为系统文件列表，方便继续粘贴文件本身。
- 历史记录本地保存，重复内容会合并并移动到最前。
- 支持将常用文本、图片和文件置顶；置顶记录固定显示在普通历史之前，不占用主窗口或历史分组条数，并且不会被自动历史裁剪删除。置顶上限默认 10 条，可在历史设置中调整为 5–20；降低上限保留已有置顶。主列表置顶显示图标，普通项从 1 编号。非输入状态下数字键 1–9/0 选择前十条普通项。
- 主窗口默认展示最新 10 条，更多记录默认按每 50 条分组；两个展示条数都可在偏好设置中调整。
- 历史分组使用独立透明 preview 窗口，不会撑宽主窗口。
- 支持单条历史详情、分组 hover 详情、独立大图查看器、图片缩略图、颜色代码 swatch、常用表情放大展示和文件详情。图片查看器内可直接复制（`⌘C` / `Ctrl+C`，Shift 跳过自动粘贴）或另存为 PNG（`⌘S` / `Ctrl+S`，原生保存对话框）。
- 文件列表会对过长文件名做中间省略并保留扩展名；文件详情会显示完整绝对路径和完整文件名。
- 文本详情显示字符数、行数和 UTF-8 大小，方便判断长度是否超限；敏感内容未揭示时不显示统计。超过 64 KiB 的文本先显示开头片段，点击「显示全部」后完整展示，复制始终得到完整内容。
- 文件详情支持「复制路径」：单文件复制绝对路径，多文件按行分隔，粘贴得到的是路径文本而不是文件。它与选中条目一样遵循自动粘贴设置，按住 Shift 点击只复制不粘贴。
- 支持搜索、方向键选择、回车复制、`Esc` 收起窗口；搜索、键盘和鼠标导航使用统一激活目标。中日文输入法选词时，按键交给输入法处理。
- 输入关键词后，主列表、分组预览和详情正文会高亮全部命中片段（不区分大小写），`type:` / `is:pinned` 筛选前缀不参与高亮。高亮不改变行高；被省略号截掉的部分不标记；敏感内容未揭示时只会高亮遮罩串本身。
- 点击搜索框左侧的放大镜，按类型筛选或切换「仅看置顶」。可叠加关键词，如 `type:files is:pinned 合同`。点击右侧 × 清除搜索和筛选，保留历史记录。
- 启用自动粘贴后，在主列表或分组按住 Shift 单击，或按 `Shift+Enter`，本次只复制。复制、删除、清除失败时会显示提示。若系统拒绝自动粘贴，下次打开主窗口会提示手动粘贴。
- 支持偏好设置：登录时启动、界面语言、外观主题、菜单栏图标样式、自动粘贴、最大历史条数、主界面/历史分组展示条数、复制项序号显示、主界面 Logo 显示和保存类型。
- 在「偏好设置 → 行为」手动检查更新，或开启默认关闭的每日自动检查。发现新版本时可以打开 GitHub Releases 下载页。
- 「偏好设置 → 行为」底部提供只读的「快捷键」速查，按全局、主窗口和其它窗口列出已支持的按键；平台相关按键按当前系统显示符号。在设置搜索中按名称或键位（如 `Shift+Enter`、`⌘F`、`Ctrl+F`）可直接跳到该分组。
- 支持中文、英文和日文界面，语言可选择跟随系统；`zh` locale 显示中文，`ja` locale 显示日文，其它未支持语言显示英文。`mclip-cli` 的命令名、帮助和输出仍以英文为准。

### 安装使用

从 [GitHub 最新公开 Release](https://github.com/bells/mclip/releases/latest) 下载对应系统的安装包。

- macOS：下载 `.dmg`，把其中的应用拖到“应用程序”后打开。v1.0.0 的应用为 `MClip.app`，早期版本为 `mclip.app`。
- Windows：下载 `.msi` 或 `.exe` 安装包，按安装向导完成安装。
- Linux x86_64 预览版：下载 `.deb` 或 `.AppImage`。托盘、全局快捷键、自动粘贴、来源应用识别和面板定位可能随 X11/XWayland/Wayland 会话独立降级，当前不提供 Linux ARM64 包。

安装后，`MClip` 会在系统托盘或菜单栏运行。可以点击托盘图标，也可以使用 `CommandOrControl+Shift+V` 打开主窗口。

Linux 的托盘点击行为由桌面环境决定；可从托盘菜单选择“打开 MClip”，通过居中的后备位置打开主窗口。当前 AppIndicator 后端不提供点击事件或图标位置。

图标采用低饱和赭红色“枫叶 + m”。偏好设置保留彩色枫叶、单色枫叶和记事本三种菜单栏/托盘样式，默认单色枫叶；已有选择继续生效。历史演示素材保留其原版本图标。

macOS 上，系统支持时可以按住 `Command` 拖动菜单栏里的 MClip 图标到更靠右的位置；MClip 会使用系统位置保存机制，后续启动时尽量恢复该位置。Windows 托盘排序由系统和用户设置控制，应用本身不能强制固定到最右侧。

### macOS 自动粘贴权限

自动粘贴会向系统发送 `Command+V`，macOS 会把它归到“辅助功能”权限。安装到“应用程序”的 `MClip.app` 和 `pnpm run tauri:dev` 启动的开发版是两个不同的授权对象；开发版可用不代表安装版已经被授权。

如果自动粘贴没有反应，请打开 MClip 的“偏好设置 > 行为”，点击“打开辅助功能设置”，然后在“系统设置 > 隐私与安全性 > 辅助功能”中允许 `MClip.app`。若升级后仍显示未授权，可移除列表里的旧条目并重新加入当前安装的应用。

### AI Agent 与 CLI

CLI 提供本地历史访问、Agent 模式和受控操作能力，方便 Codex、Claude Code、Cursor、Cline 等工具通过命令读取最近剪贴板上下文，或把重要输出写入 MClip 历史。开发环境中可以这样调用：

```bash
pnpm run cli -- agent --last 5 --json
pnpm run cli -- --version
pnpm run cli -- list --limit 5 --json
pnpm run cli -- get --index 1 --raw
pnpm run cli -- get --index 1 --json --reveal-secrets
pnpm run cli -- search "panic" --json
pnpm run cli -- context --last 3 --format markdown
pnpm run cli -- add "note from agent"
pnpm run cli -- copy --index 1
printf '%s' 'pipeline clipboard text' | pnpm run cli -- copy
printf '%s' '{"ok":true}' | pnpm run cli -- transform json-prettify
pnpm run cli -- transform url-component-encode --text "docs/mclip quick actions"
pnpm run cli -- delete --id h_xxx
pnpm run cli -- pin --id h_xxx
pnpm run cli -- list --pinned --json
pnpm run cli -- list --json --with-meta
pnpm run cli -- unpin --index 1
pnpm run cli -- clear --yes --keep-pinned
pnpm run cli -- clear --yes
```

从 v1.0.0 起，CLI 默认与桌面应用共用本机的 SQLite 历史。可以用 `--history-path` 或 `MCLIP_HISTORY_PATH` 显式读取 JSON 文件。

```bash
pnpm run cli -- --history-path /path/to/history.json list --json
```

偏好设置的“Agent CLI”页会运行固定安装路径下的 `mclip-cli --version`，显示已安装版本和当前桌面版对应的目标版本，并区分未安装、可升级、版本未知、当前版本和较新版本。未安装时可以安装，旧版或无法识别版本的 legacy CLI 可以升级，当前版本可以重新安装；较新版本不会被自动降级。macOS 默认安装到 `~/.local/bin/mclip-cli`，Windows 默认安装到 `%LOCALAPPDATA%\mclip\bin\mclip-cli.exe`（缺少 `LOCALAPPDATA` 时回退到用户目录）；不会使用 `sudo`、修改 shell profile 或写系统级安装目录。

也可以直接从命令行安装：

```bash
curl -fsSL https://www.mclip.cn/install.sh | sh
```

Windows CLI 用户请在 Git Bash（或兼容的 POSIX shell）中执行该命令；桌面应用仍应使用 GitHub Releases 提供的 `.msi` 或 `.exe` 安装包。

`list --json --with-meta` 输出 `{ meta: { pinnedCount, maxPinnedItems }, data }`，计数基于筛选前完整历史；不加 `--with-meta` 仍返回数组。`--index` 指完整 CLI 列表（包含置顶），与 GUI 普通项序号不同。pin/unpin 读取所选历史同目录的 `settings.json`，缺失用默认上限，损坏时报错。

v1.0.0 支持 `mclip-cli get --latest --kind text --raw` 和托盘「暂停记录／继续记录」。桌面搜索支持前缀 `type:text`、`type:image`、`type:files`、`is:pinned`。指定 `--history-path` 或 `MCLIP_HISTORY_PATH` 时只读写该 JSON 文件。默认搜索排除已分类敏感正文，显式 `--reveal-secrets` 或 `--raw` 允许本次本地原文匹配。候选验收和恢复流程见 [OpenSpec](openspec/changes/prepare-v1-0-0-release/verification.md)。

当前 CLI 不启动桌面 UI。`--help`/`help` 输出帮助，`--version`、`-V` 和 `version` 输出与 MClip 产品 Release 一致的版本号，且这些信息命令不会读取历史文件。`agent` 会输出一个面向 AI Agent 的聚合包，包含最近历史、可用命令能力表和安全边界，默认 Markdown，也支持 `--json`；`list/search/context/agent --pinned` 只返回置顶记录；`pin` 和 `unpin` 使用稳定 ID 或当前快照的一位起始序号；`clear --yes` 仍清除全部历史并报告其中的置顶条数，`clear --yes --keep-pinned` 只清除普通历史。`add` 会把文本写入历史但不覆盖当前系统剪贴板；`copy --index|--id` 保留原有选择语义，`copy --stdin` 或隐式管道会把唯一的 UTF-8 输入写入系统剪贴板但不直接修改历史。`transform <action>` 支持 JSON 格式化/压缩、RFC 4648 Base64 和 URL component 编解码，成功 stdout 只包含结果，不读历史也不写剪贴板。桌面文本详情使用相同 Rust 变换服务，在独立结果窗口中预览；复制结果走普通剪贴板监听，替换原记录则必须确认并保留稳定 ID 与置顶状态。输入上限为 1 MiB，输出上限为 4 MiB。偏好设置会下载与当前桌面版本完全一致的 GitHub Release 资产；公开安装脚本默认下载最新公开 Release，也可通过 `MCLIP_VERSION` 固定版本。两条预构建安装路径都会先验证同 Release 的 SHA-256 资产，校验失败时保留旧 CLI。只有预构建二进制不存在时，公开脚本才回退到本地或源码构建并要求 Rust/Cargo 和 Git。

CLI 会在 `list`、`get`、`search`、`context` 和 `agent` 的 Text、Markdown、JSON 输出中默认遮罩已分类的敏感文本。`--raw` 和 `--reveal-secrets` 只为当前命令显式显示本地原文；`copy` 仍把用户选中的原始内容写回剪贴板，但不会在操作结果中回显。检测是有界的高置信度启发式规则，可能误报或漏报，不能替代凭证管理。

### Windows 注意事项

Windows 安装包当前未配置代码签名，所以 Windows SmartScreen 可能提示“未知发布者”。如果你信任该 Release，可以在提示里选择继续安装。

Windows 版本使用 WebView2 运行界面。安装器会在需要时通过 WebView2 bootstrapper 静默安装或更新运行时，因此首次安装可能需要联网。

### macOS 首次打开提示“已损坏”

当前 macOS 包使用 ad-hoc 签名，没有 Apple Developer ID 公证。通过浏览器下载的应用可能会被 macOS 标记为隔离文件，并提示：

> “MClip.app” 已损坏，无法打开

如果你信任该 Release，先把 `MClip.app` 拖到“应用程序”，再执行：

```bash
xattr -dr com.apple.quarantine /Applications/MClip.app
```

早期版本请使用安装包里的实际应用名 `mclip.app`。执行后重新打开应用。

### 数据与隐私

MClip 继续使用本机的 `com.watson.mclip` 应用配置目录：

- `history-v1/history.sqlite3` 保存剪贴板历史。
- `history-v1/history-assets/images/` 保存图片历史生成的 PNG 资源。
- `settings.json` 保存偏好设置。

v1.0.0 首次访问默认历史时会导入旧版 `history.json` 和可用的图片，保留原文件、记录 ID 和置顶状态。如果降级时需要带走升级后新增的记录，可先运行 `mclip-cli export-v02 --directory PATH`，其中 `PATH` 应是尚不存在的目录。完整步骤见 [升级与回退记录](openspec/changes/prepare-v1-0-0-release/verification.md#数据升级和回退)。

应用本身不会上传剪贴板内容。手动检查更新、启用每日自动检查后的定时查询，以及下载 CLI 均可能访问 GitHub。Windows 安装器仅在缺少 WebView2 运行时时可能联网下载运行时组件。

应用提供本地敏感内容分类、默认遮罩和可配置的来源应用排除。遮罩应用于界面与默认 CLI 输出，历史库仍在本机以明文保存原始文本，以保证复制内容逐字节一致。检测只覆盖一组版本化的高置信度模式，可能误报或漏报；来源应用识别同样是 best-effort，macOS 使用 bundle ID、Windows 使用可执行文件名、X11 使用 `WM_CLASS`，纯 Wayland 当前不可用。不要把这些能力当成密码管理器、DLP 或泄露防护保证。

### 本地开发

环境要求：

- Node.js 24.x
- Corepack（Node.js 24 内置）
- Rust stable
- macOS：Xcode Command Line Tools
- Windows：Visual Studio Build Tools 和 WebView2 Runtime

常用命令：

```bash
corepack enable
pnpm install --frozen-lockfile
pnpm run tauri:dev
pnpm run check
pnpm run tauri:build
pnpm run cli -- list --limit 5 --json
pnpm run cli:test
pnpm run cli:build
pnpm run cli:install
pnpm run site:dev
pnpm run site:test
pnpm run site:build
```

`pnpm run check` 会执行前端构建、Rust 格式检查、Rust 单元测试、Rust 编译检查和 clippy。根目录前端契约测试需另跑 `node --test tests/*.test.mjs`；发布前还应运行 `pnpm run site:test`、`pnpm run site:build` 和 `git diff --check`，并按 OpenSpec 清单完成原生及资产验收。

在 macOS 上使用 [cargo-xwin](https://github.com/rust-cross/cargo-xwin) 配置 Windows SDK/UCRT 后再做交叉编译检查，避免普通 `cargo check --target` 因缺少 `assert.h` 等 Windows 头文件而失败。首次准备：

```bash
brew install llvm
uv tool install cargo-xwin
rustup target add x86_64-pc-windows-msvc
```

没有 uv 时，可改用 `cargo install --locked cargo-xwin`。确保 LLVM 的 `bin` 目录在当前 PATH 中，例如 `export PATH="$(brew --prefix llvm)/bin:$PATH"`。cargo-xwin 首次运行会按微软许可下载并缓存 SDK/UCRT；需要时可使用本地代理。

然后运行 Windows x64 全目标检查；它验证条件编译、Windows API 和依赖兼容性，不能替代 Windows 运行和安装测试：

```bash
XWIN_ARCH=x86_64 cargo xwin check --locked --manifest-path src-tauri/Cargo.toml --target x86_64-pc-windows-msvc --all-targets
```

官网位于 `site/`，使用 Astro 生成静态页面。`pnpm run site:dev` 用于本地预览官网，`pnpm run site:build` 会输出到 `site/dist/`。

Vercel 部署时，根路径 `/` 直接渲染英文官网，不经过跳转；中文和日文继续使用 `/zh/`、`/ja/` 前缀。旧的 `/en/` 和 `/en/changelog/` 由 `site/vercel.json` 在边缘层永久重定向到 `/` 和 `/changelog/`，既有的英文链接不会失效。

### 发布

GitHub Actions 在推送 `refs/tags/v*` 时构建三平台安装包，以及各支持架构的 `mclip-cli` 和 `.sha256`。工作流会从同一 Draft 回读并验证 CLI 校验和及版本，同时检查 Linux 预览包。发布负责人复核资产后再公开 Draft。

创建新标签前同步根 `package.json`、`site/package.json`、Cargo manifest/lock 和前端版本回退值。官网结构化版本直接读取 `site/package.json`。提交前运行 `pnpm run site:test`、`pnpm run site:build` 和根目录契约测试。

对于尚未创建的版本标签，从已验证的发布提交创建标签，推送完整的 `refs/tags/<tag>`，避免与同名分支混淆。用以下命令核对当前 v1.0.0 标签、公开版本和发布资产。

```bash
git ls-remote origin refs/tags/v1.0.0
gh release view v1.0.0 --repo bells/mclip --json isDraft,assets
gh release view --repo bells/mclip --json tagName,publishedAt
```

v1.0.0 的 12 个公开资产及流水线见 [发布记录](openspec/changes/prepare-v1-0-0-release/verification.md#正式发布流水线)。后续版本公开后，核对文件名，再更新官网 `site/src/releases.ts` 的 `publicReleaseVersion`。

### 当前限制

- macOS 剪贴板监听仍使用轮询，但只轮询 `NSPasteboard.changeCount`，检测到变化后才读取完整剪贴板内容。
- macOS 未做 Developer ID 签名和 notarization。
- Windows 未做代码签名，可能触发 SmartScreen。
- 当前没有云同步，历史只保存在本机。

### 开源协议

MClip 的自有源代码及配套文档采用 [MIT 许可证](LICENSE)。第三方组件适用各自的许可证。MClip 的名称、品牌标志和宣传素材的相关权利由各自权利人保留。

## English

### Overview

`MClip` is a tray-first clipboard history app for everyday desktop copying. It is designed to open quickly, stay compact, search local history, and restore previous clipboard items without taking over the screen.

[MClip v1.0.0](https://github.com/bells/mclip/releases/tag/v1.0.0) was released on December 13, 2026. [Website](https://www.mclip.cn/) · [Download](https://www.mclip.cn/#install). See [PRODUCT.md](PRODUCT.md), [AGENTS.md](AGENTS.md), and the [OpenSpec index](openspec/README.md) for product behavior, development guidance, and release status.

![MClip v1.0.0 filtering text and previewing sample JSON](site/public/screenshots/mclip-v1.0.0-en.png)

### What's new in v1.0.0

- The desktop app is now displayed as MClip.
- The desktop app and CLI share SQLite history. In Preferences → History, set the ordinary retention limit from 10 to 5,000 items. The default is 200, with pins counted separately.
- Search by short Chinese terms or partial identifiers and narrow results with `type:text`, `type:image`, `type:files`, and `is:pinned`. Older entries load by page, and the desktop app and CLI can write to the same local history concurrently.
- Pause or resume capture from the tray, or pick a timed pause of 5, 15, or 30 minutes that resumes on its own. The pause state and its deadline survive a restart, and resuming never records what was copied while paused. You can still search and copy existing items while paused.
- Set or reset the global shortcut in Preferences → Behavior. Check for updates manually or opt in to daily checks.
- The app and tray have a new maple icon with existing tray icon choices preserved. On macOS, left-click the menu bar icon to toggle the window and right-click to open the native menu.
- Use `mclip-cli get --latest --kind text --raw` to read the latest text item in its original form. The installer verifies SHA-256 for prebuilt CLI downloads.

[Full changelog](https://www.mclip.cn/changelog/) · [v1.0.0 verification and recovery](openspec/changes/prepare-v1-0-0-release/verification.md)

### Features

- Runs from the tray or menu bar.
- Toggle the main window with `CommandOrControl+Shift+V` by default. Change or reset the shortcut in Preferences → Behavior.
- Saves text, image, and file clipboard history. File history is restored as a system file list, so files can be pasted again as files.
- Keeps history locally, deduplicates repeated content, and moves reused items to the top.
- Pins frequently reused text, images, or files ahead of ordinary history. Pins do not consume main/archive counts and are protected from automatic retention; the admission limit defaults to 10 and is configurable from 5 to 20. Lowering it preserves existing pins. Pin icons replace pinned row numbers; ordinary rows start at 1. Outside text input, digits 1–9/0 select the first ten ordinary rows.
- Shows the latest 10 items in the main window by default, with older items grouped by 50 by default; both display counts are configurable in Preferences.
- Uses a separate transparent preview window for grouped history, so the main window stays compact.
- Supports item details, grouped hover details, a dedicated image viewer, image thumbnails, color-code swatches, common emoji display, and file details. Inside the image viewer, copy (`⌘C` / `Ctrl+C`, Shift skips Auto Paste) or save as PNG (`⌘S` / `Ctrl+S`, native save dialog) without leaving it.
- Long file names are middle-ellipsized in lists to preserve extensions, while file details show the full absolute path and full file name.
- Text details show character count, line count, and UTF-8 size so you can check a length limit at a glance; statistics stay hidden while a sensitive item is masked. Text over 64 KiB renders a leading fragment first, with Show all to expand; copying always yields the full text.
- File details offer Copy path: one absolute path for a single file, or one path per line for several, so pasting yields path text rather than files. It follows the Auto Paste setting like a normal selection, and Shift-click copies without pasting.
- Supports search, arrow-key selection, Enter-to-copy, and Escape-to-hide, with one active target shared by search, keyboard, and pointer navigation. During IME composition, candidate selection keys stay with the input method.
- With a keyword entered, every match is highlighted in the main list, the group preview, and the detail body (case-insensitive). The `type:` and `is:pinned` filter prefixes are not highlighted. Highlighting never changes row height, ellipsized parts are not marked, and a masked sensitive item only ever highlights the mask itself.
- Click the magnifier to filter by type or toggle Pinned only. Combine filters with keywords, for example `type:files is:pinned contract`. Click × to clear the search and filters without deleting history.
- With Auto Paste enabled, Shift-click or press `Shift+Enter` in either list to copy just this once without pasting. Copy, delete, and clear failures show a message. If the system rejects auto-paste while the window is hidden, a reminder to paste manually appears when you reopen it.
- Preferences include launch at login, display language, appearance theme, menu bar icon style, auto paste, maximum history count, main/group display counts, row number visibility, main-window logo visibility, and enabled content types.
- **Preferences → Behavior** offers manual update checks and optional daily background checks. Automatic checks are off by default. When a new version is found, you can open the GitHub Releases download page.
- The bottom of **Preferences → Behavior** is a read-only Shortcuts reference listing the supported keys for the global shortcut, the main window, and other windows, with platform symbols where applicable. Settings search jumps to the group by name or by key, for example `Shift+Enter`, `⌘F`, or `Ctrl+F`.
- Supports Chinese, English, and Japanese UI. Follow System resolves `zh` locales to Chinese, `ja` locales to Japanese, and unsupported locales to English. `mclip-cli` command names, help, and output remain English-first.

### Installation

Download the installer for your platform from the [latest public GitHub Release](https://github.com/bells/mclip/releases/latest).

- macOS: download the `.dmg` and drag the app into Applications. The v1.0.0 bundle is `MClip.app`. Earlier versions use `mclip.app`.
- Windows: download the `.msi` or `.exe` installer and follow the setup wizard.
- Linux x86_64 preview: download the `.deb` or `.AppImage`. Tray, global-shortcut, auto-paste, source-identity, and panel-positioning behavior can degrade independently across X11, XWayland, and Wayland sessions. Linux ARM64 packages are not provided.

After installation, `MClip` runs in the system tray or menu bar. Click the tray icon or press `CommandOrControl+Shift+V` to open the main window.

On Linux, tray click behavior depends on the desktop environment. Choose **Open MClip** from the tray menu to show the main window using its centered fallback placement; the current AppIndicator backend does not provide click events or icon geometry.

The icon uses a muted russet maple leaf with a lowercase m. Preferences retains Color Maple, Monochrome Maple, and Notebook tray styles, with Monochrome Maple as the default; existing choices remain valid. Historical demos retain their original version's icon.

On macOS, when the system allows it, hold `Command` and drag the MClip menu bar icon closer to the right side; MClip uses the system status-item position restore mechanism on later launches. On Windows, tray ordering is controlled by the system and user settings, so the app cannot force a rightmost position.

### macOS Auto Paste Permission

Auto Paste sends `Command+V` through the system, so macOS protects it with Accessibility permission. The `MClip.app` installed from a GitHub Release and the dev app launched by `pnpm run tauri:dev` are authorized separately; a working dev build does not mean the installed app is already trusted.

If Auto Paste does not react, open `Preferences > Behavior` in MClip, click `Open Accessibility`, then allow `MClip.app` in `System Settings > Privacy & Security > Accessibility`. If the app still needs permission after upgrading, remove the old entry and add the app you installed.

### AI Agent And CLI

The CLI provides local history access, Agent Mode, and controlled actions so tools such as Codex, Claude Code, Cursor, and Cline can read recent clipboard context or write important output back into MClip history. In development, run:

```bash
pnpm run cli -- agent --last 5 --json
pnpm run cli -- --version
pnpm run cli -- list --limit 5 --json
pnpm run cli -- get --index 1 --raw
pnpm run cli -- get --index 1 --json --reveal-secrets
pnpm run cli -- search "panic" --json
pnpm run cli -- context --last 3 --format markdown
pnpm run cli -- add "note from agent"
pnpm run cli -- copy --index 1
printf '%s' 'pipeline clipboard text' | pnpm run cli -- copy
printf '%s' '{"ok":true}' | pnpm run cli -- transform json-prettify
pnpm run cli -- transform url-component-encode --text "docs/mclip quick actions"
pnpm run cli -- delete --id h_xxx
pnpm run cli -- pin --id h_xxx
pnpm run cli -- list --pinned --json
pnpm run cli -- list --json --with-meta
pnpm run cli -- unpin --index 1
pnpm run cli -- clear --yes --keep-pinned
pnpm run cli -- clear --yes
```

Starting with v1.0.0, the CLI reads the same local SQLite history as the desktop app by default. To read a JSON file directly, use `--history-path` or `MCLIP_HISTORY_PATH`.

```bash
pnpm run cli -- --history-path /path/to/history.json list --json
```

The Agent CLI tab in Preferences probes `mclip-cli --version` at the fixed user-level install path, shows the installed and desktop-target versions, and distinguishes missing, outdated, unknown legacy, current, and newer CLIs. It offers Install, Upgrade, or Reinstall as appropriate and never downgrades a newer CLI automatically. The default path is `~/.local/bin/mclip-cli` on macOS and `%LOCALAPPDATA%\mclip\bin\mclip-cli.exe` on Windows (falling back to the user profile when `LOCALAPPDATA` is unavailable). It does not use `sudo`, edit shell profiles, or write to system-wide directories.

You can also install directly from the terminal:

```bash
curl -fsSL https://www.mclip.cn/install.sh | sh
```

Windows CLI users should run this command from Git Bash or another POSIX-compatible shell. The desktop app should still be installed from the `.msi` or `.exe` asset on GitHub Releases.

`list --json --with-meta` returns `{ meta: { pinnedCount, maxPinnedItems }, data }`, counting pins before filtering. Without `--with-meta`, JSON remains an array. CLI `--index` includes pins, unlike ordinary GUI row numbers. Pin/unpin read `settings.json` beside the selected history file, use defaults when missing, and fail safely when it is invalid.

v1.0.0 supports `mclip-cli get --latest --kind text --raw` and Pause capture / Resume capture in the tray. Desktop search accepts `type:text`, `type:image`, `type:files`, and `is:pinned` prefixes. `--history-path` and `MCLIP_HISTORY_PATH` target an explicit JSON file. Standard search excludes classified secret bodies. Use `--reveal-secrets` or `--raw` to explicitly match plaintext for one invocation. See the [OpenSpec candidate and recovery record](openspec/changes/prepare-v1-0-0-release/verification.md).

The current CLI does not start the desktop UI. `--help`/`help` prints help, and `--version`, `-V`, and `version` print the shared MClip product Release version without reading the history file. `agent` emits an AI-agent-ready bundle with recent history, command capabilities, and safety boundaries; it defaults to Markdown and supports `--json`. `list/search/context/agent --pinned` returns only pins; `pin` and `unpin` use a stable ID or a one-based index from the current snapshot. `clear --yes` still clears everything and reports the pinned count, while `clear --yes --keep-pinned` removes only ordinary history. `add` writes text into history without replacing the current system clipboard. `copy --index|--id` preserves selector behavior, while `copy --stdin` or implicit piped stdin writes the sole UTF-8 input to the system clipboard without directly mutating history. `transform <action>` provides JSON prettify/minify, RFC 4648 Base64, and URL-component encode/decode; successful stdout is content-only, and the command reads no history and writes no clipboard. Desktop text details use the same Rust service in an independent result window: Copy follows the normal watcher, while Replace requires confirmation and preserves the stable ID and pin state. Input is limited to 1 MiB and output to 4 MiB. Preferences downloads the GitHub Release asset for the exact desktop version; the public installer defaults to the latest published Release and accepts `MCLIP_VERSION` for a pinned install. Both prebuilt paths verify the companion SHA-256 asset before replacement and preserve the previous CLI on failure. The public script falls back to local/source builds only when a prebuilt binary is missing, so Rust/Cargo and Git are not required for the normal path.

The CLI masks classified sensitive text by default in Text, Markdown, and JSON output from `list`, `get`, `search`, `context`, and `agent`. `--raw` and `--reveal-secrets` explicitly reveal local plaintext for that invocation only. `copy` still writes the exact selected content to the clipboard without echoing it in the action result. Detection is a bounded, high-confidence heuristic and can produce false positives or false negatives; it is not a credential manager.

### Windows Notes

The Windows installer is currently unsigned, so Windows SmartScreen may warn about an unknown publisher. Continue only if you trust the release.

The Windows app uses WebView2 for its UI. The installer is configured to run the WebView2 bootstrapper silently when the runtime is missing or needs an update, so first-time installation may require an internet connection.

### macOS “App Is Damaged” Warning

The macOS build currently uses ad-hoc signing and is not notarized with an Apple Developer ID. Apps downloaded from a browser may be quarantined by macOS and shown as damaged.

If you trust the release, drag `MClip.app` into Applications, then run:

```bash
xattr -dr com.apple.quarantine /Applications/MClip.app
```

For an earlier release, use its actual bundle name, `mclip.app`, in the command. Open the app again after removing the quarantine attribute.

### Data And Privacy

MClip stores history and settings in the existing local `com.watson.mclip` app configuration directory:

- `history-v1/history.sqlite3` stores clipboard history.
- `history-v1/history-assets/images/` stores PNG assets generated for image history.
- `settings.json` stores preferences.

On first access, v1.0.0 imports the old `history.json` and available images, preserving the original files, entry IDs, and pins. To bring entries created after the upgrade back to an older version, first run `mclip-cli export-v02 --directory PATH` with a directory that does not yet exist. See the [upgrade and rollback record](openspec/changes/prepare-v1-0-0-release/verification.md#数据升级和回退) for the full procedure.

The app does not upload clipboard contents. Manual update checks, opt-in daily update checks, and CLI downloads may contact GitHub. On Windows, the installer may access the network only to download WebView2 when the runtime is missing.

Privacy controls include local sensitive-text classification, masked presentation, and configurable source-application exclusions. Masking applies to the UI and default CLI output. The local history store retains original text in plaintext so explicit copy stays byte-exact. The versioned detector intentionally covers only a small high-confidence set and can miss secrets or mask ordinary text. Source identity is also best-effort: macOS uses a bundle ID, Windows a normalized executable name, and X11 `WM_CLASS`; pure Wayland source exclusion is currently unavailable. These controls are not a password manager, DLP system, or breach-prevention guarantee.

### Development

Requirements:

- Node.js 24.x
- Corepack (bundled with Node.js 24)
- Rust stable
- macOS: Xcode Command Line Tools
- Windows: Visual Studio Build Tools and WebView2 Runtime

Common commands:

```bash
corepack enable
pnpm install --frozen-lockfile
pnpm run tauri:dev
pnpm run check
pnpm run tauri:build
pnpm run cli -- list --limit 5 --json
pnpm run cli:test
pnpm run cli:build
pnpm run cli:install
pnpm run site:dev
pnpm run site:test
pnpm run site:build
```

`pnpm run check` runs the frontend build, Rust formatting check, Rust tests, Rust compile check, and clippy. Run root frontend contract tests separately with `node --test tests/*.test.mjs`. Before release, also run `pnpm run site:test`, `pnpm run site:build`, and `git diff --check`, and complete the native and asset verification in the OpenSpec checklist.

On macOS, use [cargo-xwin](https://github.com/rust-cross/cargo-xwin) to supply the Windows SDK/UCRT. Plain `cargo check --target` can otherwise fail on missing Windows headers such as `assert.h`. One-time setup:

```bash
brew install llvm
uv tool install cargo-xwin
rustup target add x86_64-pc-windows-msvc
```

Without uv, use `cargo install --locked cargo-xwin` instead. Ensure LLVM binaries are on the current PATH, for example with `export PATH="$(brew --prefix llvm)/bin:$PATH"`. On first use, cargo-xwin downloads and caches the SDK/UCRT under Microsoft's license; configure your network proxy if needed.

Then check all Windows x64 targets. This verifies conditional compilation, Windows APIs and dependency compatibility; it does not replace Windows runtime and installer testing:

```bash
XWIN_ARCH=x86_64 cargo xwin check --locked --manifest-path src-tauri/Cargo.toml --target x86_64-pc-windows-msvc --all-targets
```

The product site lives in `site/` and uses Astro to generate static pages. Use `pnpm run site:dev` to preview it locally and `pnpm run site:build` to write `site/dist/`.

On Vercel, the root path `/` renders the English site directly without a redirect. Chinese and Japanese keep the `/zh/` and `/ja/` prefixes. `site/vercel.json` permanently redirects the previous `/en/` and `/en/changelog/` routes to `/` and `/changelog/`, so existing English links keep working.

### Release

Pushing a `refs/tags/v*` tag builds desktop installers and supported `mclip-cli` binaries with SHA-256 companions. The workflow downloads the CLI assets from the same GitHub draft to check checksums and versions, and confirms that the Linux preview packages are present. The release owner reviews the draft before publishing.

Before creating a tag, align the root and site packages, Cargo manifest and lockfile, and the frontend fallback version. Website structured data reads `site/package.json` directly. Run `pnpm run site:test`, `pnpm run site:build`, and the root contract tests before tagging.

For a new version, create the tag from the verified release commit and push the full `refs/tags/<tag>` ref to avoid ambiguity with a same-named branch. These commands inspect the current v1.0.0 tag, published assets, and latest public release.

```bash
git ls-remote origin refs/tags/v1.0.0
gh release view v1.0.0 --repo bells/mclip --json isDraft,assets
gh release view --repo bells/mclip --json tagName,publishedAt
```

See the [release record](openspec/changes/prepare-v1-0-0-release/verification.md#正式发布流水线) for the 12 public v1.0.0 assets and workflow results. For future releases, check the published filenames before updating `publicReleaseVersion` in `site/src/releases.ts`.

### Known Limitations

- macOS clipboard watching still uses polling, but it only polls `NSPasteboard.changeCount` and reads full clipboard contents after a detected change.
- macOS builds are not Developer ID signed or notarized.
- Windows builds are unsigned and may trigger SmartScreen.
- There is no cloud sync. History stays on the local machine.

### License

MClip’s own source code and accompanying documentation are licensed under the [MIT License](LICENSE). Third-party components are subject to their own licenses. Rights to the MClip name, logos, and promotional materials are reserved by their respective rights holders.
