## ADDED Requirements

### Requirement: v1.0.0 默认使用 SQLite 保存历史

标准构建中的桌面和同版本 CLI MUST 共用本地 SQLite 历史及独立图片资源目录。

#### Scenario: 从旧版首次使用默认历史

- **WHEN** 桌面或 CLI 首次访问包含旧 `history.json` 的默认历史
- **THEN** 将历史及可用图片迁入 `history-v1/`，保留原有 ID、置顶状态和旧 JSON 及图片

#### Scenario: CLI 兼容旧库和导出

- **WHEN** CLI 通过 `--history-path` 或 `MCLIP_HISTORY_PATH` 指定文件
- **THEN** 直接使用指定的 JSON 历史
- **AND** 用户可用 `export-v02` 将默认 SQLite 库中的记录导出到独立目录供旧版读取

### Requirement: 候选包可跨平台定位和复验
每项发布候选证据 MUST 记录源版本、构建来源、平台和制品校验结果。

#### Scenario: 候选构建
- **WHEN** 三平台候选构建执行
- **THEN** 每个平台产物具备对应的安装类型、同版本 CLI 及校验值

#### Scenario: 原生验收和正式发布
- **WHEN** 候选准备转为正式发布
- **THEN** 负责人依据原生及回退证据确认支持范围，再授权正式发布
