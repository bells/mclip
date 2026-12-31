## Why

v1.0.1 带九项功能变更，其中定时暂停修改采集状态机，保留期限与文本上限改变历史数据的去留。候选包、三平台原生行为、文档对齐和正式发布各自需要可复验的证据；v1.0.0 遗留的原生验收矩阵也应与新增场景合并为同一轮，而不是再欠一轮。

## What Changes

- 对齐源版本到 1.0.1 并构建三平台桌面与 CLI 制品。
- 以七个功能 change 与 Linux signature-first 轮询（`add-linux-desktop-support` 任务 2.4）的实现与自动化验证为前置门禁，原生证据按合并矩阵逐场景记录。
- 对齐 OpenSpec 状态：归档清单完成的 change，保留原生验收缺口记录。
- 同步 README、PRODUCT、AGENTS、memory、`llms.txt` 与三语 changelog。
- 保留发布负责人对远端 tag、正式制品与公开发布的授权。

## Capabilities

### New Capabilities

- `v1-0-1-release-readiness`：v1.0.1 的候选包证据、前置门禁与发布授权。

### Modified Capabilities

## Impact

- 影响版本清单、GitHub Actions release 工作流、官网下载入口、OpenSpec 索引与公开文档。
- 不改变历史数据格式：`capture-state.json` 与 `settings.json` 只新增 v1.0.0 可忽略的可选字段。
- 规划见 [v1.0.1 开发范围](../../../docs/v1.0.1-roadmap.md)，上一版本的流程见 [v1.0.0 发布准备](../prepare-v1-0-0-release/proposal.md)。
