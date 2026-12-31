## Context

普通历史的保留目前只由条数上限决定：`DesktopStateRepository::trim_history(max)` 通过 `mutate_history` 调用纯函数 `trim_history_result`，在设置保存与新采集提交后执行；删除的条目以 remove delta 广播，未引用的图片资源由 `cleanup_unreferenced_image_paths` 回收并使缓存失效。置顶条目不计入普通历史上限。

设置由 `settings.rs` 的 `AppSettings` 持久化为 camelCase JSON，`sanitize` 在 Rust 侧收敛边界，前端 `normalizeSettings` 做镜像。`AppSettings` 没有 `deny_unknown_fields`，未知字段在反序列化时被忽略。偏好设置「历史」页已有「保留上限」分组与 `SettingsSelectField` 组件，设置中心的 `SETTING_DEFINITIONS` 为每个设置提供搜索别名。

CLI 与桌面共用 `history-v1/history.sqlite3`，但不执行条数裁剪。

## Goals / Non-Goals

**Goals:**

- 让旧历史按时间自动消失，默认不改变现有行为。
- 置顶永不因保留期限删除。
- 清理复用条数裁剪的入口、广播与资源回收，不引入第二套删除路径。

**Non-Goals:**

- 预计清理数量（可按需在本 change 内追加）。
- 按类型分别设置期限。
- CLI 触发清理或新增命令。
- `--history-path` JSON 路径的清理。
- 对敏感条目单独的期限。

## Decisions

### 1. 默认关闭，三档固定值

`historyRetentionDays: u32`，默认 `0`（不启用），合法值为 0、7、30、90。`sanitize` 把其它值归为 0，前端 `normalizeSettings` 镜像。不做任意天数输入：三档覆盖「一周内」「一月内」「一季度内」的常见心智，也避免自由输入带来的边界问题。

备选：默认 30 天。否决——升级后用户的历史被静默删除不可接受；默认关闭是 v1.0.0 候选已写定的进入条件。

### 2. 判定基于 `lastCopiedAt`，保护置顶

普通历史中 `lastCopiedAt` 早于「当前时间减去保留天数」（精确到毫秒）的条目被删除；等于或晚于阈值的保留。置顶条目无论时间都不删除。沿用 `lastCopiedAt` 而不是首次复制时间，与去重时「重复复制更新时间」的现有语义一致：仍在使用的内容不会被清理。

### 3. 并入条数裁剪的同一入口

`trim_history_result` 增加可空的截止时间参数，在同一次遍历中先按时间删除超期的普通历史，再按条数截断。所有已调用条数裁剪的位置——启动、设置保存、新采集提交——因此自动执行保留期限清理，删除同样以 remove delta 广播并触发未引用图片资源回收与缓存失效。5000 条下的遍历是 O(n)，与现有条数裁剪同量级，不额外节流；若实测成本显著再加最小间隔。

备选：独立定时任务。否决——桌面已有确定的裁剪入口，独立定时器会带来与采集、CLI 写入的并发复杂度。

### 4. 设置页呈现

「历史」页「保留上限」分组新增「保留期限」`SettingsSelectField`，选项为「不启用 / 7 天 / 30 天 / 90 天」，描述文案说明「置顶不受影响；超期的普通历史会被删除，无法恢复」。立即保存并复用串行保存队列与失败回滚。`SETTING_DEFINITIONS` 新增 `history.retention-days`，别名含「保留期限 / 期限 / retention / TTL」。

从一档切换到更小档位时立即清理，不弹二次确认：这是用户显式选择的设置，文案已说明后果，与降低条数上限的既有行为一致。

### 5. CLI 与回退

- CLI 读同一 SQLite，桌面执行清理后 CLI 可见结果自动一致。CLI 不执行清理，与条数裁剪的现状一致；实现时核对并写明。
- v1.0.0 回退：反序列化忽略 `historyRetentionDays`，读取不报错；回退期间保存设置会用 v1.0.0 的结构体重写文件，该字段丢失，再次升级后回到默认 0。可接受，文档说明。

### 6. 日志

清理时记录 reason code、档位与删除条数，不记录条目内容、来源应用或路径。

## Risks / Trade-offs

- [用户开启后旧历史被静默删除] → 默认关闭；文案明确「删除、无法恢复、置顶不受影响」。
- [降低档位立即触发大量删除] → 与设置文案一致；删除以 remove delta 广播，打开的预览按既有失效规则关闭。
- [与 CLI 写入并发] → 走 `mutate_history` 的既有写锁与 busy 处理。
- [回退期间字段丢失] → 记录为已知回退行为。
- [图片资源回收竞态] → 复用手动删除的回收路径与缓存失效。
