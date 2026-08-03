# 面向数据治理工具研发的抽象算子增强方案

> 状态：**事实澄清后的修订评审稿，未实施代码改动**
> 日期：2026-07-30
> 产品边界：Locode 仍是智能低代码研发平台，不内置一套数据治理业务系统
> 建设目标：增强 Locode 研发数据治理工具的通用能力，而不是让 Locode 自身承担数据治理职责

## 1. 重要事实与方案纠偏

### 1.1 澄清后的产品定位

本方案必须基于以下事实：

1. **Locode 不是待建设的数据治理平台。** 它是用于研发企业和政府业务系统的智能低代码平台。
2. **目标是让开发者能用 Locode 快速研发数据治理工具。** 这些工具可以是元数据目录、数据质量、数据标准、主数据、安全审计、血缘分析或数据资产运营应用。
3. **数据治理业务数据属于被研发的项目。** 资产、标准、规则、质量结果、问题单、血缘关系、主数据记录、策略、订阅等数据，应保存在项目绑定的业务数据库中。
4. **新增算子必须高度抽象。** 算子只提供数据检查、分析、匹配、转换、图计算、策略判断和增量接入等通用能力，不预设数据治理产品的表结构、流程和术语。
5. **Locode 平台库只保存研发平台自身的数据。** 例如应用、模块、页面、API、工作流定义、资源绑定和必要的 DDE 运行日志，不新增 `DataAsset`、`DataQualityIssue`、`MasterRecord` 等治理领域表。

### 1.2 对上一版方案的修正

下列设计不再推荐：

- 在 `locode-platform-core` 中建立 `resource/governance` 领域包；
- 在平台库中创建 `DataAsset`、`DataStandard`、`DataLineageEvent`、`DataQualityRun`、`DataQualityIssue`、`DataAccessPolicy`、`MasterEntity` 等治理 PO；
- 添加直接面向治理业务对象的 `assetRegister`、`qualityIssue`、`assetLifecycle`、`dataSubscribe` 等 CRUD 型算子；
- 让 DDE 自动把治理血缘、质量和资产运营数据写进平台库；
- 把某一种数据治理产品的方法论固化为 Locode 的核心协议。

修订后的边界是：

```text
Locode 平台能力
  ├─ 表结构设计 / 项目数据库
  ├─ 页面设计 / 查询与管理界面
  ├─ DDE API / 通用抽象算子
  ├─ 工作流 / 整改与审批
  ├─ 定时任务 / 批处理
  └─ 权限、资源、文件、消息、日志
               │
               ▼
       被研发的数据治理工具
  ├─ 项目自定义资产模型
  ├─ 项目自定义标准与规则
  ├─ 项目自定义质量结果与问题单
  ├─ 项目自定义血缘和主数据模型
  └─ 全部业务数据存入项目数据库
```

## 2. 现有能力是否足以研发数据治理工具

### 2.1 已有基础

当前 `optNodeList.json` 有 85 个节点概要，DDE 和 Locode 工件体系已经具备较好的应用研发基础：

| 研发能力 | 可复用的现有能力 | 可用于研发的数据治理工具 |
| --- | --- | --- |
| 多源读取 | `query`、`sqlQuery`、`http`、`esQuery`、`redisRead`、`excelIn`、`csvRead`、`objRead`、`sqliteIn`、`ftpDownload` | 元数据采集、数据抽样、标准导入、质量检查 |
| 数据写入 | `update`、`sqlRun`、`sqlWrite`、`esWrite`、`redisWrite`、文件输出 | 保存项目自己的资产、规则、结果、问题、主数据和报表 |
| 数据转换 | `map`、`filter`、`append`、`join`、`union`、`intersect`、`minus`、`sort`、`stat`、`interLine`、`crossTable`、`script` | 清洗、映射、标准化、统计和结果装配 |
| 校验与安全 | `check`、`compare`、`desensitize`、`encrypt/decipher`、`signature` | 质量规则、数据比较、脱敏和加密 |
| 应用功能 | Gateway API、页面编辑器、文件、消息、日志、工作流、定时任务 | 目录搜索、质量看板、整改流程、审批、通知和批处理 |
| 项目建模 | `TableStruct`、`DataService`、`MetaTable/MetaColumn/MetaRelation` | 在项目数据库中设计并发布治理业务表 |

### 2.2 真正缺少的是“开发原语”

现有组件更擅长确定性 CRUD 和常规集合处理。研发数据治理工具时，仍缺少下列高复用原语：

- 数据源 Schema 扫描和结构差异分析；
- SQL 语义分析和字段映射提取；
- 通用图遍历和影响路径计算；
- 大数据集采样、剖析和源目标对账；
- 码值、格式、单位等规则驱动的标准化；
- 模糊匹配、重复分组和记录合并；
- 规则驱动的分类、策略决策和动态数据处理；
- 断点增量读取和消息流消费。

这些能力不仅能研发数据治理工具，也能用于数据迁移、系统整合、客户管理、风险控制、政务数据交换和一般数据中台项目，符合“高度抽象”的要求。

## 3. 组件设计原则

### 3.1 算子无治理领域状态

新增算子默认是无状态函数：

```text
输入数据集 / 数据源引用 / 规则数据集 / 参数
                  ↓
              通用算子
                  ↓
输出数据集 / 指标 / 差异 / 候选 / 下一检查点
```

算子不直接创建或更新“资产”“质量问题”“标准”“主数据”等领域对象。项目需要持久化时，显式使用现有 `sqlWrite`、`update`、`http` 或 `callModule` 写入项目数据库或项目服务。

### 3.2 规则也是数据

为了避免把平台变成治理规则仓库，新增算子应允许从三种来源接收规则：

1. 节点内少量内联规则；
2. 上游节点输出的规则数据集；
3. 通过 `query/sqlQuery/http` 从项目数据库或外部规则服务读取的规则。

算子只约定规则输入的最小结构，不规定项目如何保存、版本化、审批或发布这些规则。

### 3.3 输出可组合、可解释

每个算子至少输出：

- 处理后的主数据集或引用；
- 统计摘要，例如输入数、输出数、错误数、耗时；
- 可选的错误/候选/冲突明细；
- 实际使用的规则和算法摘要；
- 对大数据量结果的离线文件引用。

结果不能只返回一个布尔值。数据治理工具需要把错误原因、匹配得分、字段差异和处理策略展示给业务人员。

### 3.4 项目负责持久化

需要状态的算子采用“状态输入、状态输出”，而不是写平台库：

```text
[query 项目检查点表] → [incrementalRead] → records + nextCheckpoint
                                                ↓
                               [sqlWrite 项目检查点表]
```

这同样适用于质量运行批次、血缘边、匹配候选、人工确认结果和订阅状态。

### 3.5 资源访问仍由平台保护

高度抽象不等于绕过安全：

- `serviceId/tableId` 必须经过现有租户、应用资源绑定和读写权限校验；
- `topUnit` 从 `DataOptContext` 获取，不能由节点参数覆盖；
- SQL 结构字段采用白名单，业务值使用命名参数；
- 大数据算子必须支持采样、分页、分块或离线文件，禁止无界加载进 JVM；
- 加密、脱敏和外部连接凭据继续使用资源引用，不能出现在 fixture 明文中。

## 4. 首期建议新增 12 个高度抽象算子

首期选择覆盖数据目录、质量、标准、血缘、主数据和安全工具研发所需的共同原语，不包含治理领域 CRUD。

### 4.1 数据结构与关系分析

| DDE 类型 | 建议中文名 | 输入 | 输出 | 可支撑的工具 |
| --- | --- | --- | --- | --- |
| `schemaInspect` | 数据结构探查 | `serviceId`、对象范围、是否包含字段/索引/约束/关系、过滤规则 | 数据源、对象、字段、索引、关系组成的通用结构数据集 | 元数据目录、数据字典生成、数据库盘点、迁移评估 |
| `sqlAnalyze` | SQL 语义分析 | SQL 文本、数据库方言、可选默认 Schema | 语句类型、源表、目标表、引用字段、字段映射、过滤和聚合摘要、无法解析项 | SQL 血缘、影响分析、SQL 审核、迁移改写 |
| `graphTraverse` | 图关系遍历 | 节点数据集、边数据集、起点、方向、深度、遍历模式 | 上下游节点、路径、层级、环、拓扑顺序 | 血缘图、主数据层级、依赖分析、组织关系分析 |

`schemaInspect` 只输出结构，不把结构保存到平台 `MetaTable`。如果项目需要建设资产目录，应由后续 `map → sqlWrite` 写入项目自己的资产表。

### 4.2 数据质量与分析

| DDE 类型 | 建议中文名 | 输入 | 输出 | 可支撑的工具 |
| --- | --- | --- | --- | --- |
| `dataSample` | 数据抽样 | 数据集或表引用、`random\|head\|interval\|stratified`、样本数、分层字段、随机种子 | 样本数据、总体数估计、抽样参数摘要 | 数据预览、敏感识别、质量规则试跑、模型样本 |
| `dataProfile` | 数据剖析 | 数据集或表引用、字段列表、采样配置、指标列表、分组字段 | 行数、空值率、唯一率、最值、均值、分位数、长度、模式、值分布 | 质量分析、字段理解、数据发现、规则推荐 |
| `datasetCompare` | 数据集对账 | 左右数据集/表引用、业务键、比较字段、容差、比较模式、样本上限 | 总数差、聚合差、缺失/多余/不一致记录和差异字段 | 数据迁移核验、源目标对账、接口一致性检查 |

`dataProfile` 不保存“质量运行”，`datasetCompare` 不创建“质量问题”。项目可以把输出写入任意设计的结果表，并用现有工作流推动整改。

### 4.3 标准化和映射

| DDE 类型 | 建议中文名 | 输入 | 输出 | 可支撑的工具 |
| --- | --- | --- | --- | --- |
| `valueNormalize` | 值标准化 | 数据集、字段规则数据集、空白/大小写/日期/数字/正则/单位换算等策略 | 标准化数据、字段处理统计、无法转换明细 | 数据标准落地、清洗、系统迁移、接口适配 |
| `codeMap` | 码值映射 | 数据集、映射数据集、源/目标字段、匹配模式、未匹配策略 | 映射结果、未匹配码、冲突码、命中统计 | 标准代码转换、字典映射、跨系统数据交换 |

这两个算子的映射表和标准规则来自输入数据集。现有 `dictionary` 可以继续作为平台字典来源之一，但不是唯一来源，也不要求项目把业务标准存到平台字典表。

### 4.4 匹配、去重与合并

| DDE 类型 | 建议中文名 | 输入 | 输出 | 可支撑的工具 |
| --- | --- | --- | --- | --- |
| `similarityMatch` | 相似记录匹配 | 左右数据集、候选阻断字段、比较字段、算法、字段权重、阈值 | 匹配候选对、总分、字段分、命中/拒绝原因 | 主数据匹配、客户归一、名单碰撞、实体解析 |
| `deduplicate` | 重复数据分组 | 单个数据集、阻断规则、匹配规则、阈值、代表记录策略 | 重复组、孤立记录、组内分数、建议代表记录 | 数据去重、重复客户/企业发现、质量检查 |
| `recordMerge` | 记录规则合并 | 记录组、字段生存规则、冲突策略、来源优先级、是否保留来源 | 合并记录、字段来源、冲突明细、未决项 | 黄金记录生成、档案合并、多源数据整合 |

这些算子不建立 `MasterEntity` 或“黄金库”。项目决定候选是否需要人工确认、合并结果存到哪张表，以及如何版本化和分发。

### 4.5 分类

| DDE 类型 | 建议中文名 | 输入 | 输出 | 可支撑的工具 |
| --- | --- | --- | --- | --- |
| `classify` | 规则分类 | 数据集/字段结构、分类规则数据集、字段名/类型/正则/值域检测器、阈值 | 分类标签、命中规则、置信度、待确认项 | 敏感数据发现、资产标签、文档分类、风险分级 |

`classify` 的语义是通用分类，不固化“一级敏感、二级敏感”等治理术语。分类体系和标签由项目数据库中的规则决定。

## 5. 第二阶段建议新增 5 个通用算子

| DDE 类型 | 建议中文名 | 抽象能力 | 状态处理 |
| --- | --- | --- | --- |
| `schemaCompare` | 结构差异比较 | 比较两个 `schemaInspect` 结果，输出对象/字段/类型/约束的新增、删除和变化 | 基线结构由上游输入或项目数据库提供 |
| `anomalyDetect` | 异常检测 | 对数值、类别或时间序列使用统计阈值、IQR、Z-Score、趋势偏差等算法标记异常 | 历史基线作为输入，模型参数作为输出供项目保存 |
| `policyEvaluate` | 通用策略决策 | 对主体、资源、动作、环境和规则数据集求值，返回 allow/deny 及过滤、脱敏等 obligations | 策略从项目数据库输入；算子不保存策略和审计 |
| `incrementalRead` | 增量读取 | 按时间戳、自增键或自定义游标读取一批数据，返回记录和 `nextCheckpoint` | checkpoint 由项目显式读取和保存 |
| `streamConsume` | 消息流消费 | 从 Kafka/RabbitMQ 等资源按批次消费，返回消息、位点、失败项和下一位点 | 位点提交显式配置；项目可保存业务检查点和死信记录 |

第二阶段不包含 `assetLifecycle`、`dataPublish`、`dataSubscribe`、`qualityIssue` 等领域节点。这些都是利用现有查询、写入、Gateway API、工作流、定时任务和抽象算子研发出来的业务功能。

## 6. 现有算子的抽象增强

### 6.1 `check`：从平台规则扩展为输入规则

现有 `check` 主要通过 `ruleId` 引用平台 `DataCheckRule`。建议兼容保留，同时增加：

- `ruleSource=platform\|inline\|dataset`；
- `rulesData`：上游规则数据集；
- 通用规则类型：必填、长度、范围、正则、枚举、表达式、跨字段、跨记录；
- 输出规则级汇总、错误明细和失败样本，不保存运行结果；
- 项目可用 `query` 从自己的规则表读取，再把规则数据集交给 `check`。

### 6.2 `desensitize`：策略由输入决定

建议增加：

- 规则数据集输入，而不仅是节点内 `desensitizeFields`；
- `mask\|partial\|hash\|tokenize` 等通用方式；
- `keyRef`/密钥资源引用，不传明文密码；
- 处理摘要和字段级错误输出；
- 不保存敏感分类或脱敏审计，由项目自行持久化。

### 6.3 `query/sqlQuery/sqlWrite`：适配批处理研发

建议增加通用批处理参数：

- 分块大小、最大行数、离线文件、超时和取消；
- 幂等键、写入模式、失败行输出；
- 可选的输入/输出 Schema 摘要；
- 运行批次号由调用方传入或 DDE 生成，但不解释为“治理批次”。

### 6.4 `script`：扩展算法而不破坏安全边界

`script` 可用于原型验证，但不应成为所有新能力的替代品。建议：

- 明确 JavaScript/Python 引擎和依赖版本；
- 禁止任意文件、网络、反射、进程和平台密钥访问；
- 限制执行时间、内存、数据条数和输出大小；
- 稳定、高频算法最终沉淀为类型安全的正式算子。

### 6.5 DDE 通用运行信息

可为所有节点提供只读的 `__run_info` 和可选 `__node_trace`：

```json
{
  "runId": "...",
  "apiId": "...",
  "nodeId": "...",
  "operationType": "...",
  "startTime": "...",
  "endTime": "...",
  "status": "...",
  "inputCount": 100,
  "outputCount": 98
}
```

这是通用执行可观测性，不是平台内置血缘。需要研发血缘工具时，项目读取 SQL 分析结果、节点信息和输入输出引用，并通过 `sqlWrite` 保存到项目血缘表。

## 7. 数据治理工具的项目数据模型

### 7.1 存放位置

项目通过 `DataService` 绑定自己的数据库，并使用 Locode 表结构设计器创建所需业务表。示例：

```text
项目数据库（示例，非平台强制协议）
├── dg_asset / dg_asset_field
├── dg_standard / dg_standard_item
├── dg_quality_rule / dg_quality_run / dg_quality_issue
├── dg_lineage_node / dg_lineage_edge
├── dg_classification / dg_policy
├── dg_master_entity / dg_master_record / dg_match_candidate
└── dg_subscription / dg_audit_event
```

这些表名、字段、关联、版本和生命周期完全由项目决定。它们可以作为数据治理工具的参考模板，但不能成为 DDE 算子的隐藏依赖。

### 7.2 平台库与项目库的边界

| 数据 | 存放位置 |
| --- | --- |
| 应用、模块、页面、API、流程定义、资源授权 | Locode 平台库 |
| DDE 图和节点参数 | Locode 平台库中的 API 工件 |
| 项目表结构草稿与发布记录 | Locode 现有资源/表设计模型 |
| 资产、标准、规则、质量结果、问题单、血缘、主数据、策略、审计 | 项目数据库 |
| 算子临时结果 | `BizModel`、离线文件或项目指定的临时表 |
| 项目业务日志 | 项目日志表或项目选择的日志服务 |
| 平台自身运行日志 | Locode 现有日志机制 |

## 8. 使用抽象算子研发数据治理工具的组合示例

### 8.1 元数据目录工具

```text
[schemaInspect 数据源]
  → [map 转为项目资产结构]
  → [sqlWrite 写 dg_asset / dg_asset_field]
  → [query + 页面] 实现目录搜索、详情和维护
```

### 8.2 血缘与影响分析工具

```text
[query 项目中的 SQL/API 定义]
  → [sqlAnalyze]
  → [map 生成节点和边]
  → [sqlWrite 写项目血缘表]
  → [query 边数据]
  → [graphTraverse] 输出上下游和影响路径
```

### 8.3 数据质量工具

```text
[query 项目质量规则]
            ┐
[sqlQuery 待检数据] → [dataSample/dataProfile/check/datasetCompare]
                                      ↓
                          [sqlWrite 项目质量运行表]
                                      ↓ failed
                          [createFlow] 项目整改流程
```

### 8.4 数据标准工具

```text
[query 项目标准/码表]
            ┐
[读取业务数据] → [valueNormalize] → [codeMap] → [check]
                                      ↓
                             [sqlWrite 目标数据/结果]
```

### 8.5 主数据工具

```text
[读取多系统记录]
  → [similarityMatch / deduplicate]
  → [页面人工确认或工作流审批]
  → [recordMerge]
  → [sqlWrite 项目主数据表]
  → [http/sqlWrite] 分发到业务系统
```

### 8.6 数据安全工具

```text
[dataSample/schemaInspect]
  → [classify，规则来自项目数据库]
  → [sqlWrite 保存项目分类标签]
  → [policyEvaluate]
  → [filter + desensitize]
  → [Gateway API 输出]
```

### 8.7 生命周期和资产运营工具

这类功能不需要专用算子：

```text
[定时任务]
  → [query 项目资产和保留策略]
  → [branch / workCalendar]
  → [文件归档、sqlRun、http 等项目自定义动作]
  → [update 项目资产状态]
  → [logWrite/notice/createFlow]
```

## 9. 后端和 Gateway 落点

### 9.1 后端代码组织

不建立 `bizopt/governance` 包。按抽象职责放入现有领域：

| 算子 | 建议包 |
| --- | --- |
| `schemaInspect`、`incrementalRead`、`streamConsume` | `dde/engine/bizopt/data` |
| `sqlAnalyze`、`graphTraverse`、`dataSample`、`dataProfile`、`datasetCompare` | `dde/engine/bizopt/logic` 或新增中性的 `analysis` 包 |
| `valueNormalize`、`codeMap`、匹配/去重/合并、`classify`、`anomalyDetect`、`policyEvaluate` | `dde/engine/bizopt/logic` |

Operation 仍遵循《DDE 组件开发规范》：只取参、校验上下文、调用可复用算法服务、写 `BizModel` 和返回 `ResponseData`。数据源访问复用 `DataService` 和连接池；算法服务不依赖治理领域 PO。

### 9.2 Gateway 契约

每个新节点同步：

- `packages/schema/contracts/gateway/nodes/{kebab-name}.ts`；
- `nodes/index.ts` 的 import/export、contract 列表和 focused props；
- `fixtures/nodeCallParams/{lowerCamelName}.json`；
- `document/ai-prompt/template/optNodeList.json`；
- fixture/contract 对齐测试和静态验证。

新的 Gateway 分类建议保持中性：

- 数据源与接入：沿用 `gateway-database` / `gateway-data`；
- 数据分析和算法：沿用 `gateway-data-proc`，必要时新增 `gateway-analysis`；
- 不新增 `gateway-governance`，避免把抽象组件绑定到单一业务领域。

## 10. 分期实施建议

### 阶段 0：先验证抽象接口

选择四个代表性原语做技术验证：

1. `schemaInspect`：验证多数据库 Schema 输出模型和资源权限；
2. `dataProfile`：验证采样、离线结果和大数据量边界；
3. `similarityMatch`：验证规则数据集、候选阻断和可解释得分；
4. `graphTraverse`：验证血缘、层级、环和路径等多场景复用。

验收标准：四个算子都不引用治理领域 PO，不写平台治理表，并能由 `query/sqlWrite` 把结果保存到任意项目表。

### 阶段 1：形成数据工具研发组件包

交付首期 12 个算子，完成 `check`、`desensitize`、数据库读写和运行信息增强，并提供六类组合示例 API。

验收标准：使用同一套算子分别搭建一个最小元数据目录、质量检查和主数据匹配 Demo；三个 Demo 的业务表模型可以不同，算子代码无需修改。

### 阶段 2：扩展实时、异常和策略能力

交付第二阶段 5 个算子，补充增量/流式处理、异常分析和策略求值。

验收标准：检查点、历史基线和策略均由项目数据库管理；平台只负责运行和资源授权。

## 11. 测试和架构门禁

### 11.1 通用性测试

每个算子至少在两种非数据治理场景中验证。例如：

- `graphTraverse` 同时测试血缘图和组织层级；
- `similarityMatch` 同时测试主数据客户匹配和普通名单碰撞；
- `classify` 同时测试敏感字段分类和文档主题分类；
- `policyEvaluate` 同时测试数据访问策略和普通业务审批条件。

如果一个算子只能处理 `dg_*` 表或依赖 `DataAsset` 等概念，则说明抽象失败。

### 11.2 存储边界测试

- 删除或更换项目治理表后，算子仍能对内联/上游数据集运行；
- 算子执行不新增平台治理数据；
- 同一算子可把结果写入两个结构不同的项目数据库；
- 项目资源撤权后，算子无法继续访问对应数据源；
- 跨租户传入 `serviceId/tableId` 必须失败。

### 11.3 工程验证

1. 后端编译和算法服务测试；
2. `packages/schema` 契约、fixture、类型和静态校验；
3. 多数据库方言、空数据、大数据、离线文件和超时测试；
4. 匹配算法的准确率、召回率、候选规模和性能基线；
5. 脱敏、分类和策略算子的敏感值泄露检查；
6. `git diff --check` 和 JSON 解析检查。

## 12. 最终推荐清单

### 新增算子

首期 12 个：

```text
schemaInspect    sqlAnalyze       graphTraverse
dataSample       dataProfile      datasetCompare
valueNormalize   codeMap          similarityMatch
deduplicate      recordMerge      classify
```

第二阶段 5 个：

```text
schemaCompare    anomalyDetect    policyEvaluate
incrementalRead  streamConsume
```

### 重点增强的现有算子

```text
check            desensitize      encrypt/decipher
query/sqlQuery   sqlWrite/update  script
```

### 明确不在 Locode 核心中增加

```text
治理资产模型     数据标准模型     质量问题模型
治理血缘存储     主数据模型       治理策略仓库
治理生命周期     数据订阅模型     治理专用 CRUD 算子
```

## 13. 参考资料

外部资料用于提炼工具需要解决的问题，不代表把这些产品的领域模型内置进 Locode：

- [OpenMetadata 数据质量 API](https://docs.open-metadata.org/v1.13.x/api-reference/data-quality.md)
- [OpenMetadata 治理 API](https://docs.open-metadata.org/v1.13.x/api-reference/governance.md)
- [OpenMetadata 血缘采集](https://docs.open-metadata.org/v1.13.x/connectors/ingestion/lineage.md)
- [OpenLineage Facets 规范](https://openlineage.io/docs/spec/facets/)
- [DataHub Lineage](https://docs.datahub.com/docs/features/feature-guides/lineage)

本方案的核心不是复制这些产品，而是提炼出能够由不同项目自由组合、自由建模和自由持久化的通用开发原语。
