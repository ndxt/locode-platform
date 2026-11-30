# 集成与治理组合能力

所属领域：dde。状态：代码与本地专库证据；生产部署/第二真实项目等条件未闭合。更新日期：2026-10-14。
代码核验：2026-10-14；文档清理基线 `b9177d40d`。

## 4. 九大能力域逐域评估

> 域划分沿用《差距分析报告》第 5 节（9 域）。每域给出：生产算子底座 → 组合模板能力（含测试证据）→ 明确不具备项。

### 域 1：数据集成（入口）—— 🟡 有条件实现（离线批）；CDC ❌ 不具备

**底座**：`sqlQuery`（isPaging 批读 pageNo/pageSize、fetchSize、limit、JDBC timeout、离线文件流式）+ `sqlWrite`（batchSize 1–10000、transactionMode flow/batch、errorPolicy stop/continue、逐行结果）+ 22 个文件算子 + 14 种数据库连接（`DBType`：Oracle/DB2/SqlServer/Access/MySQL/H2/PostgreSQL/达梦/人大金仓/GBase/神通/SQLite/ClickHouse）+ ES/Redis/HTTP。

**组合模板（阶段 1，分支 feature/dde-stage1，2026-08-07 完成）**，均在真实 MySQL 验收：
| 模板 | 机制 | 测试证据 |
| --- | --- | --- |
| `full-table-sync.json` | sqlQuery 页批 → 可选 map/check → sqlWrite(merge)，run/batch 写项目表 | `Stage1CompositionIntegrationTest`：100 行跨 DataService 页批+merge，重跑无重复业务键 |
| `watermark-increment.json` | 项目水位表（checkpoint CAS）→ 上下界 sqlQuery → merge | `Stage1WatermarkCompositionIntegrationTest`：上界/重叠窗口/迟到行/merge 幂等/CAS 冲突 |
| `ddl-sync.json` | schemaInspect(source/target) → compare → 项目快照/审批 → sqlRun 四模式（dry-run/create-if-not-exists/additive-only/manual）→ 复探查 | `Stage1SchemaSyncIntegrationTest`：探查/受控 DDL/执行后复核 |

性能基线（`QuerySqlOperationPerformanceTest`/`WriteSqlOperationPerformanceTest`/`DdePerformanceGateTest`）：sqlQuery 分页扫 100K P95≈2.4s（约 43K rows/s）；sqlWrite 100K×3 内存 29.3–39.2MB 无线性累积；100 并发无连接/线程/上下文泄漏。

**明确不具备**：

- ❌ **日志级 CDC（binlog/logminer）**——跨阶段非目标，未实现任何位点管理/长连接反序列化/exactly-once；
- ❌ `dataSync`/`cdcPull`/`ddlSync` 独立算子——门禁（两个真实项目失败证据）未触发，刻意不注册；能力由上述模板承担；
- ❌ Schema 漂移自动处理（4 档 propagation 类）——`ddl-sync` 模板是"受控审批 DDL"，不是自动漂移适应；
- 🟡 断点续传：水位模板 + JobRun progress 复制提供了"至少一次 + 目标幂等"语义，但无通用 checkpoint 原语（明确排除项）。

### 域 2：数据开发与计算（加工厂）—— ✅ 已实现（在线范式），🟡 批处理范式

**底座**：DDE 图编排（branch/cycle/callModule/jumpCycle + 工作流）+ `sqlRun`（可下推 DDL/DML/存储过程，已核实无只读校验）+ `script`（JS/Python）+ 内存集合运算（join/union/intersect/minus/compare/sort/crossTable/toTree）。

**边界**：集合算子是**内存级**（大数据应下推 SQL）；`cycle` 默认 maxLoopTimes=10000，非流式执行器。阶段 3/4 的"页批 + 项目累计"模板（不把历史页累积进 BizModel）是该范式下处理大数据的既定模式，已经 100K 全页基线验证（见域 6）。

### 域 3：任务调度与编排（指挥中心）—— 🟡 有条件实现（代码+本地证据完整，生产条件未闭合）

这是四轮研发投入最大、兑现最完整的域。

**阶段 0（作业运行模型，M0.1–M0.7 完成，M0.8 以编辑器面板形态完成）**：

- 作业实例一等对象：`JobRun` PO（dedupeKey/progressVersion/NEXT_RETRY_TIME）+ `JobRunDao`/`JobRunManagerImpl`（markRunning CAS、ON DUPLICATE KEY dedupe、FOR UPDATE rerun 原子性）；
- 状态机：`JobRunState`（PENDING→RUNNING→SUCCESS/FAILED/CANCELLED，`dde/engine/JobRunState.java:8`）；
- DAG 依赖 + 补数据：`JobExecutor.triggerDownstream`（hasSuccessRun 全依赖 barrier + 同租户）、`JobConfig.resolveBusinessDate`（T/T-N/日期）、`JobController.backfill`（区间反向校验+幂等）；
- 持久化重试 + 断点：RETRY PENDING 带 NEXT_RETRY_TIME，重试实例复制失败实例 progressJson；
- 异步化：`RunTaskJob` Quartz 触发 → `JobExecutor.submit`，不阻塞调度线程；
- 业务日期/告警/管理 API：`JobController`（/dde/job/runs、/submit、/backfill、/rerun、/cancel）、`alertFailure`。

**阶段 2（M2.0–M2.7 完成，验收报告口径"代码和本地测试完成，条件项未闭合"）**：

- **跨进程 DB 协议**：控制面与 agent 不经 HTTP/MQ，只共享 `F_DDE_JOB_RUN`（PENDING 插入 → `JobRunPoller` 5s 轮询 `listPendingDue` → markRunning CAS 抢占 → 执行 → 终态 → triggerDownstream）；
- **四个 hub 算子（生产注册）**：`jobSubmit`（只建 PENDING 立即返回）、`jobDependency`（check/wait sensor，READY/BLOCKED/FAILED/NOT_FOUND + TIMEOUT）、`jobRunQuery`（白名单过滤、租户隔离、pageSize 硬上限 200、progress 8KiB 截断）、`jobRunControl`（cancel 原子+终态幂等；rerun 仅终态且活动实例拒绝；明确拒绝 pause/resume）；
- 公共规则层 `JobOrchestrationService`（MAX_DEPENDENCIES=50、MAX_VARIABLES=50 等常量上限）。

**测试证据**（真实 MySQL）：`Stage2JobRunOrchestrationIntegrationTest`（dedupe/CAS/租户分页/端到端）、`Stage2CrossProcessE2EIntegrationTest` **6/6**（跨 JVM PENDING→SUCCESS、抢占前取消、RUNNING token 取消不计失败不重试、stale 回收、FAILED→RETRY）、`JobExecutorDagBarrierTest`（A+B→C barrier）、100K JobRun 分页 EXPLAIN 走 `idx_top_api_state_date`、双 JVM 控制面 jobSubmit→agent 消费 E2E、rerun 跨 service 并发只产出一个活动实例。

**明确不具备 / 条件项**：

- ❌ 多 agent 分片容错（DolphinScheduler 式去中心化 Failover）、lease/fencing、MQ 事件总线、Exactly-Once、跨库 XA——均为明确排除项（P6 单 agent 前提）；
- ❌ pause/resume——契约固定"不支持"，无假接口；
- 🟡 生产平台库迁移未执行（`p8_*.sql` 只在专用 test 库验证）；真实 ES 环境 CallApiLog↔runId 长链路、生产双部署单元验收未做。

### 域 4：元数据管理 —— 🟡 有条件实现（有界扫描闭环）

**底座**：`schemaInspect`（JDBC metadata：表/列/PK/FK/索引；maxObjects=2000 硬上限；本轮 C1 增强：`flattenDetails` 扁平输出（indexSummaries/indexColumns/foreignKeyRelations/detailIssues，maxFlatDetails 默认 5000/硬上限 20000）、`requiredCatalogs` 可见性完整性（最小权限下缺失 catalog 进 inaccessibleObjects、totalKnown=false，不把权限过滤误判为物理删除）；默认兼容由 mock 契约测试证明）。

**组合模板（M3.1，证据 `evidence/m3.1-*.md`）**：表目录/列目录/索引/关系/问题明细/不可变快照（SHA-256 hash）/退休差集七类 flow，遵循"完整扫描才发布/退休、同一 scanRunId 幂等"契约。专项 6/6 + 边界 4/4：第二 catalog 同名对象、最小权限、1K/2K 资源（307ms/62ms）、**10K 分片（5×2K 白名单精确覆盖，无重无漏，30s 门）**。`SchemaInspectOperationContractTest` 13/13。

索引和外键的 `metadata-sync-index.json`、`metadata-sync-relation.json` 是追加已观察结果的
merge 采集器，不负责完整目录替换、发布或退休。它们可以保留有用的部分结果，缺席记录保持原样；
调用成功只表示采集/写入没有执行错误。返回的 `status` 明确区分 `SUCCEEDED` 与 `PARTIAL`，
`scope` 标识本次数据源和对象范围，`summary`、`truncated`、`flatTruncated` 保留原生可见性和
明细预算信息。只有本次声明范围完整、可访问且未截断时为 `SUCCEEDED`，不能将它外推为全库完整目录。
完整目录刷新和退休仍使用表/列模板及退休差集的既有完整性语义，不给采集器新增发布门。

**明确不具备**：❌ `metadataSync` 算子（不立项）；❌ 无界全实例同步（单次 maxObjects=2000，更大规模由项目分片）；❌ 业务元数据/术语 Glossary（L3 自建）；🟡 生产权限撤销、第二真实项目为条件项。

### 域 5：数据血缘 —— 🟡 有条件实现（SQL-only 表级 + MySQL8 有界查询）

**底座**：`sqlAnalyze`（语句类型/源表/目标表/列/条件/命名参数，纯计算不连库；超长拒绝；不可解析不伪造）。

**组合模板**：

- **M3.2 采集**（`Stage34LineageCompositionIntegrationTest` 3 集成 + `SummaryGateExpressionTest` 6 单元）：7 条 SQL 矩阵（INSERT-SELECT/两源/UPDATE-FROM/MERGE/`*`/子查询/不可解析）→ 5 条 64 位 SHA-256 稳定键的 source×target 规范化表级边，重跑幂等；P1-4 摘要字节门（maxSummaryObjects/maxSummaryColumns 超限降级 null + 原始计数 + LINEAGE_SUMMARY_TRUNCATED warning，边级血缘不受影响）；并修复 fieldMap `=字段名` 致 JSON 列写 NULL 的既有缺陷；
- **M3.3 查询**（`Stage34LineageQueryIntegrationTest` 5/5）：项目 `dmp_lineage_edge` 表上 MySQL 8 递归 CTE 上游/下游模板——方向/去环/深度（500 层深链 maxDepth 截断）/行数/空起点/注入值仅作参数；100K 单跳扇入边精确返回 100,000 行 <30s；16 路并发递归 0 错误、连接池活跃归零；
- **影响分析**：`impact-analyze-downstream.json` 与 M3.3 同一表模型与 CTE 约束。

**明确不具备**：❌ `lineageCollect`/`lineageQuery`/`impactAnalyze` 算子（不立项）；❌ **API/nodeGraph 血缘**（无安全的受保护 API 图读取原语，条件阻塞）；❌ **字段级血缘**（`*`/复杂表达式/CTE 列映射默认 UNKNOWN + warning，不猜边）；❌ 跨方言（MySQL 8 之外的 PostgreSQL/Oracle 模板未建）；❌ 交互式血缘画布（L3 自建）。

### 域 6：数据质量 —— 🟡 有条件实现（有界质量作业闭环）

**底座**：`check`（行级规则、失败明细、平台规则引用）+ `stat`（null/distinct/分位数/长度/采样 profile）+ `notice`（告警）+ `results:error`（错误门）。

**组合模板（M4.1，`Stage34QualityCompositionIntegrationTest` 5/5）**：

- `quality-job-bounded.json`：规则表 → defineData(JSON loop 生成 checkRules) → check → sqlWrite(dmp_quality_issue) → notice；
- `quality-report-merge.json`：零失败规则补报告行 + 业务键 merge（dmp_quality_result 与 issue 两表模型分离，跨页键不覆盖）；
- `quality-abort-gate.json`：报告落库后 `results:error` → `DataOptResult.hasErrors=true` → agent 状态机 FAILED/RETRY（`Stage2CrossProcessE2E` 6/6 证明非成功结果不触发下游、CANCELLED 不冒充 FAILED）；
- **P1-6 三门**：100K 全页基线（10 页×10000，跨页累计 100,000 + 第 5 页重跑幂等，check 阶段 1502ms）、timeoutSeconds deadline、16 路并发质量检查 0 错误 + 连接归零；另有单页 1000 行×64 规则资源基线（260ms / GC 后堆 -138KB）。

**明确不具备**：❌ `qualityJob`/`assert`/`ruleSetEvaluate` 算子（不立项）；❌ 真实通知渠道故障边界（notice 为 stub 证据）；🟡 实际质量 API 的完整 agent 时间线、第二项目为条件项。强弱规则语义存在（ALERT 只告警、强规则失败走 abort 路径），但"强规则失败阻塞下游"依赖 `results:error` + DAG 依赖组合，不是独立熔断原语。

### 域 7：数据安全与权限 —— ✅ 已实现（零件级）

**底座**：`desensitize`（8 类脱敏）+ `encrypt`/`decipher` + `signature`（SM2/SM3）+ 日志脱敏（`SensitiveDataRedactor`，password/secret/token 等键过滤；`normalizeVariables`/`safeMessage`）+ SQL 全参数绑定（表名列名白名单原则写入模板红线）。

行级数据范围两阶段已落地：机构表达式、跨表锚点、保存时编译和四类预设已实现。现行语法见 [data-scope](data-scope.md)；字段权限及写旧行TOCTOU为条件候选，不沿用旧“P1/P2待实施”判断。

### 域 8：数据资产目录与服务（出口）—— 服务 ✅ 强项；目录 ❌ 仅计划

- ✅ **数据服务/API 发布**：DDE API 引擎本身 + MCP 工具描述（`/dde/meta/mcp-tools`）——差距分析报告即判为"绝对强项"，本轮未动。
- ❌ **资产编目/检索/申请审批**：阶段 5 明确**用户决定不实施**，无任何代码。

### 域 9：指标与标签 / 主数据 —— ❌ 仅计划（阶段 5 不实施）

- `stat`/`sqlRun` 可作指标计算零件，但无指标定义/口径/物化体系；
- `recordMatch`（exact/normalized/levenshtein/jaroWinkler/contains 加权 + blocking）是现成相似匹配零件，但 `goldenRecord`（黄金记录合并/存活/分发）仅计划，阶段 5 不实施。

---

## 5. 与对标框架的差距定位（对照《产品对标详表》10 能力域 / C 节 5 核心能力 / D 节 8 难点）

### 5.1 十能力域覆盖度

| #   | 能力域       | locode 当前状态                                                | 对标差距要点                                                                                |
| --- | ------------ | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 1   | 数据集成     | 🟡 离线批量（模板+真实库证据）；❌ CDC                         | 无 SeaTunnel/Airbyte 级连接器体系与日志 CDC；14 种 JDBC + 文件 + ES/Redis/HTTP 已够轻量场景 |
| 2   | 湖仓存储     | ❌ 不做（定位决定，经 databaseId 接入）                        | 无 Iceberg/Hudi/Time Travel——非目标                                                         |
| 3   | 开发与计算   | ✅ 在线编排 + SQL 下推；🟡 批处理范式（页批模式）              | 无 Spark/Flink 级分布式计算；内存集合算子仅小数据量                                         |
| 4   | 任务调度编排 | 🟡 **最强兑现域**：DAG/补数据/重试/取消/跨进程协议/四 hub 算子 | 对标 DolphinScheduler 核心语义已具备；缺多 agent 容错、基线预警、Deferrable                 |
| 5   | 建模与指标   | ❌ 指标体系不做；✅ 建模=页面编辑器+schemaInspect              | 无 dbt 级自动血缘/物化策略                                                                  |
| 6   | 元数据与血缘 | 🟡 有界扫描闭环 + SQL-only 表级血缘 + MySQL8 有界查询          | 对标 Atlas/数澜 AST：无字段级自动解析、无图存储、无 API 图血缘                              |
| 7   | 数据质量     | 🟡 有界质量作业 + 报告 + 错误门                                | 对标 DataWorks 强弱规则：语义可组合实现，无独立熔断原语与真实通知渠道                       |
| 8   | 安全与权限   | ✅ 零件级齐全（脱敏/加密/签名/数据范围 P0）                    | 无 ABAC/标签策略/动态脱敏列存级                                                             |
| 9   | 服务/资产    | ✅ 服务发布（DDE API/MCP）；❌ 资产目录                        | 服务是强项；目录不实施                                                                      |
| 10  | MDM          | ❌ goldenRecord 仅计划；✅ recordMatch 零件                    | 无 Trust/XREF/黄金记录体系                                                                  |

### 5.2 五项核心能力（对标详表 C 节）逐项判定

1. **DAG 调度编排（中枢）**——🟡 已具备（单 agent、有条件项见域 3），是四轮研发的主要产出；
2. **数据集成 + CDC（入口）**——🟡 离线批量已具备（三模板）；CDC ❌ 明确非目标；
3. **建模与 SQL 转换 + 自动血缘**——🟡 SQL 表级血缘（sqlAnalyze 组合）；字段级/API 图 ❌ 条件阻塞；
4. **元数据与资产目录（索引）**——🟡 技术元数据有界扫描闭环；资产目录 ❌；
5. **湖仓存储（载体）**——❌ 不做，经 databaseId 接入。

### 5.3 八项特殊技术难点（对标详表 D 节）现状

| 难点              | 现状                                                                                    |
| ----------------- | --------------------------------------------------------------------------------------- |
| 海量批处理        | 🟡 页批+项目累计+merge 模式（100K 全页/100K 边/100K JobRun 均有基线）；无分布式 shuffle |
| CDC 增量          | ❌ 非目标；水位增量模板覆盖时间戳类增量                                                 |
| 血缘自动解析      | 🟡 sqlAnalyze SQL 解析（表级、不猜边）；无 AST 字段级/Hook 捕获                         |
| 湖仓格式          | ❌ 不做                                                                                 |
| 分布式 DAG 调度   | 🟡 单 agent 跨进程 DB 协议（CAS/dedupe/取消/stale 回收）；无 Master/Worker 去中心化     |
| 列式/向量化       | ❌ 无（OLTP 为主，ClickHouse 仅作为可连数据源）                                         |
| Schema 漂移       | 🟡 ddl-sync 受控审批模式，无自动 4 档 propagation                                       |
| 元数据图存储+检索 | ❌ 关系表（项目 dmp\_\* 表 + 递归 CTE），无 JanusGraph/全文检索                         |

---

## 6. 证据基线汇总

| 范围                 | 计数                                     | 说明                                                                                         |
| -------------------- | ---------------------------------------- | -------------------------------------------------------------------------------------------- |
| 生产算子（历史分母） | 2026-08-13：90 具体 + 7 控制             | 该行不作为当前数量；当前注册、合同与执行fixture对齐以 `locode-www` 的 `pnpm dde:operators:check` 输出为准 |
| platform-core 全量   | 595/595                                  | 2026-08-13 全量重跑；首次 run 7 失败均为远程 MySQL 通信故障，恢复后 7/7 重跑通过             |
| Stage34 专项         | 23 集成 + 6 单元                         | M3.0 入口 6/6、M3.1 边界 4/4（含 10K 分片）、M3.2 3+6、M3.3 5/5、M4.1 5/5                    |
| SchemaInspect 契约   | 13/13                                    | 含 requiredCatalogs 默认兼容 mock 3 例                                                       |
| timed-task-agent     | 12/12                                    | 含 Stage2CrossProcessE2E 6/6                                                                 |
| background-apis      | 24/24                                    | 沿用阶段 1 基线                                                                              |
| 阶段 1 模板          | M1.0–M1.7 完成                           | 5 个 Stage1\* 测试类 + 性能门禁 7 项，真实 MySQL                                             |
| 前端                 | gateway round-trip 16/16；schema 3311 项 | editor-ui 17 项/preview 1 项既有失败另立前端基线                                             |

关键代码位置：`AHubOperationRegister.java:52-62`（8 hub 算子）、`JobRunManagerImpl.java`（CAS/dedupe/rerun FOR UPDATE）、`JobExecutor.java`/`JobRunPoller.java`/`RunTaskJob.java`（agent 执行链）、`JobController.java:40`（控制面 REST）、`ApiLogsPanel.tsx`（编辑器任务状态区）。

---

## 7. 仅计划 / 明确不做清单（不得计入已有能力）

**候选、暂缓方向与验证缺口**：

- 阶段 5 全部：`assetPublish`/`assetSearch`、`metricCompute`、`goldenRecord`（用户已决定不实施）；
- M0.9 为验证事项。现有 JobRun 代码和隔离验证已具备，生产迁移、真实 ES 长链路及 agent 重启后到期消费仍有各自的环境和覆盖要求；
- 多 agent 分片容错、lease/fencing、基线预警、Deferrable 长任务模型。

**门禁裁决"不立项/不注册"（能力由组合模板承担，非平台算子）**：

- `dataSync`/`cdcPull`/`ddlSync`、`metadataSync`、`lineageCollect`、`lineageQuery`、`impactAnalyze`、`qualityJob`、`assert`、`ruleSetEvaluate`——C2 门禁（两个独立真实项目失败证据）至今未触发。

**明确非目标**：

- 日志级 CDC、MQ 事件总线、Exactly-Once、跨库 XA、pause/resume、平台内置治理页面（监控仪表盘/血缘画布/质量看板，L3 自建）、字段级 100% AST 精度、湖仓格式、无上限图遍历。

**条件阻塞项（等待外部输入，非代码工作）**：

- 第二独立真实项目（不得用同一 MySQL 第二 catalog 或换前缀 fixture 冒充）；
- 生产平台库迁移（`p8_*.sql` 由 DBA 执行）与生产双部署单元验收；
- 真实 ES 环境 CallApiLog↔runId 关联、真实通知渠道；
- 受保护 API 图读取入口（API/nodeGraph 血缘前置）；
- PostgreSQL/Oracle 递归查询方言模板。

---
