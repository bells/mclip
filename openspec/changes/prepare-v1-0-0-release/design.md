## Context

稳定公开版本为 v0.2.0。候选源版本为 1.0.0，CI 产物在 Actions 中供验收。SQLite 候选通过 `sqlite-history` 构建特性启用。

## Goals / Non-Goals

构建带 SHA-256 的候选包，收集真实安装、升级、不丢写和回退证据。保留当前公开下载入口直到发布授权。

## Decisions

- 以同一源提交的三平台构建为候选。macOS ARM64 构建 DMG，Windows x64 构建 MSI/NSIS，Linux x86_64 构建 DEB/AppImage。每个平台附同版本 CLI 并校验。
- Windows 交叉编译是源兼容证据。原生运行需记录 OS、架构／模拟状态、WebView2、DPI 和多屏。Linux 区分 X11、XWayland 与命名 Wayland compositor。
- 目录内核对运行的 CLI 版本、桌面版本、资产命名、SHA-256 和安装器副本。签名状态由平台工具查验。
- 正式发布前由发布负责人确认平台范围、成本与签名状态，再决定启用 SQLite/容量及公开资产。

## Risks / Trade-offs

未签名的候选仍可用于隔离环境验收，Gatekeeper、SmartScreen 及签名表现单独记录。
