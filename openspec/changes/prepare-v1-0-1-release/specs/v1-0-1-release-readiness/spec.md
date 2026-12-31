## ADDED Requirements

### Requirement: v1.0.1 候选包以同一源提交产出

发布 MUST 以同一源提交构建 macOS ARM64、Windows x64 与 Linux x86_64 的桌面安装包，每个平台附同版本 CLI 与 SHA-256 校验文件；版本清单 MUST 与根 `package.json` 一致。

#### Scenario: 版本一致

- **WHEN** release 工作流处理 `v1.0.1` tag
- **THEN** `package.json`、`site/package.json`、`Cargo.toml` 与 `src/constants.ts` 的版本回退值均为 1.0.1，否则工作流失败

#### Scenario: 同一 Release 的 CLI 资产

- **WHEN** 三平台矩阵结束
- **THEN** 从同一 Draft 下载的三个 `mclip-cli` 二进制均通过各自 `.sha256` 校验，`--version` 输出 1.0.1

### Requirement: 发布前置门禁保留

发布前 MUST 逐个核对功能 change 的实现与自动化验证，原生证据 MUST 按合并矩阵逐场景记录。tag 推送、Draft 公开与远端资产替换 MUST 由发布负责人显式授权。

#### Scenario: 原生任务不得从构建结果勾选

- **WHEN** 某原生场景只有交叉编译或浏览器 mock 证据
- **THEN** 该任务保持未勾选，Release 说明如实声明

#### Scenario: P1 change 未就绪

- **GIVEN** 保留期限或文本采集上限在候选包前未完成
- **WHEN** 发布负责人审核
- **THEN** 可决定整体后移，不带半成品进入候选包

#### Scenario: Linux 轮询未达 signature-first

- **WHEN** Linux watcher 仍在每个轮询周期读取完整 payload
- **THEN** `add-linux-desktop-support` 任务 2.4 保持未勾选，Release 说明不把 Linux 轮询描述为 signature-first

### Requirement: v1.0.1 回退不损坏数据

v1.0.1 MUST NOT 要求数据迁移。回退到 v1.0.0 后历史数据 MUST 可读，新增的可选字段 MUST 被忽略。

#### Scenario: 定时暂停回退

- **GIVEN** 状态文件含未过期的 `resumeAt`
- **WHEN** 用 v1.0.0 启动
- **THEN** 应用把它当作无限期暂停

#### Scenario: 保留期限设置回退

- **GIVEN** 设置文件含 `historyRetentionDays`
- **WHEN** 用 v1.0.0 启动
- **THEN** 设置加载成功，历史不受影响

### Requirement: 公开文档与官网在发布后同步

Release 与安装包公开后，官网下载入口、三语 changelog 与 `llms.txt` MUST 指向 1.0.1；公开前 MUST NOT 提前宣称已发布。

#### Scenario: 公开前

- **GIVEN** Release 仍为 Draft
- **WHEN** 用户访问官网
- **THEN** 下载入口仍指向 1.0.0，changelog 可预先列出 1.0.1 内容但不提供下载

#### Scenario: 公开后

- **WHEN** Release 与安装包公开
- **THEN** `publicReleaseVersion` 更新为 1.0.1，官网部署并提交 IndexNow，安装脚本对最新 Release 的下载与校验通过
