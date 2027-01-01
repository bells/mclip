## Context

主窗口三个动作（清空历史、偏好设置、退出）的 keycap 由 `src/utils/mainWindowShortcuts.ts` 单一数据源提供，footer 显示与触发逻辑共用。其余按键处理分散在 `App.tsx` 的 `handleKeyDown`、`src/utils/keyboardNavigation.ts`（数字选择、删除键、分组预览方向键）以及图片查看器、quick-action、About、Preferences 各自的 `keydown` 监听。

偏好设置是可搜索的设置中心：`preferencesNavigation.ts` 的 `SETTING_DEFINITIONS` 为每个设置提供 `id`、`destinationId`、`titleKey`、`descriptionKey` 与别名，搜索命中后通过 `preferenceFocusTargetId(id)` 滚动并聚焦。「行为」页（`general`）的第一个分组是「行为」，其中包含 `WindowShortcutRow`。

## Goals / Non-Goals

**Goals:**

- 一处查全已支持的快捷键，并随实现同步不漂移。
- 复用既有平台判断与格式化，不引入第二套按键表示。
- 进入设置中心搜索。

**Non-Goals:**

- 自定义应用内快捷键、按键录制。
- 列出系统或第三方应用的快捷键。
- 修改任何现有按键行为。

## Decisions

### 1. 目录是只读数据，keycap 派生而非手抄

新增 `src/utils/shortcutCatalog.ts`，导出 `getShortcutCatalog(platform, translate, windowShortcut)`，返回按作用域分组的条目：`{ id, scope: "global" | "main" | "auxiliary", keys: string[], actionKey }`。

- 主窗口三个动作的 `keys` 直接取自 `getMainWindowShortcutKeys(action, platform)`。
- 全局显示/隐藏主窗口的按键取自当前设置的 `windowShortcut`，经 `formatWindowShortcut` 格式化。
- 其余条目（数字选择、删除、方向键、Enter / Shift+Enter、Esc 分层、聚焦搜索、各辅助窗口的 Esc 等）显式声明键位，键位字符串与 `keyboardNavigation.ts` 和各窗口 `keydown` 处理中的实际按键一致。

新增契约测试 `tests/shortcutCatalog.test.mjs`：目录中主窗口动作的 keycap 与 `mainWindowShortcuts.ts` 逐项相等；显式条目引用的键名在对应处理模块中存在。

### 2. 只读分组放在「行为」页

新增 `src/components/preferences/ShortcutReferenceGroup.tsx`，渲染为 `SettingsGroup`（标题「快捷键」），内部是按作用域分段的只读两列表格：动作与按键。复用 `PreferenceRow` 的视觉语义与 keycap 样式，不渲染任何保存反馈控件。

放在 `WindowShortcutRow` 所在分组之后、检查更新分组之前，因为它与「窗口快捷键」是同一关注点的延伸。

备选：新增独立页面。否决——设置中心已是六页，只读内容不值得一个目的地；等做自定义快捷键时再升级为独立页。

### 3. 进入搜索索引

在 `SETTING_DEFINITIONS` 新增 `general.shortcut-reference`，`destinationId` 为 `general`，别名为三语的「快捷键 / shortcut / ショートカット / キー」以及常见键位字符串（如 `⌘F`、`Ctrl+F`、`Shift+Enter`、`Esc`）。搜索命中后聚焦目标为分组标题，标题带 `preferenceFocusTargetId("general.shortcut-reference")`。只读条目没有保存状态，`preferenceSaveController` 不介入。

### 4. 与 v1.0.1 其它 change 的衔接

`enhance-v1-0-1-image-viewer` 若采纳查看器复制与另存为按键，以及 `add-timed-capture-pause` 的托盘菜单项，在本 change 的收尾任务中补入目录。目录缺失按键是文档缺陷，由契约测试与任务清单共同约束。

## Risks / Trade-offs

- [目录与实现漂移] → 主窗口 keycap 派生自同一数据源，显式条目由契约测试对照处理模块。
- [「行为」页变长] → 只读分组使用紧凑表格，保留既有滚动与焦点行为，以 `tests/preferencesSettingsCenter.test.mjs` 回归。
- [三语动作名冗长撑高] → 文案控制在短语级，两主题三语核对。
- [搜索别名维护成本] → 别名随条目声明在目录中，与条目同处修改。

## Implementation Notes（2027-01-01）

实现时相对上文做了以下调整，均不改变规格要求：

1. `preferencesNavigation.ts` 的实际位置是 `src/components/preferences/`（proposal 写在 `src/` 下），`SETTING_DEFINITIONS` 在该文件内扩展。
2. `getShortcutCatalog(platform, windowShortcut)` 不接收 `translate`：目录返回 `actionKey` / `titleKey`，由组件翻译。目录因此是纯数据，契约测试无需词典即可加载。返回值按作用域分组（`{ scope, titleKey, entries }`），每条为 `{ id, actionKey, keys }`。
3. `⇧ Enter` / `Shift Enter` 与 `⌘ F` / `Ctrl F` 按平台显示符号，与 footer 和全局快捷键的符号约定一致；`Delete` / `Backspace` 显示为 `Delete ⌫`，`⌫` 与 footer 清空历史的 keycap 相同。分组预览内的 `Enter` 与 `Shift+Enter` 分两行，复制仅复制一行复用主列表的「仅复制」文案。
4. 搜索别名声明在 `SETTING_DEFINITIONS`（与其它设置一致），而不是挂在目录条目上；`tests/shortcutCatalog.test.mjs` 断言 `Shift+Enter`、`⌘F`、`Ctrl+F`、`Esc` 四个别名都对应目录里真实存在的键位。新条目紧跟 `general.window-shortcut`，其余条目的相对顺序与焦点目标不变。
5. 只读分组没有控件，`activateResult` 在找不到控件时回退聚焦 `h2[tabindex='-1']`；`SettingsGroup` 新增可选 `focusableTitle`，只有本分组打开，`general.desktop-capabilities` 等既有条目的焦点行为不变。
6. 浏览器模拟发现：分组高 669px 超过 820×600 窗口的 564px 内容区，`scrollIntoView({ block: "center" })` 在 WebKit 上会把标题推出视口约 52px，Chromium 对超高元素会自动顶对齐而 WebKit 不会。`activateResult` 现以 `contentRef` 比较目标高度，不低于内容区时改用 `block: "start"`；既有行与分组都远低于该高度，仍走 `center`。
7. 英日动作名初稿在 Windows 列宽下折成两行，已压缩到单行预算（英文不超过约 62 字符、日文不超过约 32 字），三语在 mac/win 两种列宽下均无换行。
8. 「其它窗口」只列 roadmap 已核实清单中的 Esc：图片查看器、文本操作窗口、关于、偏好设置。偏好设置搜索框内的 Esc（有关键词时清除搜索）不在清单内，未列入。
9. 任务 3.3 未执行：`enhance-v1-0-1-image-viewer` 的 `⌘C` / `Ctrl+C` 与 `⌘S` / `Ctrl+S` 已在其 design 第 5 节定稿但尚未实现（且 `⌘C` 可能因原生冲突裁掉），`add-timed-capture-pause` 只新增托盘菜单项、不引入按键。目录不提前列未实现的按键；两者实现后在 `auxiliary` 作用域补入并重跑契约测试。
