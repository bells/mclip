## 1. 文本统计

- [x] 1.1 新增 `src/utils/textStats.ts` 纯函数（code point 字符数、编辑器语义行数、UTF-8 字节数与格式化），并在 `tests/textStats.test.mjs` 覆盖 ASCII、CJK、emoji 与 ZWJ 序列、`\r\n` / `\r` 混排、尾换行与空串。
- [x] 1.2 在 `HistoryDetailPanel` 元信息区为文本条目渲染字符数、行数与大小，`useMemo` 按文本引用缓存；补齐中、英、日文案。
- [x] 1.3 未揭示的敏感条目不渲染统计节点，揭示后显示、重置后撤下；扩展 `tests/sensitiveContentProtection.test.mjs` 覆盖三条路径。
- [x] 1.4 核对 320 宽 preview 下三语标签不换行，详情高度经 `useHistoryDetailHeight` 重测且不超过 `resize_history_detail_window` 上限。

## 2. 文件路径复制

- [x] 2.1 让 `restoreHistoryItem` 接受写剪贴板回调：选中路径传入 `copyHistoryItem(id)`，复制路径传入 `copyTextToClipboard(paths)`；在 `tests/clipboardInteractions.test.mjs` 覆盖单文件、多文件换行分隔、无引号与无 `file://`。
- [x] 2.2 在 `HistoryPreviewDetailContent` 文件分支加入「复制路径」动作，Shift 触发跳过自动粘贴，失败复用 `reportHistoryFailure("copyFailed")`；补齐三语文案并扩展 `tests/fileDetailCss.test.mjs`。
- [ ] 2.3 确认复制路径写入后新文本历史按既有去重规则出现，选中回填文件列表的行为不变。

## 3. 大文本详情分段渲染

- [x] 3.1 新增 `LARGE_TEXT_DETAIL_RENDER_BYTES`（64 KiB）常量与按 code point 截取的纯函数，单测多字节边界；超阈值时渲染片段与「显示全部」（按钮位于 `HistoryDetailPanel` footer，见 design.md Implementation Notes）。
- [x] 3.2 确认统计与复制始终基于完整文本，「显示全部」后高度仍受 Rust 上限约束；补齐三语文案。

## 4. 验证与文档

- [x] 4.1 运行 `pnpm run check`、`node --test tests/*.test.mjs`、`git diff --check` 与 `openspec validate refine-v1-0-1-text-and-file-detail --strict --no-interactive`，在 `verification.md` 记录结果。
- [ ] 4.2 macOS 原生：文本详情在三语两主题下统计不换行；复制路径后终端粘贴得到路径文本、预览关闭、自动粘贴遵循设置；200 KiB 文本详情首屏可交互并可显示全部。
- [ ] 4.3 Windows 原生：复制路径在资源管理器与终端的粘贴语义；并入 v1.0.0 遗留矩阵同轮执行，不从交叉编译结果勾选。
- [x] 4.4 更新 `PRODUCT.md`、`README.md` 中英「主要功能」与 `AGENTS.md` 核心体验；官网三语 changelog 在公开发布前更新。
