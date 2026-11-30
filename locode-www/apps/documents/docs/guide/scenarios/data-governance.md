# 数据集成与治理实战：批同步、调度编排、血缘与质量门禁

在中大型企业应用中，业务系统不仅提供在线 CRUD 接口，还普遍承担着**跨库增量抽取、定时批处理作业依赖编排、异构库表结构探查、SQL 表级血缘影响分析、入仓数据质量门禁与敏感字段脱敏**等数据工程任务。

Locode 接口编排引擎（Gateway / DDE）遵循 **“精炼生产原子算子 + 标准化组合模板 + 跨进程数据库 CAS 调度协议”** 的工程路线：无需额外部署重量级大数据集群，即可在同一个 `.api.json` 可视化画布中完成轻量级数据集成与治理闭环。

![增量水位同步与 check + stat 数据质量门禁编排画布](/screenshots/api-gateway/dde-sync-governance.png)

## 能力全景与架构定位

在开始编排前，先厘清平台数据集成与治理的六大核心板块及其算子底座：

| 治理域                        | 核心生产算子底座                                                                                                 | 典型编排形态                                                                | 关键工程保障                                                              |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| **1. 离线批量数据集成**       | `sqlQuery`（分页流式批读）、`sqlWrite`（`merge` 幂等批写）、22 个文件算子、14 类 JDBC 数据源 + ES / Redis / HTTP | 全表分页同步、水位窗口增量同步、受控审批 DDL 同步                           | 10 万行分页扫描约 `2.4s`，批写内存恒定无线性堆积                          |
| **2. 作业调度与跨进程编排**   | `jobSubmit`、`jobDependency`、`jobRunQuery`、`jobRunControl` + 定时任务 Agent                                    | 主从 DAG 依赖、按业务日期 `T / T-N` 补数据、失败断点重试、原子取消          | 控制面与 Agent 仅通过 `F_DDE_JOB_RUN` 表 CAS 抢占协同，零 MQ 耦合         |
| **3. 技术元数据探查**         | `schemaInspect`（表、列、主键、外键、索引、扁平问题明细）                                                        | 异构数据源结构盘点、不可变快照比对、万表白名单分片采集                      | 单次 `maxObjects = 2000` 硬上限保护；明确区分 `SUCCEEDED` 与 `PARTIAL`    |
| **4. SQL 表级血缘与影响分析** | `sqlAnalyze`（纯计算解析语句类型、源表、目标表、条件参数）                                                       | 采集规范化 `source × target` 血缘边，基于 MySQL 8 递归 CTE 查上下游影响     | 64 位 SHA-256 稳定边键重跑幂等；环路自动去重 + `maxDepth` 截断            |
| **5. 数据质量门禁**           | `check`（行级校验与失败明细）、`stat`（空值/基数/分位数剖析）、`notice`、`results:error`                         | 入库前强弱规则校验、异常明细落表、强规则触发错误门阻断下游 DAG              | 报告与问题明细双表分离；`results:error` 联动 Agent 标记 `FAILED` 拦截下游 |
| **6. 数据安全与行级权限**     | `desensitize`（8 类脱敏）、`encrypt` / `decipher`、`signature`（SM2/SM3）、行级数据范围锚点                      | 手机号/证件号出参脱敏、国密签名验签、`{table alias}` 编译期注入组织隔离条件 | 全参数绑定防注入；运行日志自动经 `SensitiveDataRedactor` 擦除密钥         |

---

## 场景一：三种标准离线数据同步模板

Locode 刻意不黑盒封装大而全的单一 `dataSync` 算子，而是用透明可控的标准节点图覆盖三类高频同步场景：

### 1. 全表分页幂等同步（`full-table-sync`）

适用于字典表、中小规模维表或首次全量初始化：

1. **源端分页读取**：拖入 **数据库 → `SQL 查询`（`sqlQuery`）**，绑定源库 `databaseId`，开启分页批读（`isPaging = true`），配合 `cycle` 循环节点按 `pageNo / pageSize` 逐批拉取，避免一次性将百万行装入 `BizModel` 内存。
2. **字段映射与清洗**：接入 **数据处理 → `字段映射`（`map`）** 或 **`数据清洗`** 统一列名与空值默认值。
3. **目标端幂等写入**：接入 **`SQL 写入`（`sqlWrite`）**，将写入方式设为 **`merge`**（按业务主键存在即更新、不存在即插入），配置合理的 `batchSize`（`1`–`10000`，推荐 `1000`）与 `transactionMode`（`batch`）。即使中途网络抖动重跑，也不会产生重复业务数据。

### 2. 水位窗口增量同步（`watermark-increment`）

适用于带 `updated_at` 或自增流水号的业务单据准实时入仓（如每 15 分钟同步一次库存变动）：

1. **读取上次水位并计算重叠回看窗口**：从项目水位表读取上次成功同步位点 `last_watermark`，向前预留安全回看缓冲（例如回退 2 分钟以覆盖源库长事务迟到行）得到 `:windowStart`，取源库当前受控上界作为 `:windowEnd`。
2. **上下界参数化抽取**：`sqlQuery` 使用 `WHERE updated_at >= :windowStart AND updated_at <= :windowEnd` 拉取窗口增量。
3. **目标表 `merge` 去重 + 水位 CAS 推进**：因为目标端采用业务主键 `merge` 幂等写入，重叠窗口内的少量重复行会被安全幂等吸收；写入成功后，使用带原水位条件校验的 `sqlWrite / sqlRun`（CAS 乐观锁）推进项目水位表，防止并发实例倒退水位。

### 3. 受控审批 DDL 结构同步（`ddl-sync`）

当测试库与目标库发生表结构差异时，严禁盲目自动删改生产列，推荐采用四模式受控流：

- 用两个 `schemaInspect` 节点分别探查源库与目标库结构 → 经 `compare` 比对生成差异快照 → 结合审批或模式开关进入 `sqlRun` 的四种受控策略之一：
  - `dry-run`：仅输出待执行 DDL 预览报告，不落库执行；
  - `create-if-not-exists`：仅创建缺失新表；
  - `additive-only`：仅允许新增列/索引等向后兼容变更；
  - `manual`：经人工审批确认后执行指定变更，并在末尾再次调用 `schemaInspect` 复核闭环。

---

## 场景二：跨进程作业调度与四大 Hub 算子

当您在 Gateway 右侧 **属性** 面板将接口类型（`taskType`）设为 **`T`（定时/批处理作业）** 并填写 Cron 表达式、业务日期表达式（`T`、`T-1` 或固定日期）、重试次数与超时秒数后，该编排即纳入平台分布式作业运行模型。

### 跨进程 `F_DDE_JOB_RUN` 零耦合协议

Web 控制面（`locode-background-apis`）与独立调度执行进程（`locode-timed-task-agent`）之间**不依赖任何消息队列或跨服务 RPC 回调**，仅共享控制表 `F_DDE_JOB_RUN`：

```text
触发端（Quartz 定时 / 手动补数 / 上游触发 / jobSubmit 算子）
   │  ON DUPLICATE KEY 去重写入 state = PENDING（携带 dedupeKey 与业务日期）
   ▼
F_DDE_JOB_RUN（统一作业实例账本：PENDING → RUNNING → SUCCESS | FAILED | CANCELLED）
   │  Agent 进程 JobRunPoller 每 5 秒轮询到期任务，执行 markRunning CAS 原子抢占
   ▼
JobExecutor 异步执行 DDE 节点图
   ├── 成功（SUCCESS）──► triggerDownstream 检查下游全依赖 Barrier（同租户）自动触发下游作业
   └── 失败（FAILED） ──► 若剩余重试次数 > 0，生成带 NEXT_RETRY_TIME 的 RETRY PENDING 实例并复制 progressJson
```

### 画布内编排作业协同：四个生产级 Hub 算子

除了配置静态上下游 DAG，您还可以在任意 `.api.json` 画布中直接拖入四个作业控制算子实现精细化协同：

1. **`jobSubmit`（异步投递作业）**：仅校验参数并在 `F_DDE_JOB_RUN` 插入一条 `PENDING` 记录后**立即返回 `runId`**，绝不阻塞当前在线 HTTP 请求线程。
2. **`jobDependency`（上游就绪探针 Sensor）**：支持 `check`（单次检查）与 `wait`（有界等待）模式，精确返回上游业务日期实例的 `READY`、`BLOCKED`、`FAILED`、`NOT_FOUND` 或 `TIMEOUT` 状态（单作业最多声明 `50` 个依赖项）。
3. **`jobRunQuery`（受控运行态查询）**：强制注入当前租户隔离过滤，支持按状态、API、业务日期分页检索（`pageSize` 硬上限 `200`，单条 `progress` 自动按 `8KiB` 安全截断）。
4. **`jobRunControl`（实例运行控制）**：
   - `cancel`：原子取消 `PENDING` 任务，或向 `RUNNING` 任务写入取消令牌（被取消实例置 `CANCELLED`，不计入失败告警、不触发自动重试）；对已终态实例保持幂等。
   - `rerun`：仅允许对已终态（`FAILED` / `CANCELLED` / `SUCCESS`）且当前无活动副本的作业发起重跑（内部采用 `FOR UPDATE` 防并发双开）；平台**明确不支持 `pause / resume` 挂起恢复**。

在 IDE 底部控制台切换到 **日志与状态** 页签（或左侧活动栏 **运行与监控 → 接口日志**），即可实时查看每次调用与定时作业的分步耗时、输入输出快照及异常堆栈。

---

## 场景三：技术元数据探查与 SQL 表级血缘分析

### 1. 有界元数据探查（`schemaInspect`）

在画布 **数据分析** 分组拖入 **`结构探查`（`schemaInspect`）**，可对已登记的 14 种关系型数据库执行 JDBC 元数据提取：

- **硬预算保护**：单次调用 `maxObjects` 硬上限为 **`2000`**；开启 `flattenDetails = true` 后可直接输出扁平化的 `indexSummaries`、`indexColumns`、`foreignKeyRelations` 与 `detailIssues`（默认明细上限 `5000`，硬上限 `20000`）。面对上万张表的大型存量库，请按表名前缀或白名单分片（例如 `5 × 2000` 分片循环采集）。
- **最小权限可见性保护（`requiredCatalogs`）**：配置必填 Catalog 列表后，若数据库账号因权限不足看不到某个库，`schemaInspect` 会将其记入 `inaccessibleObjects` 并标记 `totalKnown = false`、返回状态 `PARTIAL`（而非 `SUCCEEDED`），**严防下游退休差集任务把“无权限读取”误判为“表已被物理删除”**！

### 2. SQL 表级血缘采集与影响分析（`sqlAnalyze`）

在画布 **数据分析** 分组拖入 **`SQL 分析`（`sqlAnalyze`）**：

- **纯计算零连库**：算子在不连接真实数据库的前提下静态解析 `INSERT-SELECT`、`UPDATE-FROM`、`MERGE`、多表 `JOIN` 与子查询，提取规范化源表集合、目标表与命名参数；遇到无法静态确定的动态语法或 `*` 列映射时如实标记告警，**绝不猜测伪造假血缘边**。
- **幂等存储与递归影响查询**：对解析出的 `source × target` 组合计算 64 位 `SHA-256` 稳定键写入项目血缘边表（如 `dmp_lineage_edge`），重跑天然幂等；配合 MySQL 8 `WITH RECURSIVE` 递归 CTE 查询模板（内置访问路径去环与 `maxDepth` 深度截断），可在秒级回答“某张核心底表字段变更会影响下游多少张报表与接口”。

---

## 场景四：数据质量门禁与数据安全防护

### 1. 构建可阻断下游的质量门禁（`check` + `stat` + `results:error`）

如本文首图所示，在增量数据写入目标仓表之前串联质量防线：

1. **行级规则校验（`check`）**：校验非空、数值区间、正则格式或引用平台公共校验规则，将违规行明细写入 `dmp_quality_issue` 问题表。
2. **集合统计剖析（`stat`）**：统计本批次总行数、空值率、唯一值基数（`distinct`）与分位数剖析指标，以业务键 `merge` 写入 `dmp_quality_result` 质量报告表（即使 0 失败也生成健康报告行，与异常明细表解耦）。
3. **分级处置（告警 vs 阻断）**：
   - **弱规则（仅告警）**：连接 `notice` 算子发送质量波动提醒，主链路继续入库；
   - **强规则（熔断阻断）**：当 `invalidCount > 0` 时路由至异常分支，先将质量报告持久化落库，随后执行 **`results:error`** 返回错误门结果——Agent 捕获 `hasErrors = true` 后将本次 `JobRun` 置为 `FAILED`，下游所有通过 `jobDependency` 或 DAG Barrier 挂载的报表汇总作业将自动停止触发，防止脏数据污染下游经营看板！

### 2. 敏感数据脱敏、国密加解密与行级数据范围

- **出参脱敏与密码学算子**：查询接口返回前端前，接入 **`脱敏`（`desensitize`）** 对手机号、身份证号、银行卡号、邮箱等 8 类敏感字段按掩码规则处理；跨系统报文交互可组合 `encrypt` / `decipher` 与国密 `signature`（`SM2` / `SM3`）。
- **行级数据范围自动注入**：在 `sqlQuery` 的 SQL 中声明受保护表锚点（例如 `FROM t_outbound_order o {t_outbound_order o}`），并在 **配置与管理 → 权限管理 → 数据范围** 中为角色绑定预设隔离策略（全部数据 / 本机构及下级 / 仅本机构 / 仅本人），引擎将在执行期以参数化条件自动收窄可见行。

---

## 明确能力边界（架构选型必读）

为帮助架构师做出准确的技术选型，以下能力属于平台**明确非目标或未内置项**，请勿在方案设计中误判：

- **不内置数据库日志级实时 CDC**：不提供 MySQL Binlog / Oracle LogMiner 长连接流式捕获与毫秒级 `exactly-once` 管道；准实时同步请采用“业务时间戳 + 水位增量模板 + 目标表 `merge` 幂等”。
- **不内置分布式大数据 Shuffle 计算引擎**：`join`、`union`、`intersect`、`sort`、`crossTable` 等集合算子均为单 JVM 内存级运算，适合中轻量聚合；十万级以上大表关联聚合请优先下推至数据库 SQL（`sqlQuery` / `sqlRun`）或分页批处理。
- **不内置字段级 AST 血缘画布与数据资产审批商城**：血缘定位为 SQL 表级可靠采集与递归查询；治理监控看板、资产目录门户与黄金主数据合并（`goldenRecord`）不内置于 IDE 平台，团队可按需使用标准Locode 页面与 `recordMatch` 算子在业务应用层定制搭建。

## 关联阅读

- [接口编排（Gateway 画布、算子面板与调试入门）](/guide/api-gateway)
- [接口日志与运行监控](/reference/console/api-logs)
- [权限配置与行级数据范围](/guide/admin-tools/permission)
