## Purpose

按时间清理普通历史：保留期限设置、判定规则、触发时机与置顶保护。

## ADDED Requirements

### Requirement: 保留期限设置

系统 MUST 提供保留期限设置 `historyRetentionDays`，默认值为 `0`（不启用），合法值为 0、7、30、90。其它值在加载时 MUST 归为 0。

#### Scenario: 默认不启用

- **GIVEN** 升级前不存在该设置
- **WHEN** 应用加载设置
- **THEN** `historyRetentionDays` 为 0，历史不因时间被删除

#### Scenario: 选择档位

- **WHEN** 用户在「偏好设置 → 历史」选择 30 天
- **THEN** 设置立即保存，重启后仍为 30

#### Scenario: 非法值

- **GIVEN** 设置文件中 `historyRetentionDays` 为 45
- **WHEN** 应用加载设置
- **THEN** 值归为 0

#### Scenario: 搜索可达

- **WHEN** 用户在设置中心搜索「保留期限」、`retention` 或 `TTL`
- **THEN** 结果包含「保留期限」

### Requirement: 超期的普通历史被删除

保留期限启用时，系统 MUST 删除 `lastCopiedAt` 早于「当前时间减去保留天数」的普通历史条目。默认关闭时 MUST NOT 删除任何条目。

#### Scenario: 刚好超过期限

- **GIVEN** 保留期限为 7 天，一条普通历史的 `lastCopiedAt` 是 8 天前
- **WHEN** 清理执行
- **THEN** 该条目被删除

#### Scenario: 未超过期限

- **GIVEN** 保留期限为 7 天，一条普通历史的 `lastCopiedAt` 是 6 天前
- **WHEN** 清理执行
- **THEN** 该条目保留

#### Scenario: 重复复制刷新时间

- **GIVEN** 保留期限为 7 天，一条 10 天前的历史今天被再次复制
- **WHEN** 清理执行
- **THEN** 该条目保留

### Requirement: 置顶不因保留期限删除

置顶条目 MUST NOT 因保留期限被删除，无论其 `lastCopiedAt` 何时。

#### Scenario: 很久以前的置顶

- **GIVEN** 保留期限为 7 天，一条置顶的 `lastCopiedAt` 是 60 天前
- **WHEN** 清理执行
- **THEN** 该置顶保留

### Requirement: 清理在既有裁剪时机执行

保留期限清理 MUST 与条数裁剪在同一入口执行，覆盖启动、设置保存与新采集提交之后。被删除的图片条目 MUST 走与手动删除相同的资源回收与缓存失效。

#### Scenario: 启动时清理

- **GIVEN** 保留期限为 30 天，应用未运行期间有历史已超期
- **WHEN** 应用启动并加载历史
- **THEN** 超期的普通历史被删除

#### Scenario: 降低档位立即生效

- **GIVEN** 保留期限为 90 天
- **WHEN** 用户改为 7 天
- **THEN** 超过 7 天的普通历史被删除，指向被删条目的打开预览随之关闭

#### Scenario: 图片资源回收

- **WHEN** 一条图片历史因保留期限被删除
- **THEN** 其图片资源按手动删除的规则回收，缓存中的对应条目失效

### Requirement: 保留期限的 CLI 与回退边界

保留期限 MUST 只由桌面应用执行。用 v1.0.0 读取含该字段的设置文件 MUST NOT 报错。

#### Scenario: CLI 可见结果一致

- **WHEN** 桌面执行清理后运行 `mclip-cli list`
- **THEN** 已删除的条目不再出现

#### Scenario: 回退读取

- **GIVEN** 设置文件含 `historyRetentionDays`
- **WHEN** 用 v1.0.0 启动
- **THEN** 设置加载成功，字段被忽略

### Requirement: 清理日志不含内容

保留期限清理 MUST 只记录 reason code、档位与删除条数，MUST NOT 记录条目内容、来源应用或路径。

#### Scenario: 日志内容

- **WHEN** 一次清理删除了 12 条普通历史
- **THEN** 日志只包含 reason code、档位与数字 12
