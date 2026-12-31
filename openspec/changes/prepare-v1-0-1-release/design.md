## Context

v1.0.0 的发布流程已确立：根 `package.json` 是版本来源，Tauri 通过 `"version": "../package.json"` 读取；`site/package.json`、`Cargo.toml` 与 `Cargo.lock`、`src/constants.ts` 回退值需同步。release 工作流在推送 `refs/tags/v*` 后生成 Draft，每个 runner 构建并上传对应平台的 `mclip-cli` 与 `.sha256`，发布前校验 tag 版本与 `package.json` 一致。官网在 Release 与安装包公开后才更新 `site/src/releases.ts` 的 `publicReleaseVersion`。

OpenSpec 索引显示多个 change 清单完成但未归档，v1.0.0 自身仍有 macOS / Windows / Linux 原生安装验收未勾选。清单完成、严格校验、规格同步、归档、原生证据和公开发布是不同状态。

## Goals / Non-Goals

**Goals:**

- 用同一源提交产出三平台候选包并完成同一 Release 的资产验证。
- 把 v1.0.1 新增原生场景与 v1.0.0 遗留矩阵合并为一轮验收。
- 让文档、官网与 OpenSpec 索引反映真实状态。

**Non-Goals:**

- 自动更新、代码签名与公证。
- 修复 v1.0.0 遗留的非 v1.0.1 功能缺陷（按具体问题另行登记）。

## Decisions

### 1. 前置门禁按 change 逐个核对

发布前逐个确认七个功能 change，以及 `add-linux-desktop-support` 的任务 2.4（Linux signature-first 轮询，由 Watson 于 2026-12-31 决定纳入）：实现任务已勾选、`verification.md` 记录了自动化结果、原生任务按矩阵逐场景记录。任何原生任务不得从构建结果或交叉编译勾选。P1 的 `bound-v1-0-1-text-capture` 与 `add-history-retention-ttl` 若未就绪，由发布负责人决定整体后移到 v1.0.2，不带半成品进入候选包。

任务 2.4 沿用该 change 既有的规格（`linux-desktop-runtime` 要求签名未变时不读取完整 payload），不新建 change 或 delta。它的证据依赖 X11 与命名 Wayland 会话；取不到证据时保持未勾选并在 Release 说明中如实声明，不以 macOS 或 Windows 结果推断。

### 2. 原生验收合并为一轮

以 v1.0.0 遗留矩阵为底表，加入 v1.0.1 的新增场景：详情元信息与大文本、复制路径、搜索高亮、快捷键目录、托盘定时暂停、查看器另存为与复制、保留期限、超限文本、Linux signature-first 轮询。每条记录平台、会话、主题、语言与结果；缺项保持未勾选，不从 macOS 或 Windows 推断 Linux。

### 3. 版本对齐与回退

- 版本来源只有根 `package.json`；`site/package.json`、`Cargo.toml`、`Cargo.lock` 与 `src/constants.ts` 回退值同步到 1.0.1，release 工作流校验一致性。
- 无数据迁移。v1.0.1 只向 `capture-state.json` 与 `settings.json` 新增可选字段；回退到 v1.0.0 时未知字段被忽略：定时暂停退化为无限期暂停，保留期限设置丢失并回到默认关闭。回退期间保存设置会用旧结构体重写文件。
- 文本采集上限只影响新采集，回退后恢复无上限。

### 4. OpenSpec 状态对齐

发布前归档清单完成且规格已同步的 change；原生验收仍有缺口的 change 保留活动状态并在索引中注明。运行 `openspec validate --all --strict --no-interactive` 作为门禁。

### 5. 发布与官网

- 推送 `refs/tags/v1.0.1` 生成 Draft；从同一 Release 下载并验证 macOS ARM64、Windows x64、Linux x64 的 CLI 二进制及各自 `.sha256`，Linux 同时核对 DEB 与 AppImage。
- Release body 同时提示 macOS 未 notarize 与 Windows 未签名，并概述文本采集上限与保留期限两条行为变化。
- 确认 Release 与安装包公开后，更新 `publicReleaseVersion` 为 1.0.1、部署官网并执行 `pnpm run site:indexnow`，再验证公开安装脚本对最新 Release 的下载与校验。

## Risks / Trade-offs

- [原生验收窗口不足] → 缺项保持未勾选并在 Release 说明中如实声明；不以交叉编译或浏览器 mock 替代。
- [signature-first 的签名来源未定稿] → 实现前先在 `add-linux-desktop-support` 的 design 中补签名机制；若无法在 Linux 会话取证，保持未勾选并如实声明。
- [P1 change 拖延整体] → 允许负责人决定整体后移，不带半成品。
- [回退丢失新字段] → 记录为已知回退行为，不影响历史数据。
- [归档引入规格冲突] → `capture-pause` 与 `timed-capture-pause` 等相关 delta 在显式同步时按各 design 协调。
