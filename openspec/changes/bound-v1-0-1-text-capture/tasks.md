## 1. 上限与超限处理

- [ ] 1.1 新增 `MAX_TEXT_CAPTURE_BYTES` 并与 `MAX_TEXT_TRANSFORM_INPUT_BYTES` 共用同一数值；在 `check_clipboard` 读取返回后、提交之前校验文本字节数，超限时不写入历史。
- [ ] 1.2 为 `CaptureCursor` 新增 `skip_current(signature)`，超限后把当前签名记为已见，避免 Linux 轮询重复读取；单测覆盖「超限 → 多个轮询周期不重复处理 → 剪贴板变化后正常记录」。
- [ ] 1.3 单测覆盖边界字节数（恰好 1 MiB、1 MiB 加 1）、多字节字符跨越边界、非文本条目不受影响。
- [ ] 1.4 新增 reason code `textCaptureTooLarge` 日志，只含字节数；核对诊断与性能记录不含文本内容或来源应用。

## 2. 其它入口与既有数据

- [ ] 2.1 核对 CLI `add` 的 stdin 与字面量输入与上限一致；确认 quick-action 替换历史（输出上限 4 MiB）、旧 JSON 导入与迁移路径不受上限影响。
- [ ] 2.2 确认已有超过 1 MiB 的文本条目保持可读、可复制、可删除，详情由 `large-text-detail` 分段渲染。

## 3. 验证与文档

- [ ] 3.1 运行 `pnpm run check`、`node --test tests/*.test.mjs`、`pnpm run cli:test`、`git diff --check` 与 `openspec validate bound-v1-0-1-text-capture --strict --no-interactive`，在 `verification.md` 记录结果。
- [ ] 3.2 macOS 原生：复制 2 MiB 文本后历史不变、应用无卡顿，随后复制的小文本正常记录。
- [ ] 3.3 Windows 与 Linux X11：同上流程，Linux 重点记录轮询不再重复读取；运行 cargo-xwin 交叉检查但不以其替代真机。
- [ ] 3.4 更新 `README.md` 中英「当前限制」、`site/public/llms.txt` 与 `PRODUCT.md`，明确上限为静默行为；官网三语 changelog 在公开发布前更新。
