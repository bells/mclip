## Why

长历史已有筛选语法，但操作入口不明显。输入法选词、临时复制和失败后的恢复也需要更可靠的交互。

## What Changes

- 在搜索框提供类型与置顶组合筛选、清除及输入法保护。
- 主列表和分组支持 Shift 临时仅复制，复制、删除、清除和自动粘贴失败提供本地提示。

## Capabilities

### New Capabilities

- `clipboard-interactions` 规定桌面搜索和选择操作的交互及失败处理。

### Modified Capabilities

## Impact

沿用 add-long-history-search 的分页查询和现有窗口；涉及 React、三语文案及 Rust 粘贴结果。保持 CLI、数据库和偏好设置不变。原生输入法和跨应用粘贴需独立验证。
