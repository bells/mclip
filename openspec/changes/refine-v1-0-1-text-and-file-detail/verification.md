# v1.0.1 文本统计、文件路径复制与大文本详情验证

2027-01-01，在 macOS 本地工作区（基于 2f4330e）执行。对应 change：`refine-v1-0-1-text-and-file-detail`。

## 自动化

- `pnpm run check` 通过：前端 `tsc` 与 Vite 构建、Rust 格式检查、编译检查和 Clippy 通过；Rust 257 项单测、29 项 CLI 集成和 9 项安装测试通过，3 项默认忽略的基准未运行。本 change 只改前端，Rust 侧无改动。
- 运行环境注意：本机 shell 默认导出 `HTTP_PROXY`/`ALL_PROXY=http://127.0.0.1:1087`，`cli_install` 集成测试的本地 fixture server 会因 reqwest 把回环请求送进代理而一直等在 `accept()`，`cargo test` 永不结束。本次以取消代理变量并设置 `NO_PROXY=127.0.0.1,localhost` 运行。该现象与 change 无关，是既有的测试环境敏感点。
- `node --test tests/*.test.mjs` 全部 265 项通过（基线 254，新增 11）。新增 `tests/textStats.test.mjs`：规格示例 `ab\r\ncé😀\n` 得 8 字符 / 2 行 / 12 字节；CJK、emoji 与 ZWJ 序列按 code point 计数；10 万随机 UTF-16 单元（含孤立代理）的字节数与 `TextEncoder` 一致；`formatByteSize` 与图片 caption 边界一致；64 KiB 边界落在 2 字节字符或代理对中间时在字符之前结束。`sensitiveContentProtection` 覆盖遮罩 → 揭示 → 重置三条路径的统计门控；`clipboardInteractions` 覆盖 `writeClipboard` 回调、preview 家族先通知再隐藏的顺序，以及单文件 / 多文件换行分隔的纯路径文本；`fileDetailCss` 覆盖两个 preview 宿主的「复制路径」接线与样式；`previewSizing` 与 `japaneseLocalization` 跟随文本统计高度估算和共享复制服务的新调用形状。
- 实现过程中测试抓到并修复一个真实缺陷：`\r\n` 的 `\n` 在行数去重时被跳过，连带漏计一个 code point 和一个字节。
- `openspec validate refine-v1-0-1-text-and-file-detail --strict --no-interactive` 与 `openspec validate --all --strict --no-interactive` 41 项通过；`git diff --check` 通过。

## 浏览器模拟

临时 Playwright 脚本加载本地 `dist`，模拟 Tauri IPC，不读写真实剪贴板。WebKit 与 Chromium 分别在 304 px 与 320 px 宽度下各运行 24 个组合（单条详情 `preview`、分组 hover 详情 `preview-detail` × 中英日 × 浅色/深色），全部通过：

- 文本 `ab\r\ncé😀\n` 显示 8 字符 / 2 行 / 12 B，三语标签与数值均为单行，无横向溢出。统计行使 footer 增高 ≥ 60 px，`resize_history_detail_window` 收到比遮罩条目更大的高度。
- 遮罩条目只有 4 行元信息；点击揭示后出现 3 行统计；收到 `sensitive-reveal-reset` 后立即撤回。
- 200 KiB 文本只渲染 65,536 个字符，统计显示 204,800 字符 / 1 行 / 200 KB；footer 的「显示全部」点击后整段渲染、按钮消失、高度回落；10 KiB 文本完整渲染且无按钮。
- 文件详情的「复制路径」点击后 IPC 顺序为 `history-preview-selection-started` → `hide_history_preview_window` → `copy_text_to_clipboard("/Users/me/notes.txt\n/Users/me/draft v2.txt")` → `plugin:window|hide(main)`；`autoPaste=false` 时没有 `paste_current_clipboard`。
- mock 初版缺少 `plugin:window|get_all_windows` 时顺带观察到失败路径：上报 `history-preview-selection-cancelled` 与 `history-action-failed: hideFailed`。

边界：浏览器模拟不等于原生。未验证真实剪贴板写入、自动粘贴按键、Rust 侧显示器工作区上限与系统字体渲染；Shift 点击在模拟中由 `copyOnly=false` 的 payload 覆盖，未真实派发 Shift 事件。

## 实现与设计差异

见 [design.md Implementation Notes](design.md#implementation-notes2027-01-01)：「显示全部」位于面板 footer 而非滚动内容区末尾；新增 `restoreHistoryItemFromPreview` / `copyHistoryFilePathsFromPreview` 供两个宿主共用收尾配置；`getItemPreviewHeight` 为文本统计增加高度估算；规格「写入失败」场景初稿的「预览未被关闭」已于 2027-01-01 修订为与复用管线一致的「主窗口保持可见，预览已收起但可重新打开后重试」。

## 原生待验

- macOS（任务 4.2）：三语两主题下统计不换行；复制路径后在终端粘贴得到路径文本、预览关闭、自动粘贴遵循设置、Shift 跳过自动粘贴；200 KiB 文本详情首屏可交互并可显示全部。
- Windows（任务 4.3）：复制路径在资源管理器与终端的粘贴语义，并入 v1.0.0 遗留矩阵同轮执行。
- 任务 2.3：复制路径后该路径按既有去重规则作为普通文本历史出现；选中同一条文件历史仍回填文件列表。
- Linux：复制路径经 `LinuxClipboardBroker` 写入，需核对与 CLI 所有权时间窗无冲突。

未执行打包发布。
