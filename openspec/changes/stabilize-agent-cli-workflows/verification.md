# M4 CLI 兼容与管道验证

2026-11-30，v1.0.0 工作分支。真实二进制测试在 JSON 路径为 27/27，启用 SQLite 时为 28/28。覆盖 list 数组、带 metadata 的对象、agent schema 2、ID 和一位序号、独立信息／变换命令、输入 1 MiB／输出 4 MiB 上限、清空确认，以及默认搜索隐藏和一次性原文选项。

新增 latest 回归覆盖靠前的旧置顶、相同时间的稳定项、按类型筛选、冲突退出 2 和无匹配退出 1。真实管道测试从 search 输出取得 ID，get 读取同一条，再由 transform 格式化，验证历史文件字节未变。显式剪贴板写入路径的单测使用可确认的本地写入适配器。Linux 真实会话中的退出后所有权及粘贴窗口单独验收。

脚本可先查看格式化文本。需要写回时，将最后一行替换为显式 `copy --stdin`，前两步失败会在写回前退出。

```sh
raw=$(mclip-cli get --id "$selected_id" --raw) &&
formatted=$(printf '%s' "$raw" | mclip-cli transform json-prettify --stdin) &&
printf '%s\n' "$formatted"
```

如果明确需要写回，可将最后一行替换为 `printf '%s' "$formatted" | mclip-cli copy --stdin`。开启采集的桌面端可能记录这次剪贴板写入。

2026-12-01 三平台候选的 CLI 集成门禁通过，打包步骤在每个平台实际运行 `mclip-cli --version` 得到 `1.0.0`。Linux 上 CLI 退出后的剪贴板所有权和可粘贴时长继续随原生会话验收。[同一提交的候选与验收步骤](../prepare-v1-0-0-release/verification.md)
