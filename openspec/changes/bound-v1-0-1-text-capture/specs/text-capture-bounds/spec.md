## Purpose

自动采集的单条文本上限、超限处理与日志边界。

## ADDED Requirements

### Requirement: 自动采集对单条文本设上限

系统 MUST 拒绝把 UTF-8 大小超过 1 MiB 的文本写入自动采集的历史。上限 MUST 与文本变换的输入上限、CLI stdin 输入上限为同一数值。

#### Scenario: 恰好等于上限

- **WHEN** 用户复制一段 UTF-8 大小恰好为 1 MiB 的文本
- **THEN** 该文本被正常记录为一条文本历史

#### Scenario: 超过上限

- **WHEN** 用户复制一段 UTF-8 大小为 1 MiB 加 1 字节的文本
- **THEN** 该文本不被记录，历史条数与去重状态不变

#### Scenario: 按字节判定

- **GIVEN** 一个多字节字符跨越第 1 MiB 边界，文本总字节数超过 1 MiB
- **WHEN** 用户复制该文本
- **THEN** 整条不记录，不做字符级截断保留

#### Scenario: 非文本不受影响

- **WHEN** 用户复制图片或文件列表
- **THEN** 按既有规则记录，不受文本上限影响

### Requirement: 超限文本不被截断保存

系统 MUST NOT 以截断形式保存超限文本；历史中每条文本 MUST 与用户复制的内容完全一致。

#### Scenario: 复制得到的总是完整原文

- **WHEN** 用户从历史中选中任意一条文本
- **THEN** 系统剪贴板得到的内容与该条目记录时完全一致，不存在被截断的条目

### Requirement: 超限后不重复读取同一内容

判定一条文本超限并跳过后，系统 MUST 把该内容视为已处理，直到剪贴板再次变化前 MUST NOT 再次读取或处理它。

#### Scenario: 剪贴板未变化

- **GIVEN** 用户复制了一段超限文本
- **WHEN** 之后数个轮询周期内剪贴板没有变化
- **THEN** 应用不再重复读取或处理该文本

#### Scenario: 剪贴板变化

- **WHEN** 用户随后复制了一段 1 KiB 的文本
- **THEN** 新文本被正常记录

### Requirement: 上限只约束自动采集入口

上限 MUST NOT 改变 CLI `add`、quick-action 替换历史与旧数据导入的既有行为，也 MUST NOT 影响已存在的历史条目。

#### Scenario: 已有大文本仍可用

- **GIVEN** 历史中已有一条超过 1 MiB 的文本
- **WHEN** 用户查看、复制或删除它
- **THEN** 按既有行为执行，内容完整

#### Scenario: 替换历史不受上限约束

- **WHEN** 用户把一条 1 MiB 的文本经 Base64 编码后确认替换历史
- **THEN** 替换成功，新条目可读、可复制

### Requirement: 超限日志不含内容

超限处理 MUST 只记录稳定 reason code 与字节数，MUST NOT 记录文本内容、来源应用或任何匹配片段。

#### Scenario: 日志内容

- **WHEN** 一条超限文本被跳过
- **THEN** 日志新增一条记录，只包含 reason code 与字节数
