# v1.0.1 快捷键速查验证

2027-01-01，在 macOS 本地工作区（基于 d015d20）执行。对应 change：`add-v1-0-1-shortcut-reference`。

## 自动化

- `pnpm run check` 通过：前端 `tsc` 与 Vite 构建、Rust 格式检查、编译检查和 Clippy 通过；Rust 257 项单测、29 项 CLI 集成和 9 项安装测试通过，3 项默认忽略的基准未运行。本 change 只改前端，Rust 侧无改动。运行时取消 `HTTP_PROXY` / `ALL_PROXY` 并设置 `NO_PROXY=127.0.0.1,localhost`，原因见 `refine-v1-0-1-text-and-file-detail` 的验证记录（`cli_install` 本地 fixture server 与代理的环境敏感点）。
- `node --test tests/*.test.mjs` 全部 291 项通过（基线 278，新增 13）。
  - 新增 `tests/shortcutCatalog.test.mjs`（10 项）：三个作用域与唯一 id；主窗口清空历史 / 偏好设置 / 退出的 keycap 与 `getMainWindowShortcutKeys` 在 macos 与 other 两个平台逐项相等；平台符号（macOS `⌥ ⌘ ⌫`、`⇧`、`⌘ F`，其它 `Ctrl Alt ⌫`、`Shift`、`Ctrl F`）；全局条目跟随 `windowShortcut`（默认 `⌘ ⇧ V` / `Ctrl Shift V`，`CommandOrControl+Alt+K` → `⌘ ⌥ K` / `Ctrl Alt K`）；显式条目的 `event.key` 名称在 `App.tsx` 与 `keyboardNavigation.ts` 中存在，并以行为断言核对 `getNumericHistoryTargetId`（置顶不占序号，`0` 为第十条）与 `getMainHistoryDeleteTargetId`（`Delete` / `Backspace`，带修饰键不删）；分组预览进入 / 返回方向键；四个辅助窗口的 `Escape` 处理与文本操作窗口、主窗口的 Esc 分层；目录全部文案键在 en / zhCn / ja 三个词典中存在；搜索别名 `Shift+Enter`、`⌘F`、`Ctrl+F`、`Esc` 都对应目录里真实存在的键位。
  - 扩展 `tests/preferencesSettingsCenter.test.mjs`（+2）：三语名称「快捷键 / shortcut / ショートカット / キー」与键位 `Shift+Enter`、`⌘F`、`Ctrl+F` 可达；`PREFERENCE_SETTING_IDS` 完整顺序固定，新条目紧跟 `general.window-shortcut`；`JSON`、`update`、`pin` 的既有结果与焦点目标不变；焦点目标为 `preference-setting-general-shortcut-reference`；`activateResult` 的控件优先、`h2[tabindex='-1']` 回退；目录组件不含 `button` / `input` / `select` / `textarea` / `onClick` / `preferenceSaveController`。
  - 扩展 `tests/preferencesGeneralLayout.test.mjs`（+1）：分组位于「行为」分组之后、Linux 能力分组之前；两列 `table` 带 `scope="col"` 表头；keycap 复用 `ui.menuShortcut` / `ui.menuShortcutKey`（与 `AppFooter` 同一套）；紧凑行高与右对齐不换行的按键列；内容区仍为 `overflow-y-auto`，侧栏 `220px` 栅格不变。
- `openspec validate add-v1-0-1-shortcut-reference --strict --no-interactive` 与 `openspec validate --all --strict --no-interactive` 41 项通过；`git diff --check` 通过。
- `README.md` 与 `PRODUCT.md` 有改动，未触及 `site/`，未运行 `pnpm run site:test` / `site:build`；官网三语 changelog 按任务约定在公开发布前更新。

## 浏览器模拟

临时 Playwright 脚本（仓库外）加载本地 `dist` 的 `preferences` 窗口，mock `window.__TAURI_INTERNALS__` 的 `invoke` 与事件监听，不读写真实剪贴板。Chromium 与 WebKit 分别运行 24 个组合（中 / 英 / 日 × 浅色 / 深色 × `navigator.platform` 为 mac / win），全部通过：

- 分组标题、三个作用域标题与 20 行条目（全局 1、主窗口 15、其它窗口 4）在三语下正确；分组内没有任何控件。
- 自定义 `windowShortcut=CommandOrControl+Alt+K` 时全局行显示 `⌘ ⌥ K`（mac）或 `Ctrl Alt K`（win）；清空历史 `⌥ ⌘ ⌫` / `Ctrl Alt ⌫`，聚焦搜索 `⌘ F` / `Ctrl F`，`⇧ Enter` / `Shift Enter`，与 footer 数据源一致。
- 行高 28px、分组高 669px，无横向溢出，动作与按键单元格在三语两种列宽下均不换行。页面无运行时错误。
- 设置搜索：中文「快捷键」与英文 `shortcut` 返回 [全局快捷键, 快捷键]，`Shift+Enter` 返回 [快捷键, 自动粘贴]（日文文案使用全角 `＋`，只返回 [ショートカット]），`⌘F` 与 `Ctrl+F` 只返回快捷键条目。点击结果后 `document.activeElement` 为分组 `h2`，分组顶端对齐内容区顶部。
- 模拟抓到并修复两个真实缺陷：(1) 英文与日文各有 1–2 条动作名在 Windows 列宽下折成两行，已压缩文案；(2) WebKit 上 `scrollIntoView({ block: "center" })` 对高于内容区的分组会把标题推出视口约 52px，现对不低于内容区的目标改用 `block: "start"`。详见 [design.md Implementation Notes](design.md#implementation-notes2027-01-01)。

边界：浏览器模拟不等于原生。WebKit 是 Playwright 构建而非 WKWebView，系统字体渲染、原生焦点环在鼠标与键盘触发下的显示差异、Tauri 透明窗口与圆角裁剪均未验证；Esc 关闭各窗口的行为只做了源码对照，没有派发真实按键。

## 实现与设计差异

见 [design.md Implementation Notes](design.md#implementation-notes2027-01-01)：目录不接收 `translate` 而返回文案键；`⇧` / `⌘` 与 `Delete ⌫` 的显示约定；分组预览 `Enter` / `Shift+Enter` 分两行；别名声明在 `SETTING_DEFINITIONS` 并由契约测试核对；`SettingsGroup.focusableTitle` 与 `h2[tabindex='-1']` 回退；超高目标的顶对齐；「其它窗口」只列已核实清单中的 Esc。

## 原生待验

- macOS（任务 3.2）：三语两主题下分组可读、无换行；搜索「快捷键」与键位别名可到达；命中后标题获得焦点且分组顶部可见；鼠标点击结果时焦点环的呈现。
- Windows：并入 v1.0.0 遗留矩阵同轮执行，不从浏览器模拟勾选。
- 任务 3.3 已于 2027-01-01 完成：`enhance-v1-0-1-image-viewer` 实现后在 `auxiliary` 作用域补入 `⌘ C` / `Ctrl C`、`⇧ ⌘ C` / `Shift Ctrl C`（仅复制）与 `⌘ S` / `Ctrl S`，键位别名补入 `⌘C`、`Ctrl+C`、`⌘S`、`Ctrl+S`，`tests/shortcutCatalog.test.mjs` 与 `tests/preferencesSettingsCenter.test.mjs` 重跑通过；「其它窗口」现为 7 条。`⌘C` 在 WKWebView 中的分发仍以该 change 的原生验证为准，若原生冲突裁掉，目录条目随之移除。`add-timed-capture-pause` 只新增托盘菜单项、不引入按键，目录无需变更。

未执行打包发布。
