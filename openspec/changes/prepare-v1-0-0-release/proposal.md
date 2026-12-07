## Why

v1.0.0 将默认剪贴板历史切换到 SQLite。候选包、三平台原生行为、本地数据恢复和正式发布各自需要可复验的证据。

## What Changes

- 同步候选源版本并构建三平台桌面和 CLI 制品。
- 让普通构建中的桌面和 CLI 共用 SQLite，并保留旧 JSON 迁移、显式 JSON 路径和回退导出。
- 验证安装、旧版升级、暂停、文件粘贴、CLI 与回退。
- 保留发布负责人对远端 tag、正式制品及公开发布的授权。

## Capabilities

### New Capabilities

- `v1-0-0-release-readiness`：候选包证据与发布门禁。

### Modified Capabilities

## Impact

影响 Rust 默认构建、GitHub Actions、版本镜像、支持矩阵和候选包验证文档。
