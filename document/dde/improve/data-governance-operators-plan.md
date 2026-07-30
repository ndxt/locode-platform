# 面向数据治理业务的数据治理算子增强方案

> 状态：**方案评审稿，未实施代码改动**
> 日期：2026-07-30
> 范围：DDE 业务算子、Gateway 节点契约、数据治理资源模型与运行治理边界
> 结论先行：首期建议新增 12 个治理算子，并对现有 10 个算子做治理语义增强；主数据、资产生命周期、增量/流式接入等 16 个算子进入后续阶段。治理算子不能只看作“再增加一批 ETL 函数”，必须同时沉淀资产、标准、质量、血缘、权限和审计事实。

## 1. 目标与判断

### 1.1 目标

Locode 当前的 DDE 已经能够把数据库、HTTP、文件、ES、Redis、脚本和工作流编排成可执行 API。数据治理拓展应在这个基础上补齐“可信数据资产”闭环：

```text
数据源接入
  → 元数据发现 / 标准映射 / 数据剖析
  → 清洗转换 / 质量校验 / 脱敏授权
  → 血缘登记 / 资产目录 / 服务共享
  → 问题整改 / 运行监控 / 生命周期处置
```

算子是上述链路的运行时动作；标准、资产、质量问题、策略、血缘和主数据是需要持久化、查询、版本化和授权的治理对象。两者不能混成一套“节点参数 JSON”。

### 1.2 结论

1. **不需要重做 ETL 引擎。** `query`、`sqlQuery`、`sqlWrite`、`http`、`excelIn`、`csvRead`、`map`、`filter`、`join`、`check` 等已经覆盖大量数据集成和转换场景。
2. **最紧迫的缺口是治理事实。** 当前可以“处理数据”，但不能可靠回答数据从哪里来、符合什么标准、质量怎样、谁可以看、出了问题如何整改。
3. **血缘应由引擎自动采集。** 不要求用户在每个节点后手工放一个血缘节点；另提供 `lineageRecord` 供外部任务、脚本和跨系统作业补录。
4. **治理算子必须使用租户、应用、模块和资源授权上下文。** 不能因为节点参数是可配置的，就允许调用者传入另一个租户的 `topUnit`。
5. **首期优先做“可落地且能复用现有后端”的能力。** 先使用现有 `MetaTable/MetaColumn/MetaRelation`、`DataCheckRule`、`DataDictionary`、`DataService`、日志和工作流；新的治理表按稳定事实逐步增加。

## 2. 现状盘点与依据

### 2.1 清单和实现的实际数量

用户描述中的“约 80 个组件”是合理的业务概数，但当前仓库文件实际情况如下：

| 事实源 | 当前数量 / 位置 | 说明 |
| --- | --- | --- |
| 算子概要 | `document/ai-prompt/template/optNodeList.json` | 85 个键，包含控制流、数据、逻辑、文件、系统、工作流等节点 |
| Gateway 调用参数 | `packages/schema/contracts/gateway/fixtures/nodeCallParams/` | 现有 fixture 多于概要清单，包含 `flowQuery`、`flowStats`、`htmlParse` 等已实现契约 |
| 后端实现 | `locode-platform-core/.../dde/engine/bizopt/` | 按 `data`、`logic`、`file`、`system`、`workflow` 分包，另由 DDE 引擎提供控制流和模块调用 |
| 注册方式 | 各领域 `A*OperationRegister` | `BizOptFlow.registerOperation(type, operation)`；新节点应遵循《DDE 组件开发规范》 |

### 2.2 已有能力按数据治理模块的覆盖情况

| 数据治理模块 | 可复用的现有能力 | 当前能做到什么 | 关键缺口 |
| --- | --- | --- | --- |
| 数据集成与开发 | `query`、`sqlQuery`、`sqlRun`、`sqlWrite`、`http`、`esQuery/esWrite`、`redisRead/redisWrite`、`excelIn/out`、`csvRead/out`、`objRead/out`、`sqliteIn/out`、`ftp*`、`script`、控制流 | 多源读取、批量写入、转换和 API 编排 | 数据服务类型虽有 Kafka/RabbitMQ 常量，但没有对应 DDE 消费算子；没有统一批次、水位、重放和 Schema 漂移语义 |
| 数据标准管理 | `dictionary`、`DataDictionary`、`DataCheckRule`、`MetaColumn` 的字段描述 | 代码表查询和规则校验，字段可写中文名/备注 | 没有标准项、口径、单位、格式、码表绑定、版本和审批；标准无法自动落到字段和质量规则 |
| 元数据管理 | `MetaTable`、`MetaColumn`、`MetaRelation`、`MetaDataController`、`query` | 反向同步表、列、关系，按元数据查询 | 没有统一扫描任务、技术/业务/操作元数据、标签分类、全文资产搜索、跨 API/流程的血缘图 |
| 主数据（MDM） | `query/update/sqlWrite`、字典、用户/机构维护 | 能按表或业务 API 自行实现简单主数据维护 | 没有实体模型、唯一标识、匹配合并、黄金记录、生存规则、层级和跨系统分发 |
| 数据质量 | `check`、`DataCheckRule`、`stat`、`compare`、`logWrite`、工作流 | 按字段执行规则、返回错误行，可记录日志并触发流程 | 没有质量剖析、质量维度/评分、批次结果、问题单、重复检测、源目标对账、时效性/SLA |
| 数据安全 | `desensitize`、`encrypt/decipher`、`signature`、`fileAuth`、`unit/userFilter`、`logWrite` | 静态脱敏、对称加解密、文件授权和一般操作日志 | 没有敏感数据发现、分级分类、列/行策略、动态脱敏、密钥引用、访问目的和不可抵赖审计 |
| 数据资产与目录 | `DataService`、`MetaTable`、`tableSummary`、字典、文件和日志 | 能看到资源和表结构，并为 AI 提供部分摘要 | `DataCatalog` 实际是数据字典类别，不应直接当作资产目录；缺少资产负责人、标签、质量状态、使用热度、生命周期、订阅 |
| 数据服务与共享 | `http`、`callModule`、Gateway 动态 API、文件导出 | 可把数据处理流程暴露为 API 或文件 | 缺少数据服务契约、字段级授权、订阅/配额、消费方登记和发布版本 |
| 运维与监控 | `logWrite/logQuery`、`notice`、工作流状态、定时任务代理、DDE 重试设计 | 能记录一般日志、发送消息、运行定时 API | 缺少治理运行实例、指标、延迟/新鲜度、失败重试统计、告警抑制和 SLA 报表 |

### 2.3 架构约束

`document/ai-prompt/model-design/architecture.md` 已明确 Locode 的现状：

- `DataService`、表结构和元数据属于资源域，按 `topUnit`、应用和资源授权隔离；
- DDE 是“定义图 → 节点执行 → 数据源/工作流”的运行时；
- 页面、API、流程和表结构都有设计态与发布态，但跨工件依赖仍未统一；
- DDE 工具描述、外部 MCP 和浏览器内 Runtime 需要共用授权、上下文、审计和写入确认边界。

因此本方案把 DDE 算子定位为**治理运行时 Action**，把治理对象的管理、版本、审批和检索定位为资源域 Manager/Controller；Gateway 只是这些 Action 的可视化编排入口。

## 3. 参考产品抽象

本方案没有照搬某一家产品的对象模型，而是抽取主流产品共同的稳定能力：

- [OpenMetadata 数据质量 API](https://docs.open-metadata.org/v1.13.x/api-reference/data-quality.md) 将质量测试、测试结果和资产关联作为独立对象；
- [OpenMetadata 治理 API](https://docs.open-metadata.org/v1.13.x/api-reference/governance.md)、[分类](https://docs.open-metadata.org/v1.13.x/api-reference/governance/classifications.md) 和 [术语表](https://docs.open-metadata.org/v1.13.x/api-reference/governance/glossaries.md) 体现了“资产 + 分类 + 业务术语/标准”的分层；
- [OpenMetadata 血缘采集](https://docs.open-metadata.org/v1.13.x/connectors/ingestion/lineage.md) 支持由采集任务产生血缘，而不是只靠人工维护；
- [OpenLineage Facets 规范](https://openlineage.io/docs/spec/facets/) 将事件挂在 `Run`、`Job`、`Dataset` 上，并允许扩展列级、质量和运行元数据；
- [DataHub Lineage](https://docs.datahub.com/docs/features/feature-guides/lineage) 说明了跨数据集和字段的可视化血缘是数据发现与影响分析的基础。

这些实践支持三个设计判断：

1. 元数据、资产、质量、分类和血缘是相互关联但可独立演进的对象；
2. 运行批次（Run）是连接任务、质量结果、血缘和告警的主键之一；
3. 质量和安全结果必须能回到具体资产、字段、版本和执行批次，不能只写一条普通日志。

## 4. 算子设计边界

### 4.1 两类能力分层

| 层次 | 放置内容 | 例子 |
| --- | --- | --- |
| 治理控制面 | 资产、标准、分类、策略、质量规则、问题、主数据模型的 CRUD、版本、审批、搜索、权限 | `DataAssetManager`、`DataStandardManager`、`DataQualityIssueManager`、资产目录 Controller |
| DDE 运行面 | 在一次 API/任务中扫描、校验、转换、匹配、脱敏、登记运行结果、发布或订阅数据 | `metadataScan`、`qualityEvaluate`、`masterMatch`、`policyMask` |

不建议为每个治理对象的 `create/update/delete/get/list` 各增加一个节点。控制面 CRUD 应提供 REST/MCP/前端管理能力；需要在 DDE 中串联时，使用语义明确的运行算子，或由现有 `http/callModule` 调用控制面 API。

### 4.2 通用运行上下文

所有新增治理算子都读取以下上下文（由 `DataOptContext` 和 API 定义提供，禁止由普通节点参数覆盖）：

| 字段 | 来源 | 用途 |
| --- | --- | --- |
| `topUnit` | `DataOptContext.fetchTopUnit()` | 租户隔离、规则和资产范围 |
| `applicationId/moduleId` | 当前 API/模块 | 资产归属、授权和血缘作业 |
| `apiId/nodeId` | DDE 运行图 | 节点执行、影响分析和审计 |
| `runId` | 引擎为每次 API/任务生成 | 质量批次、血缘事件、重试关联 |
| `operator/userCode` | 当前认证上下文 | 操作人、责任人、审计 |
| `purpose` | 请求或服务契约 | 最小权限和隐私审计，可为空但不能伪造 |
| `traceId/correlationId` | HTTP/任务上下文 | 跨服务排查和告警去重 |

节点参数只允许指定 `serviceId/tableId/assetId` 等资源标识；Manager 必须再次做租户和应用资源授权校验。

### 4.3 统一结果

治理算子除兼容现有 `ResponseData` 外，建议在 `bizModel` 中写入统一结构（节点 ID 对应的数据集）：

```json
{
  "runId": "...",
  "status": "success | warning | failed",
  "inputCount": 1000,
  "outputCount": 980,
  "errorCount": 20,
  "metrics": { "completeness": 0.98, "validity": 0.97 },
  "violations": [],
  "issueIds": [],
  "lineageEventIds": [],
  "output": "数据集或资产引用"
}
```

保留现有 `BizOptUtil.createResponseSuccessData(...)` 作为 HTTP 响应兼容层；治理结果不能只依赖 `code/message`，否则无法做批次趋势、资产质量卡片和 AI 查询。

## 5. 首期新增 12 个算子（P0）

首期目标是让平台具备“发现 → 评估 → 整改 → 可追溯”的最小闭环。下表中的参数是 fixture 的初稿，不是最终 Java 方法签名。

### 5.1 元数据、资产和血缘基础

| DDE 类型 | 中文名 | 关键参数 | 输出 / 价值 | 实现提示 |
| --- | --- | --- | --- | --- |
| `metadataScan` | 元数据扫描 | `serviceId`、`scope`、`mode=full\|incremental`、`includeColumns`、`includeRelations`、`schemaVersion` | 扫描批次、表/列/关系变更、Schema 摘要 | 复用 `MetaDataManager`、JDBC `DatabaseMetaData` 和 `DataService`；后续扩展 ES、文件、HTTP；必须幂等 |
| `dataSearch` | 数据资产搜索 | `keyword`、`assetTypes`、`tags`、`owner`、`qualityLevel`、分页、`includeLineage` | 资产/表/字段分页结果及匹配原因 | 先搜索 `MetaTable.tableSummary`、表列和 `DataAsset`；不要把 `DataCatalog` 字典类别误当资产目录 |
| `lineageRecord` | 血缘事件登记 | `runId`、`jobName`、`inputs`、`outputs`、`columnMappings`、`facets`、`eventType` | `lineageEventId` | 面向外部作业、脚本和无法被引擎推断的跨系统边界；列映射需保留表达式/节点 ID |
| `lineageQuery` | 血缘查询 | `assetId`/`tableId`/`columnId`、`direction=upstream\|downstream\|both`、`depth`、时间范围 | 节点、边、运行批次、影响范围 | 新增 `DataLineageManager`；所有查询按租户、资产授权过滤 |

### 5.2 数据质量和问题闭环

| DDE 类型 | 中文名 | 关键参数 | 输出 / 价值 | 实现提示 |
| --- | --- | --- | --- | --- |
| `dataProfile` | 数据剖析 | `target=table\|dataset`、`sampleMode`、`sampleSize`、`fields`、`dimensions` | 行数、空值率、非空率、唯一率、最小/最大、分布、模式、疑似敏感字段 | 复用 `query/sqlQuery/stat` 的读取路径；大表必须支持采样/离线文件，禁止一次性全部载入 JVM |
| `qualityEvaluate` | 质量规则执行 | `target`、`ruleRefs`、`dimensions`、`appendRowResult`、`sampleErrors`、`failThreshold` | 每条规则结果、错误行引用、维度指标、问题候选 | 以现有 `check`/`DataCheckRule` 为兼容适配层；新增批次表和规则版本快照 |
| `qualityScore` | 质量评分 | `profileOrRunId`、`weights`、`thresholds`、`scoreVersion` | 完整性/准确性/一致性/及时性/唯一性等分项及总分 | 不把评分逻辑写死在 `check`；权重和阈值要版本化，可供租户配置 |
| `qualityIssue` | 质量问题管理 | `operation=open\|list\|assign\|resolve\|ignore`、`issueIds`、`assetId`、`severity`、`assignee`、`evidence` | 问题单、状态迁移、责任人和整改链接 | 质量问题是持久对象；`createFlow/submitFlow` 可用于审批/整改，不在算子中复制工作流 |
| `dataReconcile` | 源目标对账 | `leftSource`、`rightSource`、`businessKeys`、`compareFields`、`tolerance`、`sampleLimit` | 总数差、金额差、缺失/多余/不一致样本 | 支持 `count/checksum/row` 三档；禁止把任意 SQL 片段直接拼接到比较 SQL |

### 5.3 标准、安全与合规基础

| DDE 类型 | 中文名 | 关键参数 | 输出 / 价值 | 实现提示 |
| --- | --- | --- | --- | --- |
| `standardValidate` | 数据标准校验 | `target`、`standardSetId`、`mode=report\|reject`、`unknownCode`、`appendResult` | 标准符合率、错误字段、标准版本和错误码 | 新增 `DataStandard`/`DataStandardItem`；`dictionary` 作为码表来源之一 |
| `dataClassify` | 敏感数据识别 | `target`、`policySetId`、`detectors`、`confidence`、`applyTags` | 字段分类、敏感级别、命中规则、置信度 | 先做规则/正则/字段名/样本组合；不把原始敏感值写入结果或日志 |
| `policyMask` | 策略脱敏 | `target`、`policyId`/`fieldRules`、`mode=mask\|hash\|tokenize\|partial`、`keyRef`、`preserveLength` | 脱敏数据集、策略版本、字段处理摘要 | 增强 `desensitize` 而不是复制一套算法；密钥使用引用，不在节点中传明文密码 |

首期完成后，典型治理 API 可以编排为：

```text
[metadataScan]
      ↓
[dataProfile] → [standardValidate] → [qualityEvaluate]
                                      ↓
                              [qualityScore]
                                      ↓ warning/failed
                              [qualityIssue] → [createFlow/submitFlow]
      ↓
[lineageQuery / dataSearch] ← 引擎自动登记 lineage 事件
      ↓
[dataClassify] → [policyMask] → [http/results]
```

## 6. 后续新增 16 个算子（P1/P2）

这些能力是数据治理产品形成差异化和规模化交付的重点，但依赖首期的资产、标准、批次、血缘和权限模型。

### 6.1 P1：标准落地、主数据和资产运营

| DDE 类型 | 中文名 | 关键参数 | 说明 |
| --- | --- | --- | --- |
| `standardApply` | 数据标准转换 | `target`、`standardSetId`、`fieldMappings`、`typeCoercion`、`unitConversion`、`codeMapping` | 将标准字段名、类型、单位、码值和格式真正落到数据集；输出转换报告 |
| `duplicateDetect` | 重复数据检测 | `target`、`blockingFields`、`matchFields`、`similarity`、`threshold`、`keepStrategy` | 精确/相似重复分组；结果可提交质量问题或进入主数据匹配 |
| `masterMatch` | 主数据匹配 | `entityType`、`source`、`matchRules`、`threshold`、`candidateLimit` | 将来源记录匹配到主实体，返回候选、置信度和未匹配原因 |
| `masterMerge` | 主数据合并 | `entityType`、`matchGroupIds`、`survivorshipRules`、`conflictPolicy`、`dryRun` | 按生存规则生成黄金记录；所有合并必须可预览、审批和回滚 |
| `masterDistribute` | 主数据分发 | `masterSetId`、`targets`、`mode=upsert\|snapshot`、`checkpoint`、`failurePolicy` | 向多个 `DataService`/API 分发，记录每个目标的结果和重试点 |
| `assetRegister` | 数据资产登记 | `sourceRef`、`assetType`、`name`、`owner`、`steward`、`tags`、`classification`、`lifecyclePolicy` | 将表、字段、API、文件、报表、流程注册为统一资产；与 `MetaTable` 等建立外部键 |
| `assetLifecycle` | 资产生命周期 | `assetId`、`operation=publish\|deprecate\|archive\|destroy`、`reason`、`dryRun`、`legalHold` | 做状态迁移和影响检查；销毁前必须检查引用、保留期和法律留置 |
| `dataPublish` | 治理数据发布 | `assetId`/`queryRef`、`contractVersion`、`format`、`accessPolicyId`、`endpoint`、`expiresAt` | 发布为受控 API、文件或数据集；生成契约、版本和访问审计 |

### 6.2 P2：接入、策略和运行运维

| DDE 类型 | 中文名 | 关键参数 | 说明 |
| --- | --- | --- | --- |
| `streamRead` | 流式数据接入 | `serviceId`、`topicOrQueue`、`consumerGroup`、`offset`、`schemaRef`、`batchSize` | 对接现有 `DataService.TYPE_KAFKA/TYPE_RABBIT_MQ`；支持至少一次、提交位点和死信记录 |
| `incrementalExtract` | 增量抽取 | `source`、`watermarkField`、`lastWatermark`、`batchSize`、`backfillWindow` | 统一时间戳/自增键/日志位点增量语义；保存 checkpoint，支持断点续跑 |
| `schemaDriftCheck` | Schema 漂移检测 | `assetId`/`serviceId`、`baselineVersion`、`policy=warn\|reject`、`allowAdditive` | 对比扫描结果和基线，识别字段新增/删除/类型变化，并影响质量和下游 API |
| `policyAuthorize` | 数据策略决策 | `principal`、`assetId`、`columns`、`operation`、`purpose`、`environment` | 统一返回 allow/deny/mask/filter；供查询、发布和 MCP/Agent 工具复用 |
| `auditEvent` | 数据访问审计 | `eventType`、`principal`、`assetId`、`columns`、`purpose`、`decision`、`resultRef` | 记录谁在何时以何目的访问了什么；与普通 `logWrite` 分开建模、不可随意修改 |
| `dataSubscribe` | 数据订阅 | `assetId`、`consumer`、`delivery=api\|file\|stream`、`schedule`、`filter`、`expiresAt` | 登记消费方、授权范围、配额和交付状态；可调用工作流审批 |
| `jobMonitor` | 治理作业监控 | `runId`/`jobId`、`metrics`、`thresholds`、`alertPolicyId`、`dedupeKey` | 汇总成功率、延迟、吞吐、质量、新鲜度和重试；支持告警抑制 |
| `retentionExecute` | 保留与处置执行 | `assetId`、`retentionPolicyId`、`action=archive\|purge`、`dryRun`、`archiveTarget`、`legalHold` | 仅执行已审批策略；优先软删除/归档，物理销毁要有双人确认和审计 |

> 可选扩展：`masterHierarchy`（组织/产品/地域层级维护）、`dataContractCheck`（服务契约兼容性校验）、`qualityTrend`（趋势查询）。三者可在 P1/P2 的现有算子中先以 `operation` 枚举实现，不必立即增加节点数量。

## 7. 现有算子的治理增强（不新增重复节点）

新增节点之前，应先为已有节点补充以下公共能力。否则新算子会产生无法关联的“孤立结果”。

| 现有算子 | 增强项 | 兼容策略 |
| --- | --- | --- |
| `query`、`sqlQuery`、`esQuery`、`redisRead`、文件读取、`http` | 增加 `governanceRunId`、`assetRef`、`watermark`、`schemaPolicy`、`sampleMode`；统一记录输入资产和读取行数 | 参数缺省时保持现有行为；实际权限仍由 `DataService` 和资源授权校验 |
| `sqlWrite`、`update`、`sqlRun`、`esWrite`、`redisWrite` | 增加幂等键、批次号、写入模式、影响行数、失败样本和补偿标识 | 不改变原有 SQL/元数据更新语义；治理字段作为运行上下文或可选参数 |
| `map`、`filter`、`append`、`join`、`union`、`stat`、`script` | 引擎自动采集输入/输出数据集、节点表达式、Schema 摘要、行数和耗时 | 不要求用户显式放 `lineageRecord`；`script` 需限制文件/网络/反射和敏感数据访问 |
| `check` | 支持规则版本、质量维度、批次 ID、错误样本引用、阈值和问题 ID | 保留旧的 `appendResult`/`appendMsg`；内部委托到质量运行服务 |
| `desensitize` | 支持 `policyId`、字段级策略、部分遮蔽、哈希、可逆 token、密钥引用和策略版本 | 老参数 `desensitizeFields` 继续有效；明文密码不再作为推荐配置 |
| `encrypt`/`decipher` | 支持 `keyRef`、算法/版本、用途和密钥服务适配器 | 对称加密的旧密码模式标记为兼容模式，逐步迁移到 KMS/密钥引用 |
| `dictionary` | 增加标准码表/版本/生效时间查询，区分“展示字典”和“治理标准值集” | 不破坏现有 `catalog`、树形查询和缓存行为 |
| `logWrite`/`logQuery` | 增加 `runId`、`assetId`、`classification`、`purpose`、`decision`、`requestId` | 普通业务日志与 `auditEvent` 分表或分类型，避免审计记录被业务清理策略误删 |
| `notice`、`createFlow`、`submitFlow` | 质量问题、Schema 漂移和策略审批使用结构化事件/流程模板 | 不在质量算子中复制通知和审批代码 |
| `http` | 继续复用 `respondType=string` 做采集；增加契约版本、响应 Schema 和消费审计 | 与现有 HTML 解析链路兼容，外部 URL 仍须资源白名单和超时限制 |

## 8. 后端落点与数据模型

### 8.1 推荐代码组织

新增运行实现建议建立：

```text
locode-platform-core/src/main/java/net/locode/platform/
├── dde/engine/bizopt/governance/
│   ├── AGovernanceOperationRegister.java
│   ├── MetadataScanOperation.java
│   ├── DataProfileOperation.java
│   ├── QualityEvaluateOperation.java
│   └── ...
└── resource/governance/
    ├── po/             # 资产、标准、质量运行、问题、血缘、策略、主数据
    ├── dao/
    ├── service/
    └── controller/
```

Operation 只取参、校验 `DataOptContext`、调用 Manager、写入 `BizModel` 并返回 `ResponseData`；SQL、数据库方言、分页、租户过滤和幂等由 DAO/Manager 负责，遵循 `document/dde/组件开发规范.md`。

### 8.2 最小治理对象

首期不必一次创建完整 DAMA 本体，但以下对象应尽早稳定：

| 对象 | 必备字段（建议） | 作用 |
| --- | --- | --- |
| `DataAsset` | `assetId`、`topUnit`、`applicationId`、`assetType`、`name`、`qualifiedName`、`sourceRef`、`owner`、`steward`、`classification`、`lifecycleState`、`schemaVersion`、`qualityLevel`、`lastScanRunId` | 统一承载表、字段、API、文件、报表等资产；`qualifiedName` 用于跨来源稳定寻址 |
| `DataStandard` / `DataStandardItem` | 标准集、版本、字段名、类型、长度、单位、格式、值域/字典、定义、状态、生效时间 | 让“标准制定”和“标准落地”可版本化、可审批 |
| `DataLineageEvent` | `eventId`、`runId`、`jobId`、输入/输出资产、列映射、转换节点、事件类型、时间、操作者、租户 | 支持上下游、字段级血缘和影响分析；可映射 OpenLineage 的 Run/Job/Dataset 语义 |
| `DataQualityRun` / `DataQualityMetric` | `runId`、资产、规则版本、开始/结束、输入/输出行数、维度指标、状态、错误样本引用 | 质量趋势、门禁和报表的事实来源 |
| `DataQualityIssue` | `issueId`、资产/字段、质量批次、规则、严重级别、证据引用、负责人、状态、解决时间、流程实例 | 将“发现问题”与“整改闭环”分离，支持工作流 |
| `DataClassificationPolicy` / `DataAccessPolicy` | 分类级别、匹配器、适用资产/字段、掩码策略、角色/目的/环境条件、版本、审批状态 | 支持识别、访问决策和动态脱敏 |
| `MasterEntity` / `MasterRecord` | 实体类型、业务键、来源系统、匹配分、黄金记录、生存规则、版本、状态 | 为 MDM 匹配、合并、分发提供可审计事实 |
| `DataSubscription` | 资产、消费者、授权策略、交付方式、频率/配额、有效期、状态、最近交付 | 支持数据服务共享和运营度量 |

现有 `MetaTable/MetaColumn/MetaRelation` 继续作为技术元数据事实；现有 `DataCatalog` 继续表示字典类别，新增资产对象不要复用该类名，以免把“码表目录”和“资产目录”混淆。

### 8.3 稳定 ID、幂等和版本

- 资产使用 `qualifiedName = topUnit + sourceType + serviceId + schema + objectName`（具体拼接规则需统一并转义），禁止只用随机 `UUID22` 判断同一资产。
- 扫描、质量运行、血缘事件和分发批次都使用 `runId`/`eventId`，重复提交应返回已有结果或安全合并。
- 标准、规则、策略、数据契约和主数据生存规则必须有不可变版本；运行结果记录使用的版本，不能只引用当前最新配置。
- 资产删除采用状态迁移；实际物理删除必须经过引用检查、保留策略、法律留置和审计确认。

## 9. 运行、权限与安全要求

### 9.1 自动血缘和运行指标

在 `BizOptFlowImpl` 的节点执行包装层采集以下事实：

```text
Run(apiId, jobId, runId, topUnit, user, start/end)
  └─ Node(nodeId, operationType, retry, duration, status)
       ├─ Inputs(asset/table/file/API, schemaHash, rowCount)
       ├─ Outputs(asset/table/file/API, schemaHash, rowCount)
       ├─ Transform(expression/script/reference)
       └─ Metrics(quality, freshness, errorCount, bytes)
```

采集失败不应阻断原有业务 API（除非节点显式配置治理门禁），但必须记录降级状态；治理算子本身的业务失败仍按现有 DDE 错误策略处理。

### 9.2 租户和资源授权

1. 所有涉及治理对象的 DAO 查询都必须带 `topUnit`，并在同一 SQL 中过滤，不能全量查询后在 Java 内筛选。
2. `serviceId/tableId/assetId` 先通过资源 Manager 校验应用绑定和读/写权限，再进入算子。
3. `policyAuthorize` 的决策输入来自认证主体、资源策略和用途；节点参数只能补充请求上下文，不能声明“我有管理员权限”。
4. Agent/MCP 调用治理算子时，沿用 DDE 工具目录的授权和审计，不新增绕过控制器切面的后门入口。

### 9.3 敏感数据保护

- `dataProfile`、`dataClassify` 只保存统计、哈希、样本引用或已脱敏样本，禁止把身份证号、手机号等原文写入日志、质量问题和 MCP 上下文。
- 生产数据剖析默认采样并脱敏；全量质量检查需要显式权限、审计和限流。
- `policyMask` 的可逆 token、加密和密钥服务调用要区分“设计态配置”和“运行态密钥”；前端 fixture 不出现明文密钥。
- `retentionExecute`、主数据合并、资产销毁、数据发布均默认 `dryRun`/预览，真正产生副作用时要求审批或人工确认。

## 10. Gateway、fixture 和 AI 描述同步规则

每个新运行算子都必须完成以下同步，不允许只加 Java 类：

| 工件 | 示例（以 `dataProfile` 为例） |
| --- | --- |
| Java Operation | `dde/engine/bizopt/governance/DataProfileOperation.java`，`@Service("dataProfileOperation")` |
| 注册表 | `AGovernanceOperationRegister` 注册 `dataProfile` |
| Gateway node | `packages/schema/contracts/gateway/nodes/data-profile.ts`，`componentType: Gateway.DataProfile` |
| Gateway 索引 | `nodes/index.ts` 的 import/export、`gatewayNodeContracts`、`gatewayFocusedProps` |
| 调用参数 fixture | `fixtures/nodeCallParams/dataProfile.json`，字段与 Operation 实际读取一致 |
| AI 摘要 | `document/ai-prompt/template/optNodeList.json` 增加简洁用途、输入资产类型、租户/副作用提示 |
| 文档/测试 | 参数边界、结果结构、租户隔离、敏感字段处理和失败语义 |

参数约定：

- 标量用 `OptNodeParamUtil`；复杂规则、字段映射和策略使用 `list-as-map` 或对象列表；
- 所有分页默认 `pageNo=1/pageSize=20`，排序/分组字段必须白名单；
- `dryRun`、`failThreshold`、`sampleSize`、`depth` 等危险或成本参数有上限；
- `optNodeList.json` 只写选型摘要，不复制完整 fixture；
- 组件名称遵循 lowerCamelCase，Java 类和 fixture 遵循《DDE 组件开发规范》。

## 11. 分期实施与验收

### 阶段 0：治理运行底座

交付：统一 `runId`/上下文/结果结构、运行事件表、自动血缘包装、`DataAsset` 最小模型、`metadataScan`、`dataSearch`、`lineageQuery`、`lineageRecord`。

验收：

- 扫描同一资源两次不产生重复资产，Schema 变化可定位到表/列；
- 一个包含 `query → map → sqlWrite` 的 API 能看到输入、输出、节点和列映射血缘；
- 跨租户查询、跨应用资源和无权限字段均返回权限错误，不泄露资产名称或样本；
- 扫描和血缘采集失败不影响未配置治理门禁的原业务 API，但有可查询的降级指标。

### 阶段 1：质量、标准和安全闭环

交付：`dataProfile`、`standardValidate`、`qualityEvaluate`、`qualityScore`、`qualityIssue`、`dataClassify`、`policyMask`、`dataReconcile`，以及现有 `check/desensitize/logWrite` 的兼容增强。

验收：

- 规则和标准以版本执行，历史质量结果不随当前规则修改而改变；
- 质量问题能关联资产、字段、规则、批次和证据，并可通过现有工作流整改；
- 质量评分可按租户配置权重，结果可被 `dataSearch` 过滤；
- 敏感识别不输出原文，策略脱敏覆盖固定长度、部分遮蔽、哈希/token 三种模式；
- 对账支持 count/checksum/row 三档，百万级数据不会把全量结果放入内存。

### 阶段 2：主数据、共享和运营

交付：`standardApply`、`duplicateDetect`、`masterMatch`、`masterMerge`、`masterDistribute`、`assetRegister`、`assetLifecycle`、`dataPublish`、`streamRead`、`incrementalExtract`、`schemaDriftCheck`、`policyAuthorize`、`auditEvent`、`dataSubscribe`、`jobMonitor`、`retentionExecute`。

验收：

- 主数据合并支持预览、冲突解释、审批、回滚和跨租户隔离；
- 增量/流式接入可断点续跑、幂等和死信，Schema 变化能按策略告警或阻断；
- 发布、订阅、授权、访问审计和配额均有可追溯记录；
- 生命周期处置在 dry-run 下输出影响范围，法律留置或未完成审批时不能物理删除。

## 12. 测试与工程质量门禁

按照现有仓库约定，每个阶段至少执行：

1. JSON 解析和 fixture/contract 对齐测试；
2. `packages/schema` 的 Gateway 静态校验、类型检查和相关 Vitest；
3. `mvn -f ../locode-platform-core/pom.xml -am -DskipTests compile`（或根工程等价命令）；
4. Manager/DAO 的租户过滤、权限、幂等、版本和分页测试；
5. 脱敏、密钥引用、审计不可篡改、质量问题状态机和主数据合并的集成测试；
6. 使用小数据、百万级数据、空值、重复值、Schema 漂移、跨租户资源和重试场景做性能/安全回归；
7. `git diff --check`，并检查新增文档和 JSON 的编码、换行和最终换行符。

当前仓库没有可直接依赖的 Java 单元测试框架；新增测试前应按 AGENTS.md 为相关模块补充 `spring-boot-starter-test`，或先用 Manager/DAO 集成测试和前端契约测试覆盖边界。

## 13. 非目标与风险控制

- **非目标：** 首期不在 DDE 内实现完整 Spark/Flink/DataX 级分布式计算；大数据计算可通过外部作业调用 `lineageRecord`/`qualityEvaluate` 接口回写治理事实。
- **非目标：** 不把所有治理管理动作都做成节点；控制面优先提供 Manager、REST、MCP 和前端页面。
- **非目标：** 不以自由脚本替代标准、质量和安全策略；脚本只能作为受控转换，不能读取平台密钥、绕过资源授权。
- **风险：** 资产稳定 ID、现有 `MetaTable.tableId` 和草稿/发布版本语义尚未统一；新增 `qualifiedName` 映射时需保留旧 ID 兼容。
- **风险：** 自动血缘会增加运行开销；应支持异步队列、采样、失败降级和批量写入，并提供开关和指标。
- **风险：** 质量全量剖析和重复匹配成本高；默认采样、分块、候选阻断和可配置上限，禁止无界内存集合。
- **风险：** 安全策略与现有 `CertificateFilter`、资源授权、DDE 数据权限存在重叠；应先定义决策顺序和审计责任，不能各自放行。

## 14. 推荐立项顺序

若只能选择一条最短交付路径，建议按以下顺序立项：

1. 统一运行批次、资产引用和自动血缘；
2. 元数据扫描和数据搜索，先让资产可见、可查、可追溯；
3. 数据剖析、标准校验、质量执行/评分和问题工作流，形成治理成效指标；
4. 敏感识别与策略脱敏，满足政府/企业项目的合规落地；
5. 再建设主数据匹配合并、增量/流式接入、数据发布订阅和生命周期处置。

该顺序能让现有办公、审批和 API 项目先获得数据质量、可追溯和安全能力，同时为后续 MDM、资产运营和数据服务共享提供统一事实底座。
