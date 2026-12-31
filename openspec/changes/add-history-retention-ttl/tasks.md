## 1. 设置与契约

- [ ] 1.1 在 `AppSettings` 新增 `history_retention_days`（camelCase `historyRetentionDays`，`#[serde(default)]`），`sanitize` 把非 0 / 7 / 30 / 90 的值归为 0；单测覆盖默认值、合法档位与非法值。
- [ ] 1.2 前端同步：`src/types.ts`、`DEFAULT_SETTINGS` 与 `normalizeSettings` 镜像同一规则；扩展 `tests/` 中的设置契约测试。
- [ ] 1.3 在偏好设置「历史」页「保留上限」分组新增「保留期限」下拉，复用即时保存、串行队列与失败回滚；`SETTING_DEFINITIONS` 新增 `history.retention-days` 并补齐三语别名与文案，文案说明置顶不受影响且删除不可恢复。

## 2. 清理逻辑

- [ ] 2.1 为 `trim_history_result` 增加可空截止时间参数，在同一次遍历中先按 `lastCopiedAt` 删除超期普通历史，再按条数截断；置顶永不因期限删除。
- [ ] 2.2 让启动、设置保存与新采集提交后的条数裁剪传入当前截止时间；确认删除以 remove delta 广播，未引用图片资源回收与缓存失效复用手动删除路径；打开的预览指向被删条目时按既有规则关闭。
- [ ] 2.3 单测覆盖：等于阈值保留、早于阈值删除、重复复制刷新时间、很久以前的置顶、默认 0 不删除、三档边界。
- [ ] 2.4 核对 CLI 不触发清理且读同一 SQLite 后可见结果一致；核对 `--history-path` JSON 路径的行为并写入文档。

## 3. 验证与文档

- [ ] 3.1 运行 `pnpm run check`、`node --test tests/*.test.mjs`、`pnpm run cli:test`、`git diff --check` 与 `openspec validate add-history-retention-ttl --strict --no-interactive`，在 `verification.md` 记录结果。
- [ ] 3.2 macOS 原生：设置即时保存与重启生效、降低档位后预览关闭、三语两主题；用隔离配置与合成历史验证 7 天清理，不动真实历史。
- [ ] 3.3 Windows 并入 v1.0.0 遗留矩阵；记录 5000 条历史下清理的耗时数量级。
- [ ] 3.4 更新 `PRODUCT.md`、`AGENTS.md` 设置字段与 `README.md` 中英「主要功能」「数据与隐私」；官网三语 changelog 与 `llms.txt` 在公开发布前更新。
