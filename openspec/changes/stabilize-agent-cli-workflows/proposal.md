## Why

终端与 Agent 需要从本地历史稳定选取数据，并在现有脚本继续工作的前提下进行显式变换和写回。

## What Changes

- 增加按最近复制时间选择的 `get --latest`，支持类型筛选。
- 分开默认历史和显式 JSON 路径的保留规则。
- 默认查询只匹配可展示数据。以真实 CLI 验证读取、变换和显式写回的入口与退出码。

## Capabilities

### New Capabilities

- `cli-compatible-search`：最近记录选择、历史路径隔离和兼容输出。

### Modified Capabilities

## Impact

影响 `mclip-cli`、本地存储查询以及 README 和官网的管道使用指南。统一本地检索与 M2 共享匹配实现。
