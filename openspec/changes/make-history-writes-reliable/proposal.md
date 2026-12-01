## Why

桌面和 CLI 使用各自读到的 JSON 快照改写文件。并发时两次写入都可能返回成功，最后一次却会覆盖先提交的记录。v1.0.0 需要先验证并消除这类丢写，再扩大历史容量。

## What Changes

- 用隔离合成数据注册旧版丢写回归，固定发布构建的性能采样口径。
- 让桌面和 CLI 共用可恢复的本地写事务，保留历史排序、去重、置顶及现有 CLI 输出。
- 核对旧历史、设置和图片资产后再启用新存储，保留原文件并验证回退。

## Capabilities

### New Capabilities

- `reliable-history-storage`：并发提交、迁移与恢复时的历史行为。

### Modified Capabilities

## Impact

涉及 Rust 历史模型、桌面仓储、CLI、图片缓存和三平台构建。本 change 保留 200 条默认值及 1,000 条普通历史上限，分页、统一检索与容量提升由后续 change 承接。
