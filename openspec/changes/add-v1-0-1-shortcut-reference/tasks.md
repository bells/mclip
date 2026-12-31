## 1. 目录与组件

- [ ] 1.1 新增 `src/utils/shortcutCatalog.ts`：主窗口三个动作的 keycap 取自 `getMainWindowShortcutKeys`，全局条目取自 `windowShortcut` 并经 `formatWindowShortcut` 格式化，其余条目显式声明并与 `keyboardNavigation.ts`、各辅助窗口的 `keydown` 处理逐项对照。
- [ ] 1.2 新增 `tests/shortcutCatalog.test.mjs`：目录主窗口 keycap 与 `mainWindowShortcuts.ts` 逐项相等，显式条目的键名在对应处理模块中存在。
- [ ] 1.3 新增 `src/components/preferences/ShortcutReferenceGroup.tsx`，以紧凑只读表格渲染，复用 keycap 样式，置于 `general` 页 `WindowShortcutRow` 所在分组之后；补齐中、英、日动作名。

## 2. 搜索索引与回归

- [ ] 2.1 在 `SETTING_DEFINITIONS` 新增 `general.shortcut-reference`，别名含三语「快捷键」与常见键位；命中后聚焦分组标题，不接入 `preferenceSaveController`。
- [ ] 2.2 扩展 `tests/preferencesSettingsCenter.test.mjs`：三语搜索可达、按键别名可达、既有结果与焦点目标不变；以 `tests/preferencesGeneralLayout.test.mjs` 确认「行为」页布局与滚动不回归。

## 3. 验证与文档

- [ ] 3.1 运行 `pnpm run check`、`node --test tests/*.test.mjs`、`git diff --check` 与 `openspec validate add-v1-0-1-shortcut-reference --strict --no-interactive`，在 `verification.md` 记录结果。
- [ ] 3.2 macOS 原生：三语两主题下分组可读、搜索可到达、焦点正确；Windows 并入 v1.0.0 遗留矩阵。
- [ ] 3.3 在 `enhance-v1-0-1-image-viewer` 与 `add-timed-capture-pause` 的按键定稿后补入目录条目，并重跑 1.2 的契约测试。
- [ ] 3.4 更新 `PRODUCT.md` 偏好设置描述与 `README.md` 中英「主要功能」；官网三语 changelog 在公开发布前更新。
