# v1.0.1 搜索命中高亮验证

2027-01-01，在 macOS 本地工作区（基于 f39dfa1）执行。对应 change：`highlight-v1-0-1-search-matches`。

## 自动化

- `pnpm run check` 通过：前端 `tsc` 与 Vite 构建、Rust 格式检查、编译检查和 Clippy 通过；Rust 257 项单测、29 项 CLI 集成和 9 项安装测试通过，3 项默认忽略的基准未运行。本 change 只改前端，Rust 侧无改动。运行时同样取消了代理变量并设置 `NO_PROXY=127.0.0.1,localhost`，原因见上一个 change 的记录。
- `node --test tests/*.test.mjs` 全部 278 项通过（基线 265，新增 13）。`searchInteraction` 覆盖关键词规范化（空、只剩 `type:` / `is:pinned` 前缀、不完整前缀保持字面量）、Rust 16 KiB 字节上限的 ASCII 与多字节边界、大小写不敏感、CJK、相邻与重叠命中、正则符号字面匹配、代理对不被切开、小写改变长度时不高亮，以及 3,000 轮随机文本的不变量（每个范围还原关键词、有序不重叠、单字符命中数与逐码点比较一致）；并固定了主列表、分组预览、详情正文、payload 与 reconciliation 的接线，徽标、affordance 与元信息不在高亮路径内。`sensitiveContentProtection` 覆盖遮罩条目在任意关键词下渲染结果只含遮罩字符、原文关键词不命中、揭示后按原文高亮。`previewHistoryReconciliation` 覆盖 `highlight` 随 upsert 与过期失效路径的行为。`mainWindowLayoutCss` 与 `fileDetailCss` 以负向正式禁止高亮类携带几何属性。`lightThemeReadability` 以 WCAG 公式核对两套 token。`performanceContract` 把 `highlight` 加入 `PerformanceMilestone` 的禁止字段。
- 产物 CSS 核对：`box-decoration-break:clone`、`text-decoration-thickness:1.5px`、`text-underline-offset:2px`、`text-decoration-color:currentColor`、`text-decoration-line:underline` 与两个 token 的引用均已生成，任意值类名没有静默失效。
- `openspec validate highlight-v1-0-1-search-matches --strict --no-interactive` 与 `openspec validate --all --strict --no-interactive` 41 项通过；`git diff --check` 通过。

## 浏览器模拟

临时 Playwright 脚本（放在 `/tmp`，未入库）加载本地 `dist`，在页面内伪造 `window.__TAURI_INTERNALS__`，不读写真实剪贴板。Chromium 1228 与 WebKit 2311 分别运行，三个窗口 label 各自加载，宽度 320 px，深浅两主题各测一遍，全部通过：

- 主窗口搜索 `err`：文本/文件行仍为 28 px、图片行仍为 64 px，与无搜索词时的基线逐行相等；`Err 1 then err 2` 两处、`error-report.pdf` 与 `error.log` 的可见文件名各一处带 `<mark>`；长文本行内含标记时仍被省略号截断；无横向溢出。
- `İstanbul err` 行因小写后长度变化没有任何标记；图片行只命中来源应用，`Image 640 × 480` 无标记；搜索 `type:text` 全列表无标记且隐藏图片行；搜索 `••` 时遮罩条目出现 4 个只含遮罩字符的标记，行高不变。
- 分组预览 payload `highlight: "err"`：行高与 `highlight: null` 时逐行相等，28 / 64 节奏不变；遮罩行对该关键词无标记。
- preview-detail：多行文本得到 `err` / `err` / `ERR` 三处跨行标记，内容区高度与无高亮时相差小于 0.5 px；文件详情只在含关键词的路径上标记；遮罩条目对原文关键词无标记，对 `••` 得到 4 个遮罩标记，`document.body.textContent` 不含原文。
- 计算样式：深色 `rgba(229, 168, 75, 0.26)` / `rgb(255, 217, 138)`，浅色 `rgba(245, 190, 60, 0.38)` / `rgb(90, 55, 0)`；下划线颜色与文字一致、1.5 px、偏移 2 px；`padding` 为 0，字号 12 px，行高与父级文本相同（本应用 `:root` 为 12 px，`leading-5` 即 15 px）。两个引擎读数一致。
- 三个窗口均无页面错误。未 mock 的命令只有分组预览的指针轮询 `get_history_preview_pointer_position`（返回空被安全忽略）与详情快速操作的 `get_applicable_text_transform_actions`（模拟中显示「Retry」，属 mock 缺省）。

边界：浏览器模拟不等于原生。未验证 Tauri 真实 WebView 的字体渲染、主窗口到 preview 的鼠标穿越与原生窗口几何；模拟中的分组 payload 是静态列表，不经过 Rust 查询。

## 实现与设计差异

见 [design.md Implementation Notes](design.md#implementation-notes2027-01-01)：非颜色提示用下划线而非粗体；小写改变长度时宁不高亮；`highlight` 在面板与详情为可选字段；「reconciliation 纳入比较」由 effect 依赖 `searchQuery` 实现；关键词上限按字节镜像 Rust。

## 原生待验

- macOS（任务 4.2）：主窗口到 preview 的鼠标穿越行为不变；中英日 × 深浅色下命中可辨识；分组预览与 preview-detail 同步高亮；搜索词修改后预览按新关键词刷新。
- Windows 与 Linux（任务 4.3）：WebView2 与 WebKitGTK 下的渲染与行高，并入 v1.0.0 遗留矩阵同轮执行，不从浏览器 mock 推断。

未执行打包发布。
