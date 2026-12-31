## Why

MClip 的快捷键散落在 footer keycap、`App.tsx`、`keyboardNavigation.ts` 与 README 中，没有一处可以查全。用户只能靠试，或在文档里翻找。

## What Changes

- 偏好设置「行为」页在「窗口快捷键」行所在分组之后新增只读的「快捷键」分组，按全局、主窗口、其它窗口三个作用域列出已支持的按键。
- 平台相关按键按当前平台显示符号，复用既有格式化逻辑。
- 主窗口三个动作的 keycap 从 `src/utils/mainWindowShortcuts.ts` 派生，不手抄；其余条目显式声明键位与三语动作名，并由契约测试对照实际处理模块。
- 目录条目进入设置中心搜索索引，命中后滚动到分组并聚焦标题，不显示保存反馈。
- v1.0.1 新增的按键（定时暂停托盘菜单、图片查看器按键）同步进入目录。
- 不做自定义应用内快捷键。

## Capabilities

### New Capabilities

- `shortcut-reference`：偏好设置中只读的快捷键目录、数据来源与搜索可达性。

### Modified Capabilities

## Impact

- 纯前端：新增 `src/utils/shortcutCatalog.ts` 与 `src/components/preferences/ShortcutReferenceGroup.tsx`；`PreferencesWindow.tsx` 的 `general` 页、`preferencesNavigation.ts` 的 `SETTING_DEFINITIONS`、三语词典。
- 新增契约测试 `tests/shortcutCatalog.test.mjs`，保证目录中主窗口 keycap 与 `mainWindowShortcuts.ts` 一致。
- 不改 Rust、窗口、事件或权限。目录的最终完整性依赖 `enhance-v1-0-1-image-viewer` 与 `add-timed-capture-pause` 的按键定稿。规划见 [v1.0.1 开发范围](../../../docs/v1.0.1-roadmap.md)。
