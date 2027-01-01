# OpenSpec 项目索引 / Project Index

[v1.0.0](https://github.com/bells/mclip/releases/tag/v1.0.0) 已于 2026-12-13 发布，源码版本为 `1.0.0`。查看 [v1.0.0 发布记录](changes/prepare-v1-0-0-release/verification.md#正式发布流水线) 和 [最新公开 Release](https://github.com/bells/mclip/releases/latest)。

MClip v1.0.0 was released on December 13, 2026. Native desktop checks are tracked separately.

## 阅读顺序 / Reading Order

1. [PRODUCT.md](../PRODUCT.md)：当前产品行为和支持边界 / product behavior and support boundaries.
2. [AGENTS.md](../AGENTS.md)：维护约束、代码地图、命令 / implementation rules, code map, and commands.
3. [project.md](project.md) 与 [config.yaml](config.yaml)：完整架构上下文与新产物的简明约定 / expanded context and artifact rules.
4. [specs/](specs/)：已经同步的规格基线 / synchronized specification baseline.
5. 对应 `changes/<name>/` 的 proposal、design、delta specs、tasks 和 verification：变更意图、实现进度与验收证据 / intended changes, implementation progress, and evidence.
6. [memory.md](../memory.md)：决策理由和历史故障，当前事实需核对代码与日期 / decision history, with current facts checked against code and dated records.

CodeGraph 可用于追踪源代码符号、调用关系与影响范围；结构索引、测试关联和源码阅读都不能代替执行验证。配置和 Markdown 文档直接阅读。不要把未找到测试关联解读为没有测试。

Use CodeGraph for source structure and call paths when available. Read configuration and Markdown directly. Graph test links are not coverage reports or runtime verification.

## v1.0.0 开发与验收

| 里程碑 | OpenSpec 记录 |
| --- | --- |
| M0／M1 基准与可靠性 | [任务](changes/make-history-writes-reliable/tasks.md) · [验证](changes/make-history-writes-reliable/verification.md) |
| 搜索与复制交互 | [任务](changes/refine-v1-clipboard-interactions/tasks.md) · [验证](changes/refine-v1-clipboard-interactions/verification.md) |
| M2 长历史 | [任务](changes/add-long-history-search/tasks.md) · [验证](changes/add-long-history-search/verification.md) |
| M3 托盘暂停 | [任务](changes/add-capture-pause/tasks.md) · [验证](changes/add-capture-pause/verification.md) |
| M4 CLI | [任务](changes/stabilize-agent-cli-workflows/tasks.md) · [验证](changes/stabilize-agent-cli-workflows/verification.md) |
| M5 候选包 | [任务](changes/prepare-v1-0-0-release/tasks.md) · [验证](changes/prepare-v1-0-0-release/verification.md) |

## 规格与状态 / Specs And Status

主规格目前包含 `appearance-settings`、`history-display`、`dialog-window-chrome`、`cli-distribution`。它们是已同步基线，不能单独代表当前代码的全部能力。置顶、隐私、文本操作、设置中心、Linux、日语、运行时性能和原生应用选择等能力，还需要结合下表中的 delta specs 阅读。

Main specs currently cover four synchronized capabilities. Read active deltas as well for subsequent implemented behavior. A checked task list, synchronized spec, archived change, and released artifact are distinct states. In particular, `complete` from `openspec list` describes task checkboxes, not universal native support.

以下进度是核对日期的快照；继续工作前运行 `openspec list --json` 并读取原始任务。文档对齐不会自动勾选、归档或发布。

The following is a dated snapshot. Refresh it from the CLI and source task lists before continuing work; documentation alignment does not complete, archive, or publish changes.

| Change / 任务入口 | 完成 / Total | 待核实事项 / Evidence boundary |
| --- | --- | --- |
| [refine-v1-0-1-text-and-file-detail](changes/refine-v1-0-1-text-and-file-detail/tasks.md) · [验证](changes/refine-v1-0-1-text-and-file-detail/verification.md) | 10/13 | 文本统计、复制路径与大文本详情已实现，自动化与浏览器模拟通过；2.3 去重副作用与 macOS/Windows 原生场景待执行 |
| [highlight-v1-0-1-search-matches](changes/highlight-v1-0-1-search-matches/tasks.md) · [验证](changes/highlight-v1-0-1-search-matches/verification.md) | 10/12 | v1.0.1 搜索命中高亮已实现，自动化门禁与 Chromium/WebKit 浏览器模拟通过；macOS 原生鼠标穿越与三语两主题辨识、Windows/Linux 渲染与行高待执行 |
| [add-v1-0-1-shortcut-reference](changes/add-v1-0-1-shortcut-reference/tasks.md) · [验证](changes/add-v1-0-1-shortcut-reference/verification.md) | 8/9 | v1.0.1 快捷键速查已实现，自动化门禁与 Chromium/WebKit 浏览器模拟通过；图片查看器 `⌘C` / `⇧⌘C` / `⌘S` 已补入目录（3.3），macOS 原生三语两主题与焦点呈现待执行 |
| [enhance-v1-0-1-image-viewer](changes/enhance-v1-0-1-image-viewer/tasks.md) · [验证](changes/enhance-v1-0-1-image-viewer/verification.md) | 10/13 | v1.0.1 图片查看器复制与另存为已实现，自动化门禁、cargo-xwin 与 Chromium/WebKit 浏览器模拟通过；三平台原生保存对话框、复制回填与 `⌘C` / `⌘S` 分发待验证 |
| [add-timed-capture-pause](changes/add-timed-capture-pause/tasks.md) · [验证](changes/add-timed-capture-pause/verification.md) | 11/14 | v1.0.1 定时暂停已实现，自动化门禁与 cargo-xwin 通过；三平台托盘子菜单与 Linux 平铺、到期恢复精度、重启保留的原生证据待记录，Linux 分支待 CI ubuntu job 确认 |
| [bound-v1-0-1-text-capture](changes/bound-v1-0-1-text-capture/tasks.md) | 0/10 | v1.0.1 单条文本采集上限；三平台超限处理与游标行为待验证 |
| [add-history-retention-ttl](changes/add-history-retention-ttl/tasks.md) | 0/11 | v1.0.1 保留期限；隔离配置下的清理、预览关闭与回退读取待验证 |
| [prepare-v1-0-1-release](changes/prepare-v1-0-1-release/tasks.md) | 0/19 | v1.0.1 前置门禁、合并原生矩阵、版本对齐与发布授权 |
| [prepare-v0-2-0-release](changes/prepare-v0-2-0-release/tasks.md) | 26/35 | 三平台 CI、tag、公开 Release 与同一 Release CLI/checksum 验证已完成；前置 waiver、原生安装验收和公开安装器实测仍开放 |
| [optimize-v0-2-0-performance-and-size](changes/optimize-v0-2-0-performance-and-size/tasks.md) | 23/28 | 自动化、打包与已记录性能证据完成；完整 macOS/Windows/Linux 原生响应验收仍开放 |
| [refine-v0-2-0-interface](changes/refine-v0-2-0-interface/tasks.md) | 17/31 | 实施与自动化证据已记录；主窗口、preview、六设置页、三语与三平台原生矩阵仍开放 |
| [optimize-pin-limits-and-display](changes/optimize-pin-limits-and-display/tasks.md) | 26/29 | 配置上限、Toast、普通编号和兼容 CLI metadata 已实施；三平台原生验收待完成 |
| [select-ignored-source-apps](changes/select-ignored-source-apps/tasks.md) | 6/6 | 清单完成；Windows/Linux 原生选择与运行时仍待验证，详见 verification |
| [modernize-node-pnpm-toolchain](changes/modernize-node-pnpm-toolchain/tasks.md) | 14/14 | 清单完成，尚未归档 |
| [refine-preferences-theme-and-image-viewer](changes/refine-preferences-theme-and-image-viewer/tasks.md) | 21/21 | 清单完成，尚未归档；不自动关闭旧 viewer change 的验收任务 |
| [sync-main-window-navigation-highlight](changes/sync-main-window-navigation-highlight/tasks.md) | 16/16 | 清单完成，尚未归档 |
| [optimize-history-preview-layout](changes/optimize-history-preview-layout/tasks.md) | 21/21 | 清单完成，尚未归档 |
| [add-main-brand-visibility-setting](changes/add-main-brand-visibility-setting/tasks.md) | 17/17 | 清单完成，尚未归档 |
| [refine-menu-bar-notebook-m-icon](changes/refine-menu-bar-notebook-m-icon/tasks.md) | 8/10 | macOS/Windows 菜单栏与托盘原生视觉验证 |
| [add-japanese-localization](changes/add-japanese-localization/tasks.md) | 32/35 | change 对应的 Windows 检查与七窗口日语原生验收；百度/头条针对根路径首页的重新验证（任务 8.4） |
| [add-linux-desktop-support](changes/add-linux-desktop-support/tasks.md) | 28/34 | signature-first polling（任务 2.4）纳入 v1.0.1；原生会话、打包安装、CLI ownership 及公开声明验收 |
| [optimize-preferences-settings-center](changes/optimize-preferences-settings-center/tasks.md) | 36/38 | macOS/Windows 完整设置中心 smoke |
| [add-text-quick-actions-and-pipelines](changes/add-text-quick-actions-and-pipelines/tasks.md) | 28/29 | macOS 原生操作与管道 smoke，保留其它平台边界 |
| [add-sensitive-content-protection](changes/add-sensitive-content-protection/tasks.md) | 30/32 | macOS/Windows 遮罩与来源排除、X11/Wayland 能力证据 |
| [add-pinned-history-items](changes/add-pinned-history-items/tasks.md) | 29/30 | macOS 安装包的置顶完整行为 smoke |
| [optimize-v0-1-1-runtime-performance](changes/optimize-v0-1-1-runtime-performance/tasks.md) | 39/41 | 精确 macOS 跨窗口路径与 Windows 性能/原生协议 |
| [add-fullscreen-image-viewer](changes/add-fullscreen-image-viewer/tasks.md) | 13/16 | 历史 change 中自动化及两平台原生验收仍未勾选，需核对后续证据 |
| [optimize-v0-1-1-experience](changes/optimize-v0-1-1-experience/tasks.md) | 20/23 | 以原始清单中的剩余验证任务为准 |
| [add-cli-version-and-update-management](changes/add-cli-version-and-update-management/tasks.md) | 30/32 | 同一 Release 的 macOS/Windows CLI 下载、checksum 和版本校验已完成；Windows 本地检查与 Preferences CLI 状态矩阵仍待完成 |
| [introduce-tailwind-ui-refactor](changes/introduce-tailwind-ui-refactor/tasks.md) | 26/27 | 原生窗口深浅色视觉 smoke |

## 证据沿用 / Reusing Evidence

2026-12-31 新增 v1.0.1 的八个 change，范围与优先级见 [v1.0.1 开发范围](../docs/v1.0.1-roadmap.md)：七个功能 change 与 [prepare-v1-0-1-release](changes/prepare-v1-0-1-release/tasks.md)。四件套产物已创建并通过严格校验，实现、自动化验证与原生证据均未开始。定时暂停的托盘菜单形态（子菜单，Linux 平铺）与单条文本采集上限（1 MiB，超限不记录）已由 Watson 于当日确认，其余规格细节在各 change 的 design 中定稿。同日 Watson 决定把 `add-linux-desktop-support` 的 signature-first polling（任务 2.4）纳入 v1.0.1，规格沿用该 change，不新建 delta。v1.0.1 新增的原生场景与 v1.0.0 遗留矩阵合并为同一轮验收，不单独开矩阵。

2026-10-25 新增 [refresh-maple-icon-identity](changes/refresh-maple-icon-identity/tasks.md)：落实已选的第二稿枫叶图标，保留三种状态栏设置及原有记事本资源；当前范围见 [v1.0.0 roadmap](../docs/v1.0.0-roadmap.md)。它的自动化与原生验收状态由该 change 独立记录，不重算上表历史快照。

2026-09-10 新增 [optimize-v0-2-0-performance-and-size](changes/optimize-v0-2-0-performance-and-size/tasks.md)：第二轮性能、代码结构与体积优化，按四阶段推进；第一阶段证据见 [体积报告](../performance/v0.2.0-size-phase-1.md)，2026-09-11 第二、三阶段实现与自动化/打包结果见 [后续报告](../performance/v0.2.0-performance-phase-2-3.md)。2026-09-13 扩展到 1000 条上限、启动/常驻/七窗口响应，补充 history-display/runtime-performance delta，移除 `skip_specs`；见 [运行时报告](../performance/v0.2.0-runtime-response.md)。2026-09-15 补充六设置页及 About/quick-action 原生响应、保存请求 1→0 和主进程资源样本；完整原生性能验收仍与已发布状态独立记录。

Added on 2026-09-10: the second performance/size pass tracks build profiles, Rust internals, frontend resources, and native evidence separately. See its task list and first-phase size report for current results.

- [2026-09-05 ignored-app verification](changes/select-ignored-source-apps/verification.md) 记录了 macOS 全套自动化、mock IPC 浏览器验证、本地 AppKit 元数据检查，以及 cargo-xwin Windows x64 all-target 检查通过。Windows SDK 缺少 `assert.h` 是更早的普通交叉检查障碍，已由该工具链解决；Windows 原生行为仍未因此得到证明。
- 同一记录中，macOS smoke 来自负责人的整体反馈，没有逐场景矩阵；Windows Parallels 与 Linux 原生验证仍待完成。不能把该记录直接换算为所有旧 change 的验收通过。
- [v0.1.1 performance report](../performance/final-v0.1.1-runtime-performance.md) 的数值是记录时 Apple M2/macOS 协议的结果，不是后来每个提交或其它平台的性能保证。
- 归档目录和已完成的历史测试记录保留当时命令与日期。新执行使用当前 Node/pnpm/cargo-xwin 工具链；未完成任务如果沿用旧证据，必须核对范围、提交及受后续修改影响的路径。

Reuse dated evidence only after checking its commit, scenario scope, and later changes. Mocked browser IPC, cross-compilation, owner-reported smoke, and a full native scenario matrix must remain distinguishable.

## 当前验证命令 / Current Commands

```bash
openspec list --json
openspec validate --all --strict --no-interactive
pnpm run check
node --test tests/*.test.mjs
pnpm run site:test
pnpm run site:build
git diff --check
```

On macOS, with LLVM, the Rust Windows target, and cargo-xwin installed:

```bash
XWIN_ARCH=x86_64 cargo xwin check --locked --manifest-path src-tauri/Cargo.toml --target x86_64-pc-windows-msvc --all-targets
```

Linux 安装包与会话协议见 [Linux support](../docs/linux-support.md)。`v1.0.0` 已执行同一 Release 的资产、checksum 与 CLI 版本矩阵；未完成的是各平台安装包/会话原生行为和公开安装器的实测。

Future release readiness still requires migration, packaged native behavior, and same-Release asset/checksum/version verification. Preserve explicit release-owner authorization for tag pushes, Draft publication, and remote asset replacement.

本轮界面调整见 [refine-v0-2-0-interface](changes/refine-v0-2-0-interface/verification.md)：托盘偏好设置入口、外观归类、转换布局与主题状态。实施和验证记录独立于原生验收；旧 delta 的归类冲突按该 change 的 design 协调表在后续显式 sync 时处理。

置顶限制与显示调整见 [verification](changes/optimize-pin-limits-and-display/verification.md) 和 [reconciliation](changes/optimize-pin-limits-and-display/reconciliation.md)。默认上限 10、可调 5–20；已有置顶保留。旧固定 100 与无行标识规则等待后续显式同步消解；当前主规格与旧 change 未改写。
