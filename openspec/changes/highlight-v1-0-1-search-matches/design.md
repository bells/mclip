## Context

搜索匹配由 Rust 统一完成：`history_query.rs` 的 `matches` 对不超过 6 字节的纯 CJK 查询走直接 `contains`，其余走 trigram 候选加 `search_documents` 确定性校验。前端只收到 `HistoryPage` 的结果行，不知道命中位置；`HistoryPageRow` 携带完整 `text` 与 `displayText`。

搜索语法支持前缀 `type:` 与 `is:pinned`（`src/utils/historyQuery.ts` 的 `parseHistoryQuery`），真正用于匹配的是去掉前缀后的文本。敏感条目在未揭示时，搜索文档中的正文被替换为固定遮罩串，前端拿到的 `text` 与 `displayText` 也是遮罩串。

预览家族是独立窗口：`preview` 接收 `HistoryPreviewPayload`（单条详情或分组列表），`preview-detail` 接收分组激活项 payload。它们目前不包含搜索词。

## Goals / Non-Goals

**Goals:**

- 让命中位置在列表、分组预览与详情中一眼可见。
- 不向前端下发任何新数据，不改变 Rust 搜索契约。
- 不改变行高节奏与 preview 生命周期约束。

**Non-Goals:**

- 匹配片段居中预览、Rust 侧 FTS5 `snippet()`。
- 文件名中间省略后的精确映射。
- 正则、全词或模糊匹配。
- 修改 CLI 输出。

## Decisions

### 1. 纯前端定位，Rust 零改动

新增 `src/utils/searchHighlight.ts`：

- `normalizeHighlightQuery(input)` 复用 `parseHistoryQuery` 去掉 `type:` / `is:pinned` 前缀并 trim。
- `findMatchRanges(text, query)` 用 `toLowerCase().indexOf` 循环返回全部命中的 `[start, end)`，按原始字符串索引切片。

不用关键词构造 `RegExp`，避免正则符号与性能问题。关键词为空或超过 16 KiB（Rust 查询上限 `historyQueryOutOfRange`）时直接返回空范围。

已知限制：Rust `to_lowercase` 与 JS `toLowerCase` 在极端 case folding 上不一致时，表现为「行出现但未高亮」，不视为错误，不做补偿。

### 2. 高亮组件与行高

新增 `src/components/HighlightedText`，接收文本与范围，渲染为普通 `<span>` 序列与带 `ui.searchMatchHighlight` 的 `<mark>`。样式 token 在 `src/styles.css` 定义深浅两套颜色，只改前景与背景，不改字号、行高、内边距；命中片段同时带粗体或下划线其一，不以颜色为唯一提示。文本/文件行的 28px 与图片行的 64px 节奏由现有 CSS 契约测试守住。

`HistoryListText` 已是 `memo` 组件并持有 `displayText`，直接在其内部的 `ui.historyDisplayText` 节点上替换为 `HighlightedText`。图片行与文件行在 `HistoryList` 与 `HistoryGroupPreviewWindow` 中对 `displayText` 做同样处理；文件名经中间省略时只高亮仍可见的部分。

### 3. 搜索词进入 preview payload

`HistoryItemPreviewPayload`、`HistoryGroupPreviewPayload` 与 preview-detail 的激活项 payload 新增 `highlight: string | null`，由 `useHistoryPreviewController` 在构造 payload 时从当前搜索词填充（已规范化）。`src/utils/previewHistory.ts` 的 reconciliation 把 `highlight` 纳入比较，搜索词变化时刷新预览而不是沿用旧高亮；请求 revision、关闭时清理 timer、过期响应丢弃等现有约束不变。

payload 只多传一个已发给 Rust 的查询词，不增加隐私面。

### 4. 敏感内容边界

- 未揭示的敏感条目：前端只有固定遮罩串，高亮只能作用于遮罩串。用户搜索遮罩字符时会命中并高亮遮罩本身，这与敏感徽标已表达的「这是敏感条目」一致，不构成泄露。
- 揭示后的详情：按已显示的原文高亮，用户已显式揭示。
- 拆分只做字符串切片，不生成「命中上下文」字符串写入 DOM、日志或性能记录；性能里程碑继续不记录查询词。

必须有契约测试：遮罩条目未揭示时，渲染结果中不存在任何非遮罩字符。

### 5. 性能

主列表最多 1,000 行，每行一次 `indexOf` 扫描，`findMatchRanges` 为纯函数，可被 `memo` 缓存。只在有搜索词时拆分渲染，无搜索词时保持现有单节点路径。

## Risks / Trade-offs

- [payload 变更影响 preview 生命周期] → 只新增可空字段，reconciliation 纳入比较，沿用 `tests/previewDismissal.test.mjs` 与 `tests/previewHistoryReconciliation.test.mjs` 守住关闭与过期请求。
- [`<mark>` 撑高行] → 只改颜色与字重 token，并以 `tests/mainWindowLayoutCss.test.mjs`、`tests/fileDetailCss.test.mjs` 做行高回归。
- [深浅主题对比度不足] → 两套 token 各自核对，并保留非颜色提示。
- [极端 case folding 不一致] → 表现为未高亮而非错误，记录为已知限制。

## Implementation Notes（2027-01-01）

实现时相对上文做了以下调整，均不改变规格要求：

1. 非颜色提示选下划线，不用粗体。粗体会改变字形宽度，进而改变 `text-ellipsis` 的截断位置；下划线（`decoration-current`，1.5px、偏移 2px）对布局零影响。`ui.searchMatchHighlight` 只含颜色、圆角、下划线与 `box-decoration-clone`，`tests/mainWindowLayoutCss.test.mjs` 以负向正则禁止它携带内边距、外边距、高度、行高、字号、字重或 display 类。
2. `findMatchRanges` 增加一道守卫：文本或关键词小写后 UTF-16 长度变化（如土耳其语 `İ` 小写为两个码元）时直接返回空范围。此时小写索引无法映射回原文，与其高亮错位或切出半个代理对，不如不高亮。这是规格「极端大小写折叠」场景「行仍显示，只是不高亮」在 JS 内部的延伸，有单测覆盖。
3. `HighlightedText` 的未命中片段渲染为文本节点而非 `<span>`，行内布局相同、节点更少；没有搜索词或没有命中时直接返回原字符串，与接入前的 DOM 一致。组件 `memo`，范围按 `[text, highlight]` 缓存。
4. `HistoryDetailPanel` 与 `HistoryPreviewDetailContent` 的 `highlight` 为可选、默认 `null`，因此图片查看器（没有搜索上下文）无需改动。`findMatchRanges` 对运行时 `undefined` 同样返回空范围，性能脚本或旧 payload 缺少该字段不会让渲染崩溃。
5. 「reconciliation 纳入比较」的实现：`reconcilePreviewWithInvalidation` 通过既有展开把 `highlight` 随 revision 一起带到新 payload；搜索词变化的刷新由 `useHistoryPreviewController` 的 effect 依赖 `searchQuery` 保证——改动搜索词会重新下发 payload，`HistoryPreviewWindow` 再从新的 group payload 派生 preview-detail。`tests/searchInteraction.test.mjs` 固定该依赖项，`tests/previewHistoryReconciliation.test.mjs` 固定 `highlight` 在 upsert 与过期失效路径上的行为。
6. 关键词上限按 Rust 的字节语义镜像（`self.text.len() > 16_384`）：不超过 5,461 个 UTF-16 码元时必定在上限内，无需编码；更长时才用 `TextEncoder` 精确计数。
7. Token 取值与实测对比度：深色 `--mclip-search-match-ink: #ffd98a` 叠在 `rgba(229, 168, 75, 0.26)` 上，在 base / hover / selected / raised / 详情内容框五种行底色上为 5.75–9.41:1；浅色 `#5a3700` 叠在 `rgba(245, 190, 60, 0.38)` 上为 6.97–8.65:1。`tests/lightThemeReadability.test.mjs` 以同一套 WCAG 公式在两个主题下守住 4.5:1。
8. 已知且接受的不高亮情形：命中不在该行被省略号截断前的可见部分（文本条目的 `displayText` 是完整文本，截断只发生在 CSS），或只命中来源应用、中间省略掉的文件名等不可见字段。行照常显示，只是没有标记。
