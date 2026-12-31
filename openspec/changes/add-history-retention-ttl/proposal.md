## Why

历史只有条数上限，没有时间上限。用户无法让旧记录自动消失：一条半年前复制的令牌、临时路径或一次性内容，只要没被顶出上限就一直在。v1.0.0 方案的「后续候选」已列出「普通历史 TTL」，进入条件是存储后端稳定；v1.0.0 已默认启用 SQLite，条件已满足。

## What Changes

- 新设置 `historyRetentionDays`：`0` 为不启用（默认），可选 7、30、90 天。
- 普通历史中 `lastCopiedAt` 早于阈值的条目被删除；置顶条目永不因保留期限删除。
- 清理与条数裁剪在同一入口执行：启动、设置保存和每次成功采集提交后触发。
- 被删除的图片条目走与手动删除相同的资源清理与缓存失效。
- 偏好设置「历史」页新增「保留期限」下拉，文案说明置顶不受影响且删除不可恢复。
- CLI 读同一 SQLite，可见结果自动一致；保留期限只由桌面应用执行。

## Capabilities

### New Capabilities

- `history-retention-ttl`：按时间清理普通历史的设置、判定、触发与置顶保护。

### Modified Capabilities

## Impact

- Rust：`src-tauri/src/settings.rs`（`AppSettings` 与 `sanitize`）、`history.rs` 的 `trim_history_result` 与 `trim_history_to_max`、`desktop_state.rs` 的 `trim_history`、未引用图片资源清理路径。
- 前端：`src/types.ts`、`src/constants.ts`、`src/utils/settings.ts` 的 `normalizeSettings`、`PreferencesWindow.tsx` 历史页、`preferencesNavigation.ts`、三语词典。
- 设置文件新增可选字段：v1.0.0 回退读取不报错；回退期间保存设置会丢弃该字段。
- 不改 SQLite 结构、CLI 命令或事件名。规划见 [v1.0.1 开发范围](../../../docs/v1.0.1-roadmap.md)。
