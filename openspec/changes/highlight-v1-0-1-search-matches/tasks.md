## 1. 匹配与渲染

- [x] 1.1 新增 `src/utils/searchHighlight.ts`（`normalizeHighlightQuery`、`findMatchRanges`），在 `tests/searchInteraction.test.mjs` 覆盖大小写、CJK、多命中、空查询、只剩筛选前缀、正则符号与超长查询。
- [x] 1.2 新增 `HighlightedText` 组件与 `ui.searchMatchHighlight` 样式 token，深浅主题各自定义颜色并保留非颜色提示；在 `src/styles.css` 核对对比度。
- [x] 1.3 接入主列表（`HistoryList`、`HistoryListText`）、分组预览行（`HistoryGroupPreviewWindow`）与详情正文（`HistoryPreviewDetailContent`）；图片行与文件行只高亮可见的 `displayText`。

## 2. Preview payload 与几何回归

- [x] 2.1 为 `HistoryItemPreviewPayload`、`HistoryGroupPreviewPayload` 与 preview-detail 激活项 payload 新增可空 `highlight`，`useHistoryPreviewController` 从当前搜索词填充，`src/utils/previewHistory.ts` 的 reconciliation 纳入比较。
- [x] 2.2 以 `tests/previewDismissal.test.mjs`、`tests/previewHistoryReconciliation.test.mjs` 确认请求 revision、关闭清理与过期响应丢弃不变。
- [x] 2.3 以 `tests/mainWindowLayoutCss.test.mjs`、`tests/fileDetailCss.test.mjs` 确认文本/文件行 28px 与图片行 64px 行高不变。

## 3. 隐私边界

- [x] 3.1 在 `tests/sensitiveContentProtection.test.mjs` 新增用例：未揭示的敏感条目在高亮下渲染结果不含任何非遮罩字符，揭示后按原文高亮。
- [x] 3.2 核对日志、`src/services/performance.ts` 里程碑与事件 payload 不包含由匹配生成的上下文片段。

## 4. 验证与文档

- [x] 4.1 运行 `pnpm run check`、`node --test tests/*.test.mjs`、`git diff --check` 与 `openspec validate highlight-v1-0-1-search-matches --strict --no-interactive`，在 `verification.md` 记录结果。
- [ ] 4.2 macOS 原生：主窗口到 preview 的鼠标穿越行为不变；三语两主题下高亮可辨识；分组预览与 preview-detail 同步高亮。
- [ ] 4.3 Windows 与 Linux 预览会话：并入 v1.0.0 遗留矩阵，记录渲染与行高，不从浏览器 mock 推断。
- [x] 4.4 更新 `PRODUCT.md` 搜索描述与 `README.md` 中英「主要功能」；官网三语 changelog 在公开发布前更新。
