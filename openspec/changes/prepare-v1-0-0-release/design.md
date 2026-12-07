## Context

v1.0.0 开发期间先通过 `sqlite-history` 构建候选包。2026-12-07，Watson 确认将 SQLite 作为 v1.0.0 的默认剪贴板历史存储。

## Goals / Non-Goals

构建带 SHA-256 的候选包，收集真实安装、升级、不丢写和回退证据。保留当前公开下载入口直到发布授权。

## Decisions

- 以同一源提交的三平台构建为候选。macOS ARM64 构建 DMG，Windows x64 构建 MSI/NSIS，Linux x86_64 构建 DEB/AppImage。每个平台附同版本 CLI 并校验。
- Windows 交叉编译是源兼容证据。原生运行需记录 OS、架构／模拟状态、WebView2、DPI 和多屏。Linux 区分 X11、XWayland 与命名 Wayland compositor。
- 目录内核对运行的 CLI 版本、桌面版本、资产命名、SHA-256 和安装器副本。签名状态由平台工具查验。
- 将现有 `sqlite-history` 纳入 Cargo 默认特性，让普通源码构建、候选流水线和正式发布共用同一套配置。保留 `--no-default-features` 供开发排查。
- 桌面和 CLI 首次读取默认库时复用已有迁移逻辑，使用 `history-v1/history.sqlite3` 和独立的图片资源目录。显式 `--history-path` 或 `MCLIP_HISTORY_PATH` 继续选择 JSON。回退时可先用 `mclip-cli export-v02 --directory PATH` 导出升级后的历史。
- 正式发布前由发布负责人确认平台范围、容量、签名状态和公开资产。

## Risks / Trade-offs

未签名的候选仍可用于隔离环境验收，Gatekeeper、SmartScreen 及签名表现单独记录。
