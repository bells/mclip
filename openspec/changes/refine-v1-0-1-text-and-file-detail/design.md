## Context

`HistoryDetailPanel` 是单条详情 preview、分组 hover 详情与图片查看器共用的三段式面板：固定 header、可滚动内容区、固定 footer。footer 的 `<dl>` 当前渲染来源应用、首次复制、最近复制与复制次数。详情 payload 由 `get_history_detail` 按稳定 ID 读取，文本条目携带完整 `text`，文件条目携带完整 `filePaths`。

内容区正文目前直接渲染 `item.text`，没有任何分段。选中条目的复制、隐藏与自动粘贴流程集中在 `restoreHistoryItem`：关闭预览 → 写系统剪贴板 → 隐藏主窗口 → 可选粘贴，失败时按阶段上报 `HistoryFailure`。

## Goals / Non-Goals

**Goals:**

- 让文本详情一眼可得长度信息，且不泄露被遮罩原文的任何元信息。
- 让文件路径可被单独取用，同时保持「选中回填文件」的默认语义不变。
- 让超大文本详情保持可交互，并保证复制得到完整内容。

**Non-Goals:**

- 文本行号、语法高亮、代码折叠。
- 对自动采集设置大小上限（见 `bound-v1-0-1-text-capture`）。
- 在主列表或分组列表计算统计。
- 文件「在文件管理器中显示」。

## Decisions

### 1. 统计用纯函数，按完整文本计算

新增 `src/utils/textStats.ts`：`getTextStats(text)` 返回 `{ codePoints, lines, bytes }`。

- 字符数按 code point 计，不按 UTF-16 code unit，避免 emoji 与代理对计为 2。
- 行数采用编辑器语义：换行符数量，加上「文本非空且不以换行符结尾」时的 1；换行符识别 `\n`、`\r\n`、`\r`；空串为 0 行。规划文档写的「换行符数量加一」会在文本以换行结尾时多计一个空行，与开发者熟悉的编辑器不一致，此处以编辑器语义为准。
- 字节数按 UTF-8 计算，格式化与图片 caption 一致（B / KB / MB）。

用 `useMemo` 按文本引用缓存，只在详情面板计算。显示截断只影响渲染，统计始终以完整 `text` 为输入。

### 2. 敏感遮罩下不渲染统计

字符数、行数、大小是原文元信息，会泄露长度。面板已经以揭示后的 `displayItem` 驱动内容区，统计同样以 `displayItem.text` 为输入，并在「条目被遮罩且未揭示」时不渲染统计节点。这样揭示、重置、切换条目三条路径自动一致。必须有契约测试守住「未揭示时 DOM 不含统计」。

### 3. 复制路径复用选中管线

`restoreHistoryItem` 目前固定调用 `copyHistoryItem(options.id)`。改为接受 `writeClipboard: () => Promise<void>` 回调：选中路径传入 `copyHistoryItem(id)`，复制路径传入 `copyTextToClipboard(paths)`。关闭预览、隐藏主窗口、自动粘贴、阶段化失败上报与 `cancelDismissal` 的语义因此完全复用，Shift 跳过自动粘贴也自然成立。

路径格式为绝对路径纯文本，多文件以 `\n` 分隔，不加引号、不做 `file://` 包装（采集的内容策略会把纯 `file://` 行转回文件历史）。复制后 MClip 自身监听会把这条路径记为一条普通文本历史，与 quick-action 复制一致，不做自写豁免。

备选：为复制路径单独实现一套关闭与粘贴流程。否决，会复制 `restoreHistoryItem` 已经处理好的失败阶段上报与 dismissal 取消逻辑。

### 4. 大文本详情分段渲染

正文 UTF-8 大小超过 `LARGE_TEXT_DETAIL_RENDER_BYTES`（64 KiB）时，只渲染开头片段并提供「显示全部」按钮。片段按 code point 边界截取，避免切开代理对。选择 64 KiB 是因为它远低于任何采集上限，又能覆盖绝大多数正常条目。

「显示全部」后整段渲染，高度仍经 `useHistoryDetailHeight` 实测并受 Rust 上限约束；复制始终使用完整文本。阈值是常量而非设置项。

### 5. 高度与文案

footer 增加三项后，`useHistoryDetailHeight` 的 `ResizeObserver` 观察的 `[data-detail-footer]` 会自然触发重测，`resize_history_detail_window` 不需要改动。三语标签需在 320 宽的 preview 下核对不换行。

## Risks / Trade-offs

- [统计泄露遮罩原文长度] → 未揭示时不渲染统计节点，并以契约测试覆盖揭示与重置。
- [复制路径后出现一条新的文本历史] → 与既有 quick-action 复制行为一致，在文档中如实描述，不引入自写豁免。
- [复制路径覆盖了刚回填的文件列表] → 按钮文案区分「复制路径」与选中回填，并走相同管线让行为可预测。
- [「显示全部」在极端大文本下仍卡顿] → 阈值常量可按实测调整；新采集数据的大小由另一 change 约束。
- [多字节边界截断产生残缺字符] → 片段按 code point 截取并单测。
