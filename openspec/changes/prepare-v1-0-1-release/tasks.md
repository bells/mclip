## 1. 前置门禁

- [ ] 1.1 逐个核对 `refine-v1-0-1-text-and-file-detail`、`highlight-v1-0-1-search-matches`、`add-v1-0-1-shortcut-reference`、`enhance-v1-0-1-image-viewer`、`add-timed-capture-pause`、`bound-v1-0-1-text-capture`、`add-history-retention-ttl` 的实现任务与 `verification.md` 自动化结果，以及 `add-linux-desktop-support` 任务 2.4 的实现；未就绪的 P1 change 由发布负责人决定是否整体后移。
- [ ] 1.2 运行 `openspec validate --all --strict --no-interactive`、`pnpm run check`、`node --test tests/*.test.mjs`、`pnpm run cli:test`、`pnpm run site:test`、`pnpm run site:build` 与 `git diff --check`。
- [ ] 1.3 在 macOS 上运行 `XWIN_ARCH=x86_64 cargo xwin check --locked --manifest-path src-tauri/Cargo.toml --target x86_64-pc-windows-msvc --all-targets`，记录为源兼容证据而非 Windows 运行证据。
- [ ] 1.4 核对 `add-linux-desktop-support` 任务 2.4（Linux signature-first polling）已实现，并在 X11 与命名 Wayland 会话记录未变化周期不读取完整 payload 的证据；未取得证据则保持未勾选，文档不描述为已完成。

## 2. 原生验收（合并矩阵）

- [ ] 2.1 以 v1.0.0 遗留矩阵为底表加入 v1.0.1 新增场景，建立 macOS、Windows、Linux X11/XWayland 与命名 Wayland 会话的逐场景记录表。
- [ ] 2.2 macOS：安装升级、七个功能的原生场景、托盘定时暂停到期恢复、另存为对话框、保留期限清理（隔离配置）、三语两主题。
- [ ] 2.3 Windows：MSI/NSIS、WebView2、混合 DPI 下的对话框定位、托盘子菜单、定时器恢复精度、文件路径粘贴语义。
- [ ] 2.4 Linux：DEB/AppImage、平铺托盘菜单、对话框可用性、超限文本轮询行为、signature-first 轮询在未变化周期不读取完整 payload；按会话记录可用与降级。
- [ ] 2.5 缺项保持未勾选并汇总到 Release 说明，不从构建结果或 mock 推断。

## 3. 版本与文档对齐

- [ ] 3.1 将 `package.json`、`site/package.json`、`src-tauri/Cargo.toml` 与 `Cargo.lock`、`src/constants.ts` 版本回退值对齐为 1.0.1。
- [ ] 3.2 更新 `README.md` 中英「What's new」「主要功能」「当前限制」「数据与隐私」、`PRODUCT.md`、`AGENTS.md` 核心体验与代码地图、`memory.md`、`site/public/llms.txt` 与三语 changelog。
- [ ] 3.3 归档清单完成且规格已同步的 change，更新 `openspec/README.md` 状态表与规划文档链接；原生验收仍有缺口的 change 保留活动状态并注明。

## 4. 发布

- [ ] 4.1 经发布负责人授权后推送 `refs/tags/v1.0.1`，生成 Draft。
- [ ] 4.2 从同一 Draft 下载并验证 macOS ARM64、Windows x64、Linux x64 的 `mclip-cli` 及 `.sha256`，Linux 同时核对 DEB 与 AppImage 非空。
- [ ] 4.3 Release body 提示 macOS 未 notarize、Windows 未签名，并概述文本采集上限与保留期限两条行为变化。
- [ ] 4.4 经发布负责人授权后公开发布。

## 5. 发布后

- [ ] 5.1 更新 `site/src/releases.ts` 的 `publicReleaseVersion` 为 1.0.1，部署官网并执行 `pnpm run site:indexnow`。
- [ ] 5.2 验证 `https://www.mclip.cn/install.sh` 对最新 Release 的下载与 SHA-256 校验。
- [ ] 5.3 在 `verification.md` 记录发布流水线、资产验证与未完成的原生项。
