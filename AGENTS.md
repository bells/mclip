# AGENTS.md

## 项目定位

MClip 是一个跨平台剪贴板历史工具，面向 macOS 和 Windows，并已有待原生桌面验证的 Linux x86_64 预览实现。它是托盘优先的桌面小工具，不是常驻大窗口应用。Linux 的实现范围、会话能力和验收边界见 `docs/linux-support.md`。

技术栈：

- 前端：React 19、TypeScript、Vite、Tailwind CSS 4
- 桌面壳：Tauri 2
- 后端：Rust
- 官网：Astro 6，目录 `site/`
- 打包发布：GitHub Actions + `tauri-apps/tauri-action`

当前源码与 [公开版 v1.0.0](https://github.com/bells/mclip/releases/tag/v1.0.0) 一致（2026-12-13 发布）。根目录 `package.json` 是应用版本来源，Tauri 通过 `"version": "../package.json"` 读取。Cargo、官网 package 和前端版本回退值需同步；官网结构化版本直接读取 `site/package.json`。v1.0.0 的发布和原生验收分别记录在 [验收文档](openspec/changes/prepare-v1-0-0-release/verification.md)。

## 文档与代码上下文

- `PRODUCT.md` 描述当前产品行为与支持边界，`README.md` 提供中英文使用和开发说明，本文维护实现约束与代码地图。
- `memory.md` 保存决策理由、用户偏好和历史故障。记忆中的日期和证据范围必须保留；当前事实冲突时先核实代码、配置和验证记录，再修正文档。
- `openspec/project.md` 提供架构上下文，`openspec/config.yaml` 向新产物注入项目约定；规格、change 和验收状态入口见 `openspec/README.md`。
- `openspec/specs/` 是已同步的规格基线，并非当前全部实现目录。未归档 change 可能已经实现，也可能仍缺实现或原生证据；严格校验、清单完成、规格同步、归档和发布是不同状态。
- 已配置 CodeGraph 时，优先用 `codegraph_explore` 理解相关调用链，用 `codegraph_node` 查看具体符号或结构。图中的调用和测试关联是辅助证据；缺少关联不等于没有测试，结构查询不能替代编译或原生验证。索引缺失或标记过期时回到相关文件核实。

适用 skill：

- `frontend-design`：改主窗口、preview、关于窗口、偏好设置或官网展示时使用。应用界面应保持桌面工具的紧凑、清晰、可快速扫描；官网应以真实产品工作流为主，不用无关装饰替代产品。
- `tauri-v2`：改 Tauri 2 配置、窗口、权限、Rust 命令、插件、打包配置或跨平台桌面行为时使用。

## 核心体验

- 托盘或菜单栏常驻，点击托盘图标显示或隐藏主窗口。右键菜单提供暂停或继续记录、偏好设置与退出；语言保存后更新已有菜单项，不重建 status item。「暂停记录」仍是一键无限期暂停；macOS 与 Windows 另有「定时暂停」子菜单（5 / 15 / 30 分钟），Linux 以 `cfg` 构建为同级平铺项，不做运行期探测。定时暂停到期走与手动恢复相同的路径（写状态、采样基线、递增 generation），恢复瞬间剪贴板已有内容不入库；手动「继续记录」清除截止时间，重新选择时长覆盖截止时间。
- 定时暂停的主路径是 `CaptureResumeTimer`（`tauri::async_runtime` + `tokio::time::sleep`），因为 Windows 的事件驱动监听没有周期触发点；macOS / Linux 的 500ms 轮询在 `check_clipboard` 取票据前调用同一个 `expire_timed_capture_pause` 兜底。截止时间以 wall clock 持久化在 `capture-state.json` 的 `resumeAt`，启动时已过期按运行态启动并以 `prime` 建立基线，未过期则继续暂停并重建定时器。托盘主项在定时暂停期间显示「继续记录（N 分钟后自动恢复）」，macOS 打开菜单前刷新标签，其它平台每分钟刷新；主窗口 footer 显示按显示语言格式化的「将于 HH:MM 自动恢复」，不引入前端倒计时。
- macOS 左键释放切换主窗口，右键释放临时给 `NSStatusItem` 绑定菜单，由 AppKit 在状态栏图标下方展示，关闭后解除绑定。Windows 保留原生右键菜单；Linux AppIndicator 不发送点击事件或图标位置，菜单额外提供“打开 MClip”，使用居中后备位置且不依赖快捷键。
- macOS 菜单栏图标设置稳定 `NSStatusItem.autosaveName`，用于恢复用户拖动后的菜单栏位置；不要承诺可强制最右排序。
- macOS 的浅色菜单栏图标必须设置为原生 Template Image，让系统根据菜单栏/壁纸/深浅色状态自动着色。
- 当前品牌图标为低饱和赭红色枫叶与小写 m；`appIcon`、`light`、`m` 分别对应彩色枫叶、单色枫叶、原有记事本。默认仍是 `light`。规范源为 `src-tauri/icons/source/maple-app.png`，用 `pnpm run icons:generate-maple` 重建桌面/单色/对比度及官网静态资源，不能近似重画已选轮廓；记事本源和衍生 PNG 保持不变，历史视频与截图保留原版本外观。
- 全局快捷键默认 `CommandOrControl+Shift+V`，可在「偏好设置 → 行为」自定义或恢复。该页还提供手动检查更新和默认关闭的每日自动检查。
- 保存文本、图片、文件三类剪贴板历史；文件历史选择后应回填系统文件列表，而不是普通路径文本。
- 去重后最新内容在最前，同一内容重复复制会更新次数和时间。
- 常用历史可置顶，按最近置顶时间排列在普通历史之前；置顶不占普通历史上限或主界面/分组条数，新增置顶上限默认 10 条，可在历史设置中调整为 5..=20；降低上限保留已有置顶，重复复制保留置顶时间。
- 主窗口默认显示最新 10 条普通历史，可设置为 `5..=min(maxHistoryCount, 1000)`。更多普通历史默认按每 50 条分组，分组条数范围 `5..=100`。置顶记录另计。
- 文本和文件列表使用紧凑行高，图片条目保留更高的缩略图行；不要为了统一高度压缩图片。
- 历史分组和单条详情都使用独立透明 preview 窗口，不把预览塞回主窗口 DOM。
- 图片详情可打开独立 `image-viewer`，默认最大化，支持置顶、复制、另存为 PNG、恢复、删除和 `Escape` 关闭。查看器「复制」（`⌘C` / `Ctrl+C`，Shift 跳过自动粘贴）走与列表选中图片条目相同的管线：关闭查看器并恢复主窗口层级 → 写系统剪贴板 → 隐藏主窗口 → 遵循自动粘贴。「另存为…」（`⌘S` / `Ctrl+S`）由 Rust 弹出原生保存对话框，默认文件名 `MClip-YYYYMMDD-HHMMSS.png`（本地时间），复制的是应用已存储的 PNG 而非原始剪贴板位图；保存进行中查看器保持打开并禁用复制、另存为、最大化、删除、关闭，`Escape` 的关闭请求延后到保存结束。目标路径只来自原生对话框，前端只收到 `saved` / `cancelled` 或 reason code。
- 支持偏好设置：登录时启动、语言、外观主题、菜单栏图标样式、自动粘贴、最大历史条数、主界面/历史分组展示条数、复制项序号显示、主界面 Logo 显示、保存类型。
- 支持 About 独立窗口，展示版本、GitHub 地址和真实应用图标。
- Preferences 使用可搜索的设置中心，包含行为、外观、历史、隐私、文本操作和 Agent CLI 六个页面；侧栏上层分组显示“通用”。语言、主题、图标、Logo 与序号归外观，保存类型、保留上限与两个列表展示条数归历史。控件立即保存，串行提交并处理失败回滚；保留紧凑开关、键盘焦点和禁用态。
- 「行为」页底部有只读的「快捷键」目录，按全局、主窗口、其它窗口列出已支持的按键。数据源是 `src/utils/shortcutCatalog.ts`：清空历史、偏好设置、退出的 keycap 派生自 `mainWindowShortcuts.ts`，全局条目跟随 `windowShortcut` 并经 `formatWindowShortcut`，其余键位显式声明并由 `tests/shortcutCatalog.test.mjs` 对照 `App.tsx`、`keyboardNavigation.ts`、`pinHistory.ts` 与各辅助窗口的 `keydown`。目录不含任何编辑或保存控件；设置搜索按三语名称或键位别名命中后滚动到分组并聚焦标题。
- 文本 JSON/Base64/URL-component 快速操作按类型分行，结果在独立 `quick-action` 窗口展示；复制为主操作并写系统剪贴板，替换历史必须确认。详情高度按启用类型预留空间；关闭预览必须使未完成的转换请求失效。
- 文本详情元信息区显示字符数（Unicode code point）、行数（编辑器语义，`\r\n` 算一个换行符）与 UTF-8 大小；敏感条目未揭示时不渲染统计。正文超过 64 KiB 时只渲染开头片段并提供「显示全部」，片段按 code point 边界截取，复制与统计始终基于完整文本。文件详情提供「复制路径」，写入换行分隔的纯绝对路径（不加引号、不做 `file://` 包装），与选中条目共用收起与自动粘贴管线，Shift 点击跳过自动粘贴；写入后该路径会按普通文本进入历史。
- 主窗口 footer 使用简短动作与平台快捷键 keycap，显示和触发逻辑共用 `src/utils/mainWindowShortcuts.ts`；清空历史仍确认。
- 搜索含关键词时，主列表行、分组预览行与详情正文高亮全部命中片段：子串、大小写不敏感，只作用于前端已持有的可见文本，Rust 搜索契约不变。关键词经 `src/utils/searchHighlight.ts` 去掉 `type:` / `is:pinned` 前缀并镜像 Rust 的 16 KiB 字节上限，用 `toLowerCase().indexOf` 定位，禁止用关键词构造 `RegExp`。高亮只改颜色与下划线，不得引入内边距、字号、行高或字重变化；小写后 UTF-16 长度变化时宁不高亮。未揭示的敏感条目只有固定遮罩串参与高亮。`highlight` 随 preview payload 进入独立窗口，由 `useHistoryPreviewController` 的 effect 依赖 `searchQuery` 保证搜索词变化时刷新。

## 常用命令

```bash
corepack enable
pnpm install --frozen-lockfile
pnpm run tauri:dev
pnpm run check
node --test tests/*.test.mjs
pnpm run tauri:build
pnpm run cli -- list --limit 5 --json
pnpm run cli:test
pnpm run cli:build
pnpm run cli:install
pnpm run site:test
pnpm run site:build
pnpm run site:indexnow
```

`pnpm run check` 会执行：

- 前端构建：`tsc && vite build`
- Rust 格式检查：`cargo fmt --manifest-path src-tauri/Cargo.toml -- --check`
- Rust 单元测试：`cargo test --manifest-path src-tauri/Cargo.toml`
- Rust 编译检查：`cargo check --manifest-path src-tauri/Cargo.toml`
- Rust clippy：`cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings`

`pnpm run check` 不包含根目录 `tests/*.test.mjs`，涉及前端契约、性能或窗口生命周期时还要单独跑 `node --test tests/*.test.mjs`。提交前优先跑这两道门禁。如果只改 TSX/CSS 文档化小界面，可以先跑 `pnpm run build` 快速确认，再跑完整检查。官网或发布文案有变化时还要跑 `pnpm run site:test`、`pnpm run site:build` 和 `git diff --check`。

CLI 是 AI Agent/终端入口。`pnpm run cli -- ...` 会运行 `mclip-cli`，从 v1.0.0 起默认与桌面共用 SQLite 历史。测试或排查旧 JSON 时可用 `--history-path /path/to/history.json` 或 `MCLIP_HISTORY_PATH` 指定文件。当前支持 `--help`/`help`、`--version`/`-V`/`version`，Agent 聚合命令 `agent`、只读命令 `list/get/search/context`、本地纯变换命令 `transform`，以及操作命令 `add/copy/delete/pin/unpin/clear`。help/version/transform help 和 transform 执行不应读取历史文件；CLI 与桌面应用共用产品版本。`agent` 输出最近历史、命令能力表和安全边界，默认 Markdown，`--json` 输出结构化包；五个只读命令默认遮罩已分类的敏感文本，`--raw` 或 `--reveal-secrets` 只为当前调用显式显示原文；Agent 默认语义变更后 schema 为 2。`add` 只写历史不覆盖系统剪贴板；`copy --index|--id` 保留选择器语义，`copy --stdin` 或隐式管道只写系统剪贴板、不直接修改历史；所有 stdin/transform 输入最多 1 MiB，变换输出最多 4 MiB。`list --json --with-meta` 返回 `{ meta: { pinnedCount, maxPinnedItems }, data }`，普通 `list --json` 保留数组。CLI pin/unpin 读取所选 history.json 同目录的 settings.json，缺失默认 10，损坏报错；`--index` 仍包含置顶。`pin/unpin` 支持稳定 ID 或一位起始序号，read/Agent 命令支持 `--pinned`；`clear` 必须带 `--yes`，`--keep-pinned` 只清普通历史。`pnpm run cli:test` 是 CLI 的快速回归测试，`pnpm run cli:install` 会把 `mclip-cli` 安装到用户目录。因为 Cargo 包里同时有 `mclip` 和 `mclip-cli` 两个 binary，`src-tauri/Cargo.toml` 必须保留 `default-run = "mclip"`，否则 Tauri dev 内部裸 `cargo run` 会不知道启动哪个 binary。

## 代码地图

```text
install.sh                             mclip-cli 的 curl | sh 安装脚本，默认安装到用户目录
site/public/install.sh                 Vercel 官网公开的安装脚本副本，必须和根目录 install.sh 保持一致
site/vercel.json                       官网 Vercel 配置，根路径直接渲染英文，旧 /en/* 永久跳转到根路径
site/src/pages/{index,changelog}.astro 英文官网首页与更新日志，默认语言无路径前缀
site/src/pages/{zh,ja}/index.astro      中文、日文官网首页
site/src/pages/{zh,ja}/changelog.astro  中文、日文版本更新日志
site/src/i18n/locales.ts                官网语言路由与 locale 元数据
site/public/llms.txt                   AI/搜索可读取的公开产品事实
site/public/screenshots/              v1.0.0 三语首屏截图和分享卡片，路径由 productScreenshot 生成
site/public/videos/                   历史演示视频及 poster，保留旧链接
site/scripts/render-hero-video.m       历史演示生成脚本
site/scripts/indexnow.mjs              官网部署后向 IndexNow 推送 sitemap 内 URL，key 文件位于 site/public/
performance/final-v0.1.1-runtime-performance.md
                                        v0.1.1 性能协议、结果与验证边界

src/
  main.tsx                            前端启动、诊断、ready 上报与当前窗口加载
  windowRoutes.ts                     按七个 window label 动态导入窗口组件
  App.tsx                             main 窗口 shell、键盘与主列表交互
  styles.css                          Tailwind 入口、全局 reset、语义主题 token
  uiStyles.ts                         组件 Tailwind class 映射；样式迁移后不再使用 App.css
  constants.ts                        app 名称、GitHub URL、preview 宽度、默认设置
  i18n.ts                             类型安全的语言词典入口与英文防御性回退
  i18n/{zhCn,en,ja}.ts                中文、英文和日文完整文案表
  types.ts                            前后端共享的 camelCase 数据类型
  hooks/useClipboardApp.ts            组合数据、操作和 preview controller 的主入口
  hooks/useClipboardDataController.ts 历史/设置读取、事件订阅、过滤与分组
  hooks/useHistoryPreviewController.ts
                                      preview 状态、请求 revision、跨窗口 payload 与尺寸
  services/ipc/commands.ts            typed Tauri command 封装
  services/ipc/listenerScope.ts       主窗口与预览异步订阅的失效与清理
  services/ipc/events.ts              typed Tauri event 封装
  services/ipc/windows.ts             当前/主窗口操作
  services/auxiliaryWindows.ts        按需辅助窗口 ready 协议与 listener token
  services/performance.ts             默认关闭的前端性能里程碑
  services/restoreHistoryItem.ts      选中与复制路径共用的收起、写入剪贴板与自动粘贴管线
  lib/tauri.ts                        对组件保留的 IPC 兼容 facade
  components/AppHeader.tsx            搜索栏
  components/AppFooter.tsx            紧凑动作与平台快捷键 keycap
  components/HistoryList.tsx          最新历史列表，文件名列表展示使用中间省略以保留扩展名
  components/HistoryListText.tsx      主列表与分组预览共用的文本行，含敏感徽标与 emoji/色块 affordance
  components/HighlightedText.tsx      按搜索命中范围把文本拆成文本节点与 <mark>，无命中时保持单节点
  components/HistoryGroupNav.tsx      历史分组按钮
  components/HistoryPreviewWindow.tsx 独立 preview 容器，按 payload kind 分发
  components/HistoryGroupPreviewWindow.tsx
                                      历史分组 preview 列表与 hover/键盘激活追踪
  components/HistoryItemPreviewWindow.tsx
                                      单条历史详情 preview
  components/HistoryPreviewDetailWindow.tsx
                                      分组 hover 的独立详情窗口
  components/FullscreenImageViewer.tsx 图片历史的独立查看器，复用完整详情，支持置顶、复制、另存为与最大化/恢复
  components/QuickActionWindow.tsx    文本变换结果、复制与确认替换的独立窗口
  components/TextQuickActions.tsx     文本详情的有界快速操作入口
  components/HistoryDetailPanel.tsx   详情页的三段式外壳、文本统计元信息与大文本「显示全部」
  components/HistoryDetailDeleteButton.tsx
                                      主列表详情/分组详情复用的删除动作
  components/PinToastHost.tsx         主窗口/viewer 共用置顶错误 Toast，preview 定向发送安全错误，不抢焦点
  hooks/usePinHistory.ts              置顶 pending 与失效请求生命周期
  utils/pinHistory.ts                 结构化错误收窄、数字选择与可测试的置顶控制器
  components/HistoryPinButton.tsx     单条/分组详情和图片查看器标题栏复用的置顶动作
  components/HistoryPreviewDetailContent.tsx
                                      文本/图片/文件详情内容渲染（纯展示），文件分支含「复制路径」动作
  components/HistoryThumbnail.tsx    主列表和分组共享可见性观察，离屏卸载图片并保留行高
  components/ImageThumb.tsx           通过 Rust command 读取图片 base64 后渲染
  components/AboutWindow.tsx          关于窗口
  components/PreferencesWindow.tsx    偏好设置状态、系统操作与页面组装
  components/preferences/PreferencesSettingsCenter.tsx
                                      设置中心导航、搜索与结果聚焦
  components/preferences/preferenceSaveController.ts
                                      即时保存串行队列、反馈与失败回滚
  components/preferences/IgnoredApplicationsList.tsx
                                      原生选择结果、忽略应用列表与移除交互
  components/preferences/ShortcutReferenceGroup.tsx
                                      「行为」页只读快捷键目录，按作用域分段的紧凑两列表格
  hooks/useIgnoredSourceApps.ts       原生应用选择、元数据与错误状态
  components/Modal.tsx                主窗口内确认弹窗
  utils/history.ts                    历史过滤、分组、分页和文件名列表展示纯函数
  utils/historyAffordance.ts          颜色代码与 Emoji 的前端展示识别
  utils/textStats.ts                  文本详情的字符数/行数/UTF-8 字节与大文本片段截取，零依赖纯函数
  utils/preview.ts                    preview 高度和偏移计算
  utils/previewHistory.ts             preview payload 历史 reconciliation
  utils/selectionBehavior.ts          历史选择后的附加行为判断
  utils/settings.ts                   前端设置 normalize
  utils/mainWindowShortcuts.ts        footer 快捷键显示与触发契约
  utils/shortcutCatalog.ts            偏好设置只读快捷键目录的数据源，主窗口 keycap 派生自 mainWindowShortcuts
  utils/sensitiveContent.ts           敏感文本展示判断、固定遮罩与统计文本门控
  utils/searchHighlight.ts            搜索关键词规范化与命中范围定位，纯函数，Rust 搜索契约不变
  utils/imageExport.ts                另存为 reason code 解析与查看器通知码收窄，纯函数
  utils/historyChanges.ts             revision snapshot/delta reducer
  utils/imageDataUrl.ts                图片读取与失败处理辅助

src-tauri/
  Info.plist                         macOS bundle 额外配置，声明 LSUIElement 让应用启动时不显示 Dock 图标
  tauri.conf.json                     只声明启动关键路径 main，以及 CSP、bundle、WebView2、签名配置
  capabilities/default.json           全窗口默认权限
  capabilities/desktop.json           桌面端 positioner 权限
  build.rs                            Tauri build script
  src/bin/mclip-cli.rs                独立 CLI 入口，供 AI Agent/终端访问和操作历史
  src/main.rs                         发布版 Windows 隐藏控制台，转入 lib.rs
  src/lib.rs                          Tauri 应用入口、托盘、快捷键、命令注册
  src/agent_cli.rs                    CLI 参数解析、Agent 模式、历史筛选、操作命令和 text/json/raw/markdown 输出
  src/cli_install.rs                  mclip-cli 版本状态、Release 下载、SHA-256 校验和可回滚安装
  src/auxiliary_window_contract.rs    六个辅助窗口描述符、ready generation 状态机与并发 registry
  src/auxiliary_windows.rs            辅助窗口按需创建与前端 listener ready 协议
  src/window.rs                       主窗口与辅助窗口的尺寸、定位、显示隐藏
  src/clipboard.rs                    剪贴板读写、文件列表回填、图片处理、Windows 事件监听、macOS changeCount 轮询
  src/capture_pause.rs                采集暂停门（状态文件、generation、恢复基线）、定时暂停截止时间与到期恢复定时器
  src/desktop_state.rs                revisioned 历史/设置内存仓库与定向变更广播
  src/history.rs                      历史持久化、去重、裁剪、图片资源清理
  src/image_cache.rs                  32 MiB 总量、8 MiB 单项上限的单飞图片缓存
  src/image_export.rs                 查看器限定的 save_image_viewer_item：原生保存对话框、防重入、本地时间默认文件名与 PNG 字节复制
  src/performance.rs                  默认关闭且不记录剪贴板内容的本地性能里程碑
  src/sensitive_content.rs            64 KiB 有界、版本化的本地敏感文本分类与固定遮罩
  src/settings.rs                     设置持久化、登录启动、系统语言默认值
  src/source_app.rs                   macOS/Windows/X11 稳定来源标识 best-effort 识别与 Wayland 能力状态
  src/ignored_apps.rs                 Preferences 原生应用选择、平台标识解析与本地名称/图标展示
  src/ignored_apps/{macos,linux}.rs    原生应用元数据与 Linux desktop 文件解析
  src/desktop_capabilities.rs         Linux 会话与桌面能力状态
  src/text_transform.rs               桌面和 CLI 共用的有界文本变换
  src/storage.rs                      原子写文件工具

.github/workflows/
  ci.yml                              macOS、Windows、Linux 检查及 Linux 打包
  release.yml                         三平台 tag 打包、Draft 与 CLI/checksum 资产

src-tauri/tests/
  agent_cli.rs                        CLI 真实二进制集成测试，覆盖 agent/list/get/search/context/add/delete/clear
  cli_install.rs                      CLI 安装检测、复制和安装命令回归测试
```

## 前端状态流

`src/hooks/useClipboardApp.ts` 是组合入口，数据状态集中在 `useClipboardDataController.ts`，preview 生命周期集中在 `useHistoryPreviewController.ts`。

主要职责：

- 启动时读取设置，再请求带 revision 的首屏历史页。
- 监听后端 `history-changed` 的 revision，刷新当前查询页并丢弃过期响应。主窗口可见期间检查外部 revision。
- 监听后端 `settings-updated` 事件刷新语言和偏好设置。
- Rust 统一匹配桌面和 CLI 搜索，按需加载分组页与条目详情。
- 按设置计算主窗口显示条数和历史分组条数，主窗口默认 10，历史分组默认 50。
- 维护 `previewHistoryGroupIndex`、`previewHistoryItemId`、`previewAnchorRow` 和 async request revision。
- 调用 `adjust_window_height_to_content`，由 Rust 按显示器工作区限制主窗口高度。
- 推送 item/group payload 到 `preview`，推送分组激活项 payload 到独立 `preview-detail`。
- 接收分组 DOM 实测高度，通过 `resize_history_preview_window` 只调整高度并保留当前 X。
- 处理复制、自动粘贴、删除、清空历史、打开 About、打开 Preferences、退出应用等操作。

维护注意：

- `queryRef` 保存当前搜索词；异步历史页需核对请求序号与 revision。
- `previewHistoryGroupIndex`、`previewHistoryItemId` 和 `previewAnchorRow` 必须一起维护。
- 关闭 preview 时要清理延迟关闭 timer。
- 异步 show 完成前必须核对 request revision 和当前 active item，避免旧请求把已关闭或已切换的详情重新打开。
- 搜索词变化、新剪贴板内容进入、删除条目、打开 About/Preferences 时都要关闭旧 preview。
- `preview`、`preview-detail`、`about`、`preferences`、`image-viewer`、`quick-action` 都可能是首次使用时才创建；发 payload 或 show 前必须经过 `ensure_auxiliary_window` 与 ready 确认。

## 窗口模型

运行时共有七个窗口，但 `tauri.conf.json` 只预创建 `main`。其余六个窗口的描述符位于 `src-tauri/src/auxiliary_window_contract.rs`，由 `src-tauri/src/auxiliary_windows.rs` 按需创建；托盘 ready 后只预热 `preview` 和 `preview-detail`，About、Preferences、图片查看器和 `quick-action` 首次使用时创建并在 hide 后保留。

- `main`：主界面，宽度固定 `320`，不可由用户手动 resize。
- `preview`：独立透明预览窗口，用于单条详情和历史分组列表，默认隐藏。
- `preview-detail`：分组 hover 时的独立详情窗口，默认隐藏。
- `image-viewer`：图片历史的独立查看窗口，复用完整历史详情并直接最大化打开；恢复 frame 为 720×520，可聚焦并支持置顶、复制、另存为、最大化、恢复、删除与 Escape 关闭。打开期间主窗口保持 visible 但临时退出置顶层级，因此会被 viewer 覆盖；关闭后恢复主窗口原有层级与失焦隐藏行为。
- `about`：关于窗口，固定尺寸，默认隐藏。
- `quick-action`：文本变换的独立固定窗口，560×420，可聚焦；结果默认仅存在内存中，复制写系统剪贴板，替换必须确认。
- `preferences`：偏好设置窗口，固定尺寸，默认隐藏。

辅助窗口创建由 `AuxiliaryWindowRegistry` 对并发请求去重，并等待前端 listener ready 后再允许调用方发送首个 payload。不要退回“七个 WebView 全部随进程启动”的配置。

preview 必须保持独立窗口：

- 主窗口不应该为了右侧预览被撑宽。
- 主窗口高度只跟左侧列表、分组行和 footer 有关。
- 分组 preview 始终保持接近主窗口的宽度；hover 到具体条目时由独立 `preview-detail` 窗口显示详情，不扩展分组窗口。
- preview 窗口必须 `set_focusable(false)`，避免它抢焦点后触发 main 失焦隐藏。

关键实现：

- `HistoryGroupNav` 和 `HistoryList` 把来源行传给预览控制器，控制器在显示前测量行顶并传入 anchor top。可见行中心与原生窗口几何通过 `history-preview-connector-updated` 发送给对应预览窗口。
- Rust `show_history_preview_window` 根据 main 窗口位置、anchor、preview 尺寸和屏幕边界定位。
- Rust `show_history_preview_detail_window` 保持分组 preview 原位，把独立详情紧贴在分组左侧或右侧；外侧放不下时只翻转详情，允许详情覆盖主窗口。尺寸与位置统一使用分组窗口所在显示器的 scale factor 和物理坐标，一次性应用，避免隐藏详情窗口的旧 frame/scale 造成重叠。
- `resize_history_preview_window` 只能根据实测内容调整分组高度和 Y，不得改变当前 X，否则会覆盖已经打开的独立详情。
- `PREVIEW_WINDOW_GAP` 是 `0.0`，保持主窗口和 preview 贴边，避免鼠标穿过空白缝隙导致 hover 断掉。
- 预览尖角画在接收窗口内。主窗口到单条详情、主窗口到分组列表、分组列表到组内详情都指向各自来源行。窗口翻边时更新尖角边缘，来源行中心不可见或窗口边缘不相邻时隐藏尖角。

## 运行时性能边界

- 正常历史变更通过带 revision 的 delta 定向发送；不要恢复成向所有窗口广播完整历史数组。外部文件 reconciliation 等异常路径仍可使用 typed `replace`。
- 图片 data URL 读取统一经过 Rust 单飞缓存：总上限 32 MiB、单项上限 8 MiB。删除、清空、裁剪、外部替换和未使用资源清理必须同步失效缓存。
- 性能里程碑默认关闭，只在 `MCLIP_PERF_MODE=1` 时记录枚举、耗时、fixture 数量、window label 和匿名 interaction id；禁止加入剪贴板文本、查询、路径、来源应用名或图片字节。
- Apple M2/macOS release 的当前证据：`processEntry -> trayReady` 中位数 449.12 ms 降至 218.51 ms，重复 viewer shell 中位数 384.62 ms 降至 49.37 ms。数据只证明该协议下的 macOS 结果，不可外推为 Windows 真机结论。
- 完整协议和仍待验证的 pointer/Windows 边界见 `performance/final-v0.1.1-runtime-performance.md`。

## Preview 交互

鼠标行为敏感，改动时要小心：

- 从分组按钮移到 preview：preview 不应消失。
- 从分组按钮移到底部菜单：preview 应立即消失。
- 鼠标停在 preview 或 `preview-detail` 内：preview 应保持。
- 鼠标离开 preview 家族窗口：preview 应关闭。

当前做法：

- 前端用跨窗口事件做快速提示。
- Rust 用系统鼠标坐标和 preview 窗口矩形做最终命中判断。
- `is_pointer_over_preview_window` 同时检查 `preview` 和 `preview-detail`。
- `HistoryGroupPreviewWindow` 使用 pointermove 主动追踪，并通过 Tailwind 状态 class 展示激活行。
- `data-preview-item-id` 是 hover 高亮和 `document.elementFromPoint(...)` 追踪的关键，不要移除。

不要把 pointermove 逻辑改成只在 button 上 `onMouseEnter`。透明独立 Tauri 窗口里快速移动时容易丢事件。

## 剪贴板监听

文件：`src-tauri/src/clipboard.rs`。托盘暂停由 `capture_pause.rs` 持久化到同目录 `capture-state.json`，启动先加载状态，恢复建立序号或签名基线，写入前复核 generation。定时暂停把截止时间写为可选字段 `resumeAt`（epoch 毫秒，缺省为无期限；v1.0.0 读到会忽略并退化为无限期暂停）。到期恢复必须与手动恢复共用 `CaptureGate::resume` 这一条路径，不得在到期分支单独放行；`expire_if_due` 以 wall clock 复核，时钟回拨时按新的剩余时长重新调度，不提前恢复。

平台策略：

- Windows：使用 Win32 `AddClipboardFormatListener` 和 message-only window 监听 `WM_CLIPBOARDUPDATE`。
- macOS：每 500ms 轻量读取 `NSPasteboard.changeCount`，只有计数变化后才读取完整剪贴板。
- Linux：每 500ms 通过常驻、串行、有界的 `arboard` broker 读取剪贴板；直接图片会比较尺寸与像素摘要，未变时跳过缩放和 PNG 编码；仍需读取像素，文本、文件列表及单文件探测仍轮询。跳过完整 payload 的优化仍是 `add-linux-desktop-support` 的待办，不得描述为已完成。
- 其它非 macOS/Windows/Linux 平台保留轮询代码路径，不代表已承诺产品支持。

内容策略：

- 按偏好设置里的 `enabledHistoryTypes` 判断保存文本、图片、文件。
- 文件列表优先于图片数据，避免复制文件时被误判。
- 如果剪贴板文本完整由 `file://` URL 行组成，且文件类型启用，应转换为文件历史，而不是保存成普通文本。
- 回填 `HistoryEntry::Files` 时必须写入系统文件列表格式，支持 Finder/Explorer 继续把它当文件粘贴；不要退化成写入绝对路径字符串。
- 单个普通文件按文件头识别图片，超过 128 MiB 或 67,108,864 像素、格式不支持或解码失败时保留文件列表。
- 图片会限制最大边长并编码为 PNG，资源保存在所属历史库旁的 `history-assets/images/`。
- 文本会过滤空白内容。

Windows 监听注意：

- Win32 回调 `window_proc` 只发 channel 信号。
- 实际读取剪贴板放在消息循环里做，避免在回调中阻塞。
- 发布版 `src-tauri/src/main.rs` 使用 `windows_subsystem = "windows"`，不要改回会显示控制台的行为。

## 历史与设置

桌面展示名称为 MClip。应用标识和配置目录沿用 `com.watson.mclip`，桌面二进制为 `mclip`，独立 CLI 为 `mclip-cli`。

普通构建默认启用 Rust `sqlite-history`。桌面与同版本 CLI 共用 `history-v1/history.sqlite3` 和独立图片资源目录。`--history-path` 与 `MCLIP_HISTORY_PATH` 继续使用具备跨进程写锁的 JSON。主窗口用 `query_history_page`，独立预览按稳定 ID 读取详情并核对 revision。升级、回退和验收证据见 [v1.0.0 验收](openspec/changes/prepare-v1-0-0-release/verification.md)。

历史文件：

- `src-tauri/src/history_store.rs` 为桌面和 CLI 提供共同入口。默认库由 `src-tauri/src/sqlite_history.rs` 管理，存放在系统 app config 目录的 `history-v1/history.sqlite3`。
- 首次访问默认库时导入旧 `history.json` 和可用图片，保留旧文件。迁移失败返回错误，修复来源后可重试。回退前可用 `mclip-cli export-v02 --directory PATH` 导出升级后的历史。
- `src-tauri/src/history.rs` 管理旧 JSON 兼容解析、稳定 ID、去重和资源清理等共用逻辑。
- CLI 安装默认写到用户目录：macOS/Linux 使用 `~/.local/bin/mclip-cli`，Windows 使用 `%LOCALAPPDATA%\mclip\bin\mclip-cli.exe`（必要时回退到用户目录）；不要在未明确确认前写 `/usr/local/bin`、系统级 Windows 目录、修改 shell profile 或使用 `sudo`。
- Preferences 的 Agent CLI 页直接探测固定安装路径的 `mclip-cli --version`，状态为 `notInstalled/current/outdated/newer/unknown`；旧版和 unknown 可以升级，current 可以重装，newer 不自动降级。生产安装必须下载与当前桌面版本完全一致的受支持 Release 资产及其 `.sha256`，校验成功后才能可回滚地替换旧 CLI，不依赖 Cargo/Git。
- 公开安装命令使用 `curl -fsSL https://www.mclip.cn/install.sh | sh`；Windows 用户需要在 Git Bash 或兼容 POSIX shell 中运行。脚本默认下载最新公开 Release，可用 `MCLIP_VERSION` 固定版本；预构建资产必须同时下载和验证 `.sha256`，校验失败不得覆盖旧 CLI。只有二进制资产不存在时才回退到本地/源码构建。`site/public/install.sh` 由 Vercel 静态托管，内容必须和根目录 `install.sh` 保持一致。
- 新内容先生成稳定 id，再与已有历史合并。
- 新安装默认最多保存 200 条普通历史，可配置范围为 `10..=5000`。超过上限时裁剪最旧的普通历史，置顶记录另计。
- 删除和裁剪历史后要清理未使用图片资源。
- Rust 序列化字段必须保持前端需要的 camelCase，例如 `filePaths`、`imagePath`、`byteSize`、`contentHash`。
- 文件历史详情必须显示完整绝对路径和完整文件名；主列表和分组 preview 列表可以对长文件名做中间省略，但要保留扩展名。

设置文件：

- 由 `src-tauri/src/settings.rs` 管理。
- 存在系统 app config 目录的 `settings.json`。
- 字段包括 `launchAtLogin`、`language`、`menuBarIconStyle`、`autoPaste`、`windowShortcut`、`autoCheckUpdates`、`maxHistoryCount`、`maxPinnedItems`、`enabledHistoryTypes`、`mainWindowItemCount`、`historyGroupItemCount`、`showHistoryItemNumbers`、`showMainWindowBrand`、`appearanceTheme`、`maskSensitiveContent`、`ignoredSourceAppIds`、`textQuickActions`。后者包含 `json`、`base64`、`urlComponent` 三个开关。
- 每条 `HistoryEntryCommon` 还包含 `isPinned` 与 `pinnedAt`；旧文件缺省为未置顶，read-only load 只在内存修复非法组合，不单独改写文件。
- 前端有 `normalizeSettings`，后端有 `AppSettings::sanitize`，改边界时两边都要同步考虑。

隐私保护：

- 敏感文本检测只在本地执行，detector v1 最多扫描 64 KiB，仅覆盖 PEM 私钥头、JWT 形态、AWS `AKIA`/`ASIA` 和 OpenAI `sk-proj-`/`sk-svcacct-`；不要加入宽泛 `sk-` 或熵检测而不升级版本和重新评审误报边界。
- 原始文本仍是持久化与复制真相；遮罩固定为 `••••••••`，只用于桌面和 CLI 默认展示，不得保留原文前后缀，也不得描述为静态加密。
- 旧历史只在用户从 Privacy Preferences 显式触发时重新分类；单纯读取 v0.1.1 文件不得改写。
- 来源排除匹配稳定、规范化后的精确标识：macOS bundle ID、Windows 可执行文件名、X11 `WM_CLASS`；纯 Wayland 必须报告 unavailable，不得声称已执行排除。
- 忽略应用通过 Preferences 列表的 + / − 管理，使用官方 Tauri dialog 原生选择器：macOS 选 `.app`，Windows 选 `.exe`，Linux 选含 `StartupWMClass` 的 `.desktop`。Rust 自动解析标识，不执行应用或启动器；仍仅持久化 `ignoredSourceAppIds`。名称和 macOS 图标按需本地读取，失效记录保留标识并可移除。两个专用 command 限 Preferences 调用，不向前端开放通用文件读取权限。
- 新增日志、错误、性能记录和能力诊断只能包含稳定 reason code 与有界元数据，不能包含剪贴板内容、匹配片段、私有路径、来源名称或忽略标识。

语言规则：

- `language` 字段支持 `system`、`zhCn`、`en`、`ja`，默认值是 `system`。
- `system` 表示跟随系统语言；系统 locale 以 `zh` 开头则解析为中文，以 `ja` 开头则解析为日文，其它语言（包括英语和暂不支持的语言）解析为英文。
- 前端文案、日期格式和 Rust 原生托盘 tooltip 展示前都要先解析 `system`，不要直接把 `system` 当作可展示语言。
- 改文案时必须同时补中文、英文和日文；三个词典必须满足同一 `AppTranslations` 类型契约。

登录启动：

- macOS：写 `~/Library/LaunchAgents/<bundle-id>.plist`。
- Windows：写 `%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\<bundle-id>.cmd`。
- Linux：Rust 侧通过官方 `tauri-plugin-autostart` 管理用户级 XDG autostart `.desktop`，不安装 systemd 服务，也不向前端开放插件或 shell 权限。

写文件：

- 统一通过 `write_text_atomically`。
- 先写临时文件再 rename，降低文件损坏概率。
- 同目录写入并同步临时文件后一步替换，写入失败应保留旧文件。

## 权限、透明窗口与安全

Tauri capability 文件：

- `src-tauri/capabilities/default.json`
- `src-tauri/capabilities/desktop.json`

所有现有窗口都必须覆盖：

- `main`
- `preview`
- `preview-detail`
- `image-viewer`
- `about`
- `quick-action`
- `preferences`

必要权限：

- `core:default`
- `core:window:allow-hide`
- `core:window:allow-start-dragging`
- `positioner:default`

如果新增 Tauri API 调用，优先检查 capability 是否需要补权限。新增窗口时同步更新两个 capability 文件、`src/windowRoutes.ts`、辅助窗口描述符和 ready 契约；`src/App.tsx` 仅负责 main 窗口。

透明与圆角：

- Tauri 窗口启用了 `transparent: true`。
- 各窗口根容器的 Tailwind class 仍必须保留圆角、`overflow-hidden`/裁剪和透明背景边界。
- About 和 Preferences 的拖动区域只能是共享 `DialogStatusBar` 的 `[data-dialog-drag-region]`，内容区不可拖动。
- macOS 额外用 `raw-window-handle` + AppKit 给 WebView 和 contentView 做圆角裁剪。

## Windows 覆盖点

Windows 功能必须和 macOS 对齐：

- 托盘点击显示/隐藏。
- 全局快捷键 `CommandOrControl+Shift+V`。
- 文本、图片、文件历史。
- 搜索、选择、复制、删除、清空。
- 历史分组 preview、单条详情 preview、分组 hover 详情。
- 独立图片查看器的最大化、恢复、置顶、复制、另存为（原生保存对话框）、删除和 Escape 关闭。
- About 和 Preferences 独立窗口。
- 登录时启动。
- 中文/英文/日文界面和系统语言默认值。

Windows 特有实现：

- 剪贴板监听：`AddClipboardFormatListener`。
- 来源应用识别：`GetForegroundWindow`、`GetWindowThreadProcessId`、`QueryFullProcessImageNameW`。
- 登录启动：Startup 目录 `.cmd`。
- 托盘图标排序由 Windows/Explorer 和用户设置控制，当前 Tauri/tray-icon 路径不提供应用级强制靠右能力。
- 安装器：`bundle.windows.webviewInstallMode` 使用 `downloadBootstrapper`，缺少 WebView2 时会静默下载运行时。
- 代码签名：当前未配置，用户可能看到 SmartScreen。

无法在 macOS 本地完整替代 Windows 真机验证。改 Windows 专属代码时，至少跑本地 `pnpm run check` 和：

```bash
XWIN_ARCH=x86_64 cargo xwin check --locked --manifest-path src-tauri/Cargo.toml --target x86_64-pc-windows-msvc --all-targets
```

macOS 交叉编译需要 LLVM、Rust Windows target 和 `cargo-xwin`（可用 `uv tool install cargo-xwin` 或 `cargo install --locked cargo-xwin` 安装）。cargo-xwin 自动提供 Windows SDK/UCRT；不要把普通 `cargo check --target` 缺少 `assert.h` 当作项目源码错误，也不要单独复制头文件绕过工具链。首次运行需要下载 SDK，网络受限时使用本地代理。

该命令只验证条件编译、Windows API 和依赖兼容；发布结论仍要以 GitHub Actions `windows-2022` 与 Windows 真机 smoke 为准。

## GitHub Actions 与发布

CI：

- 文件：`.github/workflows/ci.yml`
- 触发：PR 和 main push
- 平台：`macos-latest`、`windows-2022`、`ubuntu-24.04`
- Node/包管理器：`actions/setup-node@v6`、Node 24、`pnpm/action-setup@v4`、pnpm 10.33.0
- Rust：stable + rustfmt
- 命令：`pnpm run check`、`node --test tests/*.test.mjs`。Linux 另执行 `pnpm run site:test`、`pnpm run site:build` 和 `pnpm run tauri:build --bundles deb,appimage`。

Release：

- 文件：`.github/workflows/release.yml`
- 触发：push `v*` tag
- 使用 `tauri-apps/tauri-action@v0`
- 生成 GitHub Release draft
- macOS、Windows 和 Linux 都会打包
- 每个 runner 会构建并上传对应平台/架构的 `mclip-cli` 预构建资产
- 发布前校验 tag 版本和 `package.json` 版本一致

对尚未创建的新版本标签，使用完整的 `refs/tags/<tag>` 推送，避免与同名分支混淆。v1.0.0 标签已存在，处理步骤见 [发布流水线记录](openspec/changes/prepare-v1-0-0-release/verification.md#正式发布流水线)。

发布注意：

- Tauri 版本配置使用 `src-tauri/tauri.conf.json` 里的 `"version": "../package.json"`，安装包文件名会跟随 `package.json`。
- 发版前对齐两个 package manifest、Cargo manifest/lock 和 `src/constants.ts` 版本回退值。Release workflow 校验这些版本、CLI 输出和 tag，并为每个 CLI 二进制生成同名 `.sha256`。依赖变动时同步根工作区唯一的 `pnpm-lock.yaml`。
- 官网更新日志可在公开发布前更新。确认 GitHub Release 和安装包已公开后，再更新 `site/src/releases.ts` 中的 `publicReleaseVersion`，同步三语下载入口并重新部署。
- Release workflow 的平台矩阵结束后必须从同一 Draft/Release 下载并验证 macOS ARM64、Windows x64、Linux x64 的 CLI 二进制及各自 `.sha256`。`v0.2.0` 的 run `35414182138` 已在三个对应 runner 完成这一验证，Linux job 同时检查了 `.deb` 和 AppImage。后续发布仍要保留相同的资产验证门禁；发布 Draft、移动 tag 或替换远端资产必须由发布负责人显式执行。
- `prepare-v0-2-0-release` 已记录 tag、公开 Release 和同一 Release 资产验证，仍有前置实现、原生验收和公开安装器实测任务。文档更新、严格校验、某个 change 清单完成或公开发布都不能代替这些原生证据；具体状态见 `openspec/README.md`。
- `release.yml` 的 Release body 需要同时提示 macOS 未 notarize 和 Windows 未签名。

## macOS 发布

当前不使用 Apple Developer ID，不做 notarization。

配置：

```json
"macOS": {
  "infoPlist": "Info.plist",
  "signingIdentity": "-"
}
```

这表示 ad-hoc 签名：

- 可以让 bundle 结构比完全未签名更规整。
- 不能替代 Apple Developer ID。
- 不能消除 Gatekeeper 对 GitHub 下载来源的拦截。

`src-tauri/Info.plist` 里保留 `LSUIElement=true`，让 macOS 把 MClip 当作菜单栏/托盘工具启动，避免启动时在程序坞显示图标。`src-tauri/src/lib.rs` 里的 `ActivationPolicy::Accessory` 和 `set_dock_visibility(false)` 是运行时兜底。

如果用户从 GitHub 下载 DMG 后看到：

> “MClip.app” 已损坏，无法打开

处理方式：

```bash
xattr -dr com.apple.quarantine /Applications/MClip.app
```

前提：

- 用户已将 `MClip.app` 拖到“应用程序”。
- 用户信任该 Release。

未来彻底解决需要：

- 注册 Apple Developer Program。
- 使用 Developer ID Application 证书签名。
- 做 notarization。

## Windows 发布

WiX `upgradeCode` 沿用改名前的 MSI 升级标识，确保既有安装可作为升级目标被识别。

当前未配置 Windows 代码签名。

结果：

- GitHub Actions 可以生成 Windows 安装包。
- 用户安装时可能看到 SmartScreen 或未知发布者提示。
- 缺少 WebView2 Runtime 时，安装器会用 bootstrapper 静默下载运行时，因此首次安装可能需要联网。

彻底优化需要：

- 代码签名证书，或
- Microsoft Store/MSIX 分发。

## 维护约束

这些约束优先级高，改相关代码时先确认：

- 不要把 preview 重新塞回主窗口 DOM 里，否则主窗口会再次被撑宽。
- 不要移除 Rust 侧 `is_pointer_over_preview_window` 命中判断。
- 不要让 preview 或 `preview-detail` 窗口 focusable。
- 不要把主窗口 `resizable` 改回 `true`。
- 不要把六个辅助窗口重新写回 `tauri.conf.json` 作为 eager WebView；描述符以 `src-tauri/src/auxiliary_window_contract.rs` 为真相，创建逻辑位于 `src-tauri/src/auxiliary_windows.rs`。
- 不要把 revisioned history delta 改回全窗口全量广播，也不要绕过 `src-tauri/src/image_cache.rs` 直接反复读取同一图片。
- 改 preview 尺寸时，同步检查 `src/constants.ts`、`src/utils/preview.ts`、`src-tauri/src/window.rs` 和 Rust 单元测试。
- 改分组实测高度时同步检查 `src/utils/previewHistory.ts`、`HistoryGroupPreviewWindow.tsx`、`useHistoryPreviewController.ts` 和 `resize_history_preview_window`，后者必须保留 X。
- 改历史条数逻辑时，前端 clamp 和后端 sanitize 都要同步考虑。
- 改主界面/历史分组展示条数时，同步检查 `DEFAULT_MAIN_WINDOW_ITEM_COUNT`、`DEFAULT_HISTORY_GROUP_ITEM_COUNT`、前端 clamp、后端 sanitize、`getHistoryGroups` 和键盘/preview 逻辑。
- 改保存类型时，同步检查 `HistoryKind`、`HistoryTypes`、`PreferencesWindow`、`clipboard.rs` 和 `history.rs`。
- 改文件历史展示时，同步检查 `src/utils/history.ts`、`HistoryList.tsx`、`HistoryGroupPreviewWindow.tsx` 和 `HistoryPreviewDetailContent.tsx`；列表可省略，详情不能省略。
- 改文本详情时，同步检查 `src/utils/textStats.ts`、`getDisplayTextForStats`、`HistoryDetailPanel.tsx`、`HistoryPreviewDetailContent.tsx` 和 `src/utils/preview.ts` 的文本统计高度估算；统计只在详情计算，不在主列表或分组列表计算。
- 改搜索高亮时，同步检查 `src/utils/searchHighlight.ts`、`HighlightedText.tsx`、`ui.searchMatchHighlight`、两套主题 token 与 preview payload 的 `highlight` 字段；高亮只改颜色与下划线，新增渲染位置只传前端已持有的可见文本，不把来源应用、元信息或遮罩原文送进高亮。
- 改复制路径时，保持路径文本为换行分隔的纯绝对路径（不加引号、不做 `file://` 包装），并经 `restoreHistoryItemFromPreview` 复用选中条目的收起与粘贴管线。
- 新增或修改任何窗口的按键处理时，同步更新 `src/utils/shortcutCatalog.ts` 的目录条目与中、英、日动作名，并让 `tests/shortcutCatalog.test.mjs` 的处理模块对照保持通过；目录不列尚未实现的按键。键位搜索别名声明在 `preferencesNavigation.ts` 的 `general.shortcut-reference`，必须对应目录里真实存在的键。
- 改文件复制/粘贴语义时，同步检查 `src-tauri/src/clipboard.rs` 的文件列表读取、`file://` 文本兼容和 `HistoryEntry::Files` 写回逻辑。
- 改采集暂停或定时暂停时：`CaptureGate::resume` 是手动恢复与到期恢复的唯一入口，不得为到期单独放行；`expire_if_due` 以 wall clock 复核截止时间，时钟回拨只延后恢复。保留 `check_clipboard` 取票据前的 `expire_timed_capture_pause` 轮询兜底（Windows 没有周期触发点，`CaptureResumeTimer` 是主路径），`sync_resume_timer` 保证只有最新一条唤醒链；托盘菜单结构改动要同时核对 macOS / Windows 的子菜单与 Linux 的 `cfg` 平铺项，本机编不到 Linux cfg 时靠 `cargo xwin check` 与 CI 的 ubuntu job 兜底。相关日志只含 reason code、分钟数与剩余时间。
- 改图片查看器复制或另存为时：复制必须经 `copyHistoryItemFromImageViewer` 复用 `restoreHistoryItem` 的阶段管线，收起态只能在 `closeImageViewer` 之后进入（`close_image_viewer` 会以 `main-window-shown` 让主窗口重置收起态），查看器关闭后的失败在主窗口提示；另存为的目标路径只能来自 `save_image_viewer_item` 内的原生对话框，该命令只接受 `image-viewer` 调用、用原子标志拒绝并发、资源缺失时不弹对话框、日志只含 outcome 与 reason code，不向前端开放 dialog 插件权限或任何路径的写能力。
- 改语言文案时，中文、英文和日文都要补齐。
- 改 Tauri 命令或事件名时，要同步更新 `src/services/ipc/*`、`src/lib/tauri.ts` facade 和 Rust `generate_handler!`。
- 新增 eager 主窗口时更新 `tauri.conf.json`；新增辅助窗口时更新 `AUXILIARY_WINDOW_DESCRIPTORS`、前后端 label/type/route、listener ready 协议、两个 capability 文件和 AGENTS 代码地图。
- 新增 Tauri API 时，同步检查 `src-tauri/capabilities/default.json`。
- 发布前至少跑 `pnpm run check`、`node --test tests/*.test.mjs`、Windows target check、`pnpm run site:test`、`pnpm run site:build` 和 `git diff --check`。

## 当前已知限制

- macOS 剪贴板监听仍是轮询，但只轮询 `NSPasteboard.changeCount`，变化后才读取完整内容。
- macOS 未 notarize，GitHub 下载后可能需要手动解除 quarantine。
- Windows 未签名，可能触发 SmartScreen。
- Linux x86_64 为预览实现，X11/XWayland/具体 Wayland compositor 的原生验收仍待完成；纯 Wayland 不支持来源应用排除。
- 当前没有云同步，历史只保存在本机。
