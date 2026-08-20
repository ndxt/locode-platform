# locode 平台服务监控能力设计方案

> 版本：v1.0（初稿）
> 日期：2026-08-13
> 状态：待评审
> 范围：locode 低代码平台（主 API 进程 `locode-background-apis` 与定时任务进程 `locode-timed-task-agent`）的服务监控（运行时指标 / 基础设施指标 / 业务指标）能力建设
> 配套文档：[service-monitoring-roadmap.md](./service-monitoring-roadmap.md)（研发计划）

---

## 1. 背景与目标

### 1.1 现状与痛点

locode 是一个面向"研发数据中台"的低代码 / AI agent 研发平台（详见 [architecture.md](../ai-prompt/model-design/architecture.md)）。平台采用 Spring Boot 3.5.9 + Java 17，由两个可执行进程组成：

- **主 API 进程** `locode-background-apis`：REST 服务（`/apis`，端口 8080），聚合系统、应用、资源、页面、DDE、工作流等领域。
- **定时任务进程** `locode-timed-task-agent`：独立 Spring Boot / Quartz 进程，调度 DDE API。

外部依赖包含 MySQL（HikariCP 连接池）、Redis（Session / 缓存）、文件存储、Elasticsearch（日志检索后端）。

当前平台的可观测性**只有"业务日志"一条腿**：

- **DDE API 调用日志** `CallApiLog` / `CallApiLogDetail`：记录每次 DDE API 执行的耗时、状态、节点明细，由 `CallApiLogManagerImpl` **异步批量写入 Elasticsearch**（索引 `call_api_logs`，队列上限 1000、每 5 秒批量刷库、单批 ≤30 条），并提供了按 API / 应用 / 租户维度的时间序列统计（`statApiCallSumByApi/Application/TopUnit`、`statApiEfficiency`、`statTopActive/Failed`）。
- **系统操作日志** `OperationLog` / Elasticsearch：基础领域的操作审计（索引 `operation_logs`），经 AOP 切面 `@RecordOperationLog` 自动记录、异步批量写 ES。

也就是说，平台能回答"某个 API 被谁调用、花了多久、成功没有"，但**无法回答**：

| 无法回答的问题 | 缺失的能力 |
| --- | --- |
| 服务器 CPU / 内存 / 磁盘现在多少？要不要扩容？ | 基础设施指标 |
| JVM 堆内存有没有压力？GC 停顿多久？有没有内存泄漏？ | JVM 运行时指标 |
| 数据库连接池 / Redis 有没有被打满？慢 SQL 多不多？ | 中间件指标 |
| 当前系统整体 QPS、错误率、P99 延迟是多少？ | HTTP / 应用指标（实时） |
| 主进程 / 定时任务进程是否存活？挂了能自动告警吗？ | 健康检查 + 告警 |
| 出现 5xx 洪峰时，是哪个节点、哪条链路、哪个租户导致？ | 链路追踪 + 告警闭环 |

这正是典型的"**有日志（Logs），无指标（Metrics）、无链路（Traces）**"的半可观测状态。

### 1.2 目标

**功能目标**

1. 建立覆盖**基础设施 / JVM / 中间件 / 应用 HTTP / 平台业务**五个层次的指标采集与可视化。
2. 提供主进程与定时任务进程的**健康检查**与**存活探针**。
3. 提供基于阈值的**告警**能力，并能对接平台已有的通知渠道（`SystemNotify` / NotificationCenter）。
4. 将指标与现有 `CallApiLog` 业务统计打通，形成"**实时指标看趋势 + 调用日志查细节**"的闭环。

**非功能目标**

1. **零侵入 / 低侵入**：优先利用 Spring Boot 生态原生能力，避免对 DDE、工作流等核心执行链路产生显著性能开销。
2. **与现有栈契合**：基于 Spring Boot 3 + Java 17，沿用社区主流、长期可维护的方案。
3. **可演进**：先补齐"指标"这条腿，为后续"链路追踪"留出接入位。
4. **可自托管**：所有组件可在内部部署，不强依赖外部 SaaS。

### 1.3 设计原则

- **方法论先行**：资源类指标遵循 **USE 方法**（Utilization / Saturation / Errors），请求类指标遵循 **RED 方法**（Rate / Errors / Duration），避免"有什么采什么"的无序堆砌。
- **复用优先**：`CallApiLog` 已沉淀的业务调用数据是宝贵资产，监控层应消费它而非另起炉灶。
- **分层解耦**：采集（Micrometer）、传输与存储（Prometheus）、可视化（Grafana）、告警各层独立，单一组件可替换。
- **安全收敛**：监控端点与数据按租户 / 角色隔离，不泄露跨租户信息。

---

## 2. 现状盘点（可观测性资产清点）

> 说明：本节基于 `CallApiLogManagerImpl` 源码与 [architecture.md](../ai-prompt/model-design/architecture.md) 整理。带 ⚠️ 标记的项为依文档 / 配置推断、待代码盘点最终核实的结论，详见文末"待核实清单"。

### 2.1 已有可观测性资产

| 类别 | 资产 | 位置 | 说明 |
| --- | --- | --- | --- |
| 业务调用日志 | `CallApiLog` / `CallApiLogDetail` / `CallApiLogDetails` | `dde/po/`（adaptor）、`CallApiLogManagerImpl`（core） | 每次 DDE API 执行的耗时 / 状态 / 节点明细，**异步批量写入 Elasticsearch**（索引 `call_api_logs`，队列上限 1000、每 5 秒批量刷库、单批 ≤30 条；明细截断保留前 90 + 后 10 条）。PO 已扩展节点级计数与异常标记。**同时兼任定时任务日志**（无独立 `TaskLogManager`）。 |
| 业务统计能力 | `statApiCallSumBy*` / `statApiEfficiency` / `statApplicationInfo` / `statTopActive/Failed` | `CallApiLogDao`（ES 聚合） | 按 API / 应用 / 模块 / 租户 / 时间窗的直方图聚合与 Top 活跃 / 失败统计，是**业务指标面板**的现成数据源。 |
| 系统操作日志 | `OperationLog` / `OperationLogCenter` / `RecordOperationLogAspect` / `ElkOptLogManagerImpl` | `framework/logbook/`、`foundation/` | AOP 切面 `@RecordOperationLog` 自动记录，异步批量（每 3 秒）写入 Elasticsearch（索引 `operation_logs`）。 |
| 日志全文检索 | Elasticsearch 7.17.29（`elasticsearch-java` 客户端） | `locode-platform-core/pom.xml`、`application.yaml` | 平台日志检索后端，`IndexerSearcherFactory` 可复用。 |
| 数据库连接池 | **HikariCP**（非 Druid） | `application.yaml`（主池 `HikariPool-locode-apis`、agent 池 `HikariPool-locode-agent`） | **重要纠正：实际使用 HikariCP**，Druid 仅为 pom 版本号属性、未引入。已开启 leak-detection（apis 60s / agent 120s）。 |
| 内部计数器（未对外暴露） | `TransactionScopeMetrics` | `resource/transaction/` | 事务 scope 的 active / committed / rolledBack 等计数，目前仅用于关闭告警，是**资源监控的现成数据源**。 |
| 连接池快照（未对外暴露） | `AbstractDBConnectPools.snapshotPoolStatus()` | `resource/transaction/` | 通过 `HikariPoolMXBean` 读取业务库连接池 active / idle / total / awaiting，是**连接池监控的现成数据源**。 |
| Agent 健康上报 | `/heartbeat`、`/about` → `AgentAboutInfo` | `locode-timed-task-agent` | 含 `TaskSchedulerStatus` / `JobExecutorStatus`（任务数、claim 延迟、僵死作业、重试入队等）。被动拉取模型，主应用缺 agent 注册表。 |

### 2.2 能力缺口

| 缺口 | 影响 | 优先级 |
| --- | --- | --- |
| 无 Spring Boot Actuator / Micrometer | 无标准化指标端点、无健康检查 | P0 |
| 无 CPU / 内存 / 磁盘 / 网络 / JVM 指标采集 | 无法做容量规划与故障定位 | P0 |
| 无时序指标存储（TSDB） | 历史趋势无法保存与回溯 | P0 |
| 无监控仪表盘 | 运维无可视化抓手 | P0 |
| 无告警 | 故障被动发现（用户投诉） | P1 |
| HTTP / DDE API 实时 RED 指标 | 无法实时感知服务健康度（现有统计是事后聚合，非实时） | P1 |
| 无链路追踪 | 跨进程 / 跨节点故障定位困难 | P2 |
| 无租户级资源视角 | 多租户场景下无法按租户归因 | P2 |

### 2.3 关键复用点

- **`CallApiLog` / `OperationLog` 的 ES 统计与查询能力** 可直接驱动"业务 / 操作指标面板"，无需重新设计数据模型。
- **`TransactionScopeMetrics` / `snapshotPoolStatus()`** 已是现成的事务 / 连接池计数器，监控只需"通过 Micrometer 暴露 + Prometheus 采集"，无需新建采集逻辑。
- **Agent `/about`** 已提供定时任务进程的丰富运行态，监控只需主应用建立 agent 注册表并周期拉取。
- **`SystemNotify` / NotificationCenter** 可作为告警通知的下游通道。
- **Elasticsearch 客户端 + `IndexerSearcherFactory`** 可复用为可选的指标存储后端（见 3.3 的存储权衡）。
- **前端 admin host 适配器模式**（`log-admin-host.ts`）与 `ApiLogsPanel.tsx` 可扩展为监控页面的接入范式。

---

## 3. 业界调研

### 3.1 可观测性方法论

业界共识将可观测性建立在三个遥测信号之上（[Elastic：3 Pillars of Observability](https://www.elastic.co/blog/3-pillars-of-observability)、[IBM Think Insights](https://www.ibm.com/think/insights/observability-pillars)）：

- **Metrics（指标）**：低成本的数值聚合，回答"**出问题了 / 趋势如何**"——locode 当前缺失。
- **Logs（日志）**：带时间戳的事件明细，回答"**发生了什么**"——locode 已有（CallApiLog / OperationLog）。
- **Traces（链路）**：请求级因果链，回答"**根因在哪**"——locode 当前缺失。

在指标设计上，有两套成熟方法论指导"采什么"：

- **USE 方法**（资源型，[Brendan Gregg](https://brendangregg.com/usemethod.html)）：**U**tilization（使用率）/ **S**aturation（饱和度）/ **E**rrors（错误）——适用于 CPU、内存、磁盘、连接池等**资源**。这恰好覆盖本方案标题中的"CPU / 内存 / 磁盘"。
- **RED 方法**（服务型，Tom Wilkie）：**R**ate（速率）/ **E**rrors（错误）/ **D**uration（耗时）——适用于 HTTP、DDE API 等**请求驱动**的服务。

> **本方案的指标体系完全围绕 USE + RED 两套方法组织**（见第 5 章）。

### 3.2 同类低代码 / 集成平台标杆

| 平台 | 内置监控做法 | 对 locode 的启发 |
| --- | --- | --- |
| **Mendix** | Developer Portal 的 *Operation Metrics* 提供 CPU / 内存 / 响应时间趋势图；Runtime 原生支持 **StatsD** 指标；许可版有 CPU 阈值告警；深度监控集成 **Datadog / Splunk / Grafana**（[Mendix Docs](https://docs.mendix.com/developerportal/operate/metrics/)） | "内置基础指标看板 + 标准协议对外暴露 + 集成主流 APM"是行业范式。 |
| **OutSystems** | *App Analytics* 提供端到端遥测（日志 / 链路 / 指标），*Server Dashboard* 展示响应时间 / 慢查询 / 集成响应；原生集成 **Dynatrace**；自定义告警需通过 API / Forge 组件实现（[OutSystems Docs](https://success.outsystems.com/documentation/11/monitoring_and_troubleshooting_apps/)） | 服务端看板（响应时间 / 慢查询 / 集成）是低代码平台监控的核心抓手；告警常需自建。 |
| **MuleSoft**（iPaaS） | 监控仪表盘展示单服务器 CPU / 内存 / **JVM 堆 / GC** / 内存明细（[MuleSoft Docs](https://docs.mulesoft.com/hybrid-standalone/monitoring-dashboards-hybrid)） | JVM 层监控（堆 / GC）是运行时平台的标配。 |

**共性结论**：成熟低代码平台都提供"**内置基础监控面板（CPU / 内存 / JVM / 响应时间 / 慢查询）+ 标准协议暴露 + 集成主流 APM 做深度**"。locode 当前处于"零指标"起点，应先用最小成本补齐"内置基础监控"这一层。

### 3.3 技术方案对比与选型

针对 locode（Spring Boot 3 + Java 17，自托管，单 / 少量实例），对三类方案对比：

| 维度 | A. Micrometer + Prometheus + Grafana | B. Apache SkyWalking | C. 商业 APM（Datadog / 阿里云 ARMS） |
| --- | --- | --- | --- |
| 定位 | 指标导向（可扩展到链路） | 全 APM（指标 + 链路 + 日志一体化） | 全托管 APM |
| 与 Spring Boot 契合 | **原生**（Actuator + Micrometer 是 Spring Boot 3 官方观测方案，[spring.io](https://spring.io/blog/2022/10/12/observability-with-spring-boot-3/)） | 通过 Java Agent 自动埋点，契合度好 | 通过 Agent，契合度好 |
| 代码侵入 | 低（声明式 + 少量埋点） | 零（Agent） | 零（Agent） |
| 链路追踪 | 需另配 Jaeger / Zipkin / OTel | **内置** | 内置 |
| 自托管 | ✅ 全开源 | ✅ 全开源（Apache，国人主导） | ❌ SaaS / 云服务 |
| 运维成本 | 中（Prom + Grafana 各一个组件） | 中高（OAP + UI + 存储三件套） | 低（托管） |
| 起步成本 | **低**（Actuator 开箱即用） | 中 | 低但有商业成本 |
| 数据主权 | ✅ 完全自有 | ✅ 完全自有 | ⚠️ 数据上云 |

**推荐选型（分阶段，A 为主、B 为辅）**：

- **主选 A（一、二期）**：`Spring Boot Actuator + Micrometer + Prometheus + Grafana`。
  理由：与 locode 现有 Spring Boot 3.5.9 技术栈**零摩擦**，是 Spring 生态官方观测方案，社区资料与现成仪表盘最丰富（如 Grafana 官方 [JVM SpringBoot3 Dashboard #22108](https://grafana.com/grafana/dashboards/22108)），起步成本最低，且 Prometheus 是事实标准、SkyWalking 亦可消费其格式。
- **增强 B（三期，链路追踪）**：在 Micrometer Observation + OpenTelemetry 之上引入链路，或评估 SkyWalking OAP 作为统一 APM 后端。三期再决策，不在本期承诺。
- **不选 C**：平台需自托管与数据主权，且无既定云厂商绑定。

> **关于存储后端：Prometheus vs 复用 Elasticsearch**。一个自然的问题是——平台已深度使用 ES（`CallApiLog`、`OperationLog` 均在 ES），能否让指标也写入 ES、避免引入 Prometheus？权衡如下：Prometheus 是专为时序设计的 TSDB，PromQL 在 rate / 百分位 / 多维聚合上远胜 ES 的文档聚合，且 JVM / HTTP 指标与 Grafana 官方仪表盘开箱即用、起步成本最低；ES 更适合"事件 / 日志"而非"高频时序指标"。**因此主选 Prometheus 做指标存储与查询**；Micrometer 可同时经 `micrometer-registry-elastic` 将关键指标旁路写入 ES，使"指标 + 日志"在 ES 层也能统一检索与关联——这是可选增强，不阻塞一期。

> 关于国产化与告警增强：若后续告警规则复杂度上升，可评估开源的 **夜莺 Nightingale** 作为 Prometheus 之上的告警 / 多租户增强层，作为可选演进，不阻塞一期。

---

## 4. 总体架构设计

### 4.1 架构分层

```mermaid
flowchart LR
  subgraph 采集[① 采集层 Instrumentation]
    direction TB
    ACT["Spring Boot Actuator<br/>+ Micrometer"]
    JVM["JVM / OS meters<br/>(自动: 堆/GC/CPU/磁盘)"]
    MW["中间件 meters<br/>(Hikari/Redis/MySQL/ES)"]
    BIZ["业务 meters<br/>(HTTP RED / DDE API)"]
    JVM & MW & BIZ --> ACT
  end

  subgraph 暴露["② 暴露层"]
    EP["/actuator/prometheus<br/>(Prometheus 文本格式)"]
    HEALTH["/actuator/health<br/>(存活 / 就绪探针)"]
    ACT --> EP
    ACT --> HEALTH
  end

  subgraph 存储传输["③ 采集与存储"]
    PROM["Prometheus<br/>定时 scrape (15~30s)"]
    EP -->|"scrape"| PROM
  end

  subgraph 可视化["④ 可视化与告警"]
    GRAF["Grafana<br/>仪表盘"]
    ALERT["告警规则<br/>→ 通知渠道"]
    PROM --> GRAF
    PROM --> ALERT
    ALERT --> NOTIFY["平台 SystemNotify<br/>/ 邮件 / IM webhook"]
  end

  subgraph 已有[已有资产]
    LOG["CallApiLog (ES)<br/>业务调用明细"]
    ES["OperationLog (ES)<br/>操作审计"]
  end

  GRAF -.下钻.-> LOG
  GRAF -.关联.-> ES
```

五个层次各司其职、单一组件可替换：Actuator/Micrometer 负责"采"，Prometheus 端点负责"暴露"，Prometheus 负责"拉取与存储"，Grafana 负责"看"，告警规则负责"报"。

### 4.2 组件选型与部署拓扑

| 层 | 组件 | 版本建议 | 部署 |
| --- | --- | --- | --- |
| 采集 | `spring-boot-starter-actuator` + `micrometer-registry-prometheus` | 随 Spring Boot 3.5.x BOM | 内嵌于主进程、定时任务进程 |
| 暴露 | Actuator 端点 `/actuator/prometheus`、`/actuator/health` | 同上 | 同上，独立 management 端口或鉴权 |
| 存储 | Prometheus | ≥ 2.50 | 独立进程（可与平台同机或独立） |
| 可视化 | Grafana | ≥ 11 | 独立进程 |
| 告警 | Prometheus Alertmanager（二期） / Grafana Alerting | 随版本 | 独立进程或 Grafana 内置 |

**采集目标（scrape targets）**：
- 主 API 进程 `locode-background-apis`：`<host>:<management-port>/actuator/prometheus`
- 定时任务进程 `locode-timed-task-agent`：同上
- （可选）基础设施节点：node_exporter（CPU / 内存 / 磁盘 / 网络主机级指标）

> **部署形态说明**：locode 当前为主进程 + 定时任务进程的双进程形态，一期按"少量实例、单 Prometheus"规划；架构本身支持后续横向扩展为多实例集群（Prometheus scrape 天然支持多 target）。

### 4.3 与 locode 现有架构的融合

1. **双进程都接入**：主进程与定时任务进程共享同一套 `locode-platform-core`，在 core 层引入 Actuator/Micrometer 依赖与公共配置，两个进程同时获得指标能力。定时任务进程的指标以独立 `job` 标签区分。
2. **多租户标签约束**：Micrometer 指标默认**不**把 `topUnit`（租户）作为高基数标签写入 Prometheus（避免标签爆炸 / 存储膨胀）。租户级视角通过：(a) 低基数维度（如租户分桶）或 (b) 复用 `CallApiLog` 的租户统计能力提供，而非全量打标签。
3. **复用 CallApiLog**：业务面板的"按 API / 应用 / 租户的调用量、错误率、耗时"直接消费 `CallApiLogManagerImpl` 已有统计方法；实时 RED 指标由 Micrometer HTTP 指标提供。两者在 Grafana 通过链接 / 注解下钻打通。
4. **告警通道复用**：Alertmanager webhook → 平台 `SystemNotify` / NotificationCenter，或邮件 / IM，避免另建通知体系。
5. **Hikari / Redis / ES 指标**：读取各客户端内置指标（`HikariPoolMXBean`，已有 `snapshotPoolStatus()`、Lettuce micrometer binding、ES 客户端统计），无需额外探针。

### 4.4 数据流（一句话）

`业务/资源运行时 → Micrometer 采集 → Actuator 暴露 → Prometheus 拉取存储 → Grafana 可视化 / Alertmanager 告警 → 平台通知`；明细下钻时 `Grafana → CallApiLog(ES) / OperationLog(ES)`。

---

## 5. 监控指标体系

> 原则：资源类用 **USE**，服务类用 **RED**。下表给出每层的核心指标、来源与告警建议。

### 5.1 基础设施层（USE：CPU / 内存 / 磁盘 / 网络）

| 指标 | 含义 | 来源 | 告警建议 |
| --- | --- | --- | --- |
| `system_cpu_usage` / `process_cpu_usage` | 系统 / 进程 CPU 使用率（Utilization） | Micrometer 自动 | >85% 持续 5min |
| 系统负载（load average） | CPU 饱和度（Saturation） | node_exporter / 系统指标 | > 核数 ×1.5 |
| 物理内存使用率 | 内存 Utilization | node_exporter / OS | >90% |
| 磁盘空间使用率（`/`、数据目录、日志目录） | 磁盘 Utilization | node_exporter / `File.getUsableSpace` | >85%（告）/ >95%（紧） |
| 磁盘 I/O 饱和度（iostat） | 磁盘 Saturation | node_exporter | await 持续偏高 |
| 网络吞吐 / 丢包 | 网络 Utilization / Errors | node_exporter | 丢包率 > 阈值 |

> 主机级指标建议引入 **node_exporter**（与 Prometheus 同生态，零成本）。若一期不引入 node_exporter，JVM 自带的 `disk_free` / `system_cpu_usage` 可作为进程视角的降级覆盖。

### 5.2 JVM 运行时层

| 指标 | 含义 | 来源 | 告警建议 |
| --- | --- | --- | --- |
| 堆 / 非堆内存已用 / 已提交 / 上限 | 内存 Utilization / Saturation | Micrometer 自动 | 堆使用率 >85% |
| GC 次数与耗时（按收集器分） | 停顿与频率（Errors/Saturation） | Micrometer 自动 | Full GC 频率 / 单次 > 阈值 |
| 活跃 / 峰值线程数，死锁检测 | 线程 Saturation | Micrometer 自动 | 死锁立即告警 |
| 加载类数 | 运行时状态 | Micrometer 自动 | — |

> 参考现成仪表盘 [JVM SpringBoot3 #22108](https://grafana.com/grafana/dashboards/22108)，一期可直接导入。

### 5.3 中间件层

| 中间件 | 核心指标 | 来源 |
| --- | --- | --- |
| **HikariCP 连接池**（主池 + 业务库动态池） | 活跃 / 空闲 / 总 / 等待连接数、等待线程数、泄漏检测计数 | `HikariPoolMXBean`（已有 `snapshotPoolStatus()`）+ Micrometer binding |
| **MySQL**（平台库 + 业务库） | 连接数、慢查询、QPS | Hikari 泄漏日志 + 可选 mysqld_exporter |
| **Redis**（缓存 db3 / Session db4，Lettuce） | 命令延迟、连接数、内存、命中率 | Lettuce Micrometer binding / Redis INFO |
| **Elasticsearch**（日志后端） | 写入延迟、集群健康、连接 | ES 客户端统计 / `_cluster/health` |

### 5.4 应用与 HTTP 层（RED）

| 指标 | 含义 | 来源 |
| --- | --- | --- |
| `http_server_requests_seconds_*`（count/sum/max） | Rate / Duration | Micrometer 自动（Spring MVC 拦截） |
| 按 status 分类的错误数 | Errors | 同上（4xx / 5xx） |
| P50 / P95 / P99 延迟 | Duration 分布 | Micrometer 百分位 |
| Tomcat 线程池（忙碌 / 最大） | Saturation | Micrometer 自动 |

### 5.5 业务 / 平台层（DDE / 定时任务 / 租户）

| 指标 | 来源 | 说明 |
| --- | --- | --- |
| DDE API 调用量 / 错误率 / 耗时（按 optApi / application） | Micrometer 自定义埋点 **+** `CallApiLog` 统计 | 实时看趋势（Micrometer），明细查 `CallApiLog` |
| DDE 节点级耗时（SQL / HTTP / 文件等节点） | `CallApiLogDetail` | 节点级性能定位 |
| 定时任务调度 / 作业执行状态 | Agent `/about`（`TaskSchedulerStatus` / `JobExecutorStatus`） | 已有现成数据，主应用需建 agent 注册表周期拉取 |
| 平台进程存活 / 就绪（主进程 + Agent） | `/actuator/health` + Agent `/heartbeat` | 两进程探针 |
| 活跃租户 / 应用数 | 平台库轻量查询 | 容量与租户分布 |

### 5.6 指标命名与基数控制规范

- **命名**：遵循 Micrometer / Prometheus 约定（`<域>_<指标>_<单位>`，如 `locode_dde_api_duration_seconds`）。
- **基数控制（关键）**：
  - **禁止**把 `userId`、`optApiId`、`topUnit`、`uri`（含路径变量）等高基数值作为标签——会导致 Prometheus 标签爆炸。
  - 仅用低基数标签：`application`（受控）、`outcome`（success/error）、`exception`（异常类，受控）、`job`（进程）、`instance`。
  - 高基数维度（如具体 API、租户）的需求交给 `CallApiLog` 统计能力，不进 Prometheus。

---

## 6. 关键技术实现要点

### 6.1 Actuator + Micrometer 接入

- 在 `locode-platform-core`（或 `locode-background-apis`）引入：
  - `spring-boot-starter-actuator`
  - `micrometer-registry-prometheus`（Spring Boot 3.5.x BOM 已管理版本）
- 暴露端点：`management.endpoints.web.exposure.include = health,info,prometheus`。
- **安全**：Actuator 端点置于独立 management 端口（`management.server.port`）或纳入平台鉴权过滤链，**不**随业务端口公开。
- 两进程共用同一套 core 配置，自动获得一致的指标。

### 6.2 Prometheus 采集与存储

- scrape 配置两个 job：`locode-api`、`locode-task-agent`，间隔 15~30s。
- 保留期：一期建议 15~30 天（按磁盘调整）。
- 录制规则（recording rules）：预计算 RED 的 rate / error_ratio / 百分位，降低面板查询压力。

### 6.3 Grafana 仪表盘设计

建议仪表盘分组：

1. **平台总览**：两进程存活、整体 QPS / 错误率 / P99、CPU / 内存 / 磁盘健康灯。
2. **JVM 运行时**：堆 / GC / 线程 / 类加载（导入 #22108）。
3. **中间件**：HikariCP 连接池 / Redis / ES / MySQL。
4. **DDE 业务**：API 调用趋势、Top 慢 API、Top 失败 API、错误率（数据源：Prometheus 实时 + CallApiLog 统计接口）。
5. **定时任务**：任务执行 / 失败率。

下钻：Grafana 面板项配置链接到 CallApiLog 查询页（按时间窗 + API 过滤）。

### 6.4 业务指标埋点（DDE）

- **实时 RED**：在 `RunOptApiImpl` / `BizOptFlowImpl` 执行入口与出口，用 Micrometer `Timer` / `Counter` 记录按 `outcome` 的耗时与错误（**标签只用低基数维度**，optApi 身份用 CallApiLog 承载）。
- **不重复造轮子**：按 optApi / 应用 / 租户的明细统计继续走 `CallApiLogManagerImpl` 的 `statApiCallSumBy*` / `statTopActive/Failed`。
- 埋点须轻量、异步、不抛异常影响业务（参照 CallApiLog 的异步队列思路）。

### 6.5 告警规则与通知

- 二期引入 Alertmanager 或 Grafana Alerting。
- 告警分级：P0（进程宕机、磁盘满、5xx 洪峰）→ 即时；P1（CPU / 内存 / 连接池饱和趋势）→ 预警。
- 通知通道：webhook → 平台 `SystemNotify` / 邮件 / IM。
- 告警去重 / 抑制 / 恢复通知，避免告警风暴。

### 6.6 安全与多租户隔离

- Actuator 端点鉴权隔离。
- Grafana 接入平台 SSO 或独立鉴权，按角色限制可见仪表盘。
- 监控指标**不携带**租户明细（见 5.6 基数控制），租户级问题通过 CallApiLog 的租户统计定位。

### 6.7 复用现有内部计数器（零新建采集逻辑）

代码盘点发现两块**已实现但未对外暴露**的计数器，应优先通过 Micrometer 接入而非新写采集代码：

- **`TransactionScopeMetrics.snapshot()`**（事务 scope）：将其 active / committed / rolledBack / rejectedDirtyEntry / partialCommits / forcedCloses 等注册为 Micrometer `Gauge` / `Counter`，直接进入 Prometheus，无需重复实现。
- **`AbstractDBConnectPools.snapshotPoolStatus()`**（Hikari 连接池）：将每个业务库连接池的 active / idle / total / awaiting 注册为带 `pool` 标签的 `Gauge`（低基数，`pool` 为配置名），即得连接池饱和度面板。
- **Agent `/about`**：主应用建立轻量 agent 注册表后，周期性拉取 `/about` 并转换为 `locode_agent_*` 指标（pending / running / stale 任务数、claim 延迟等）。

> 这三项让一期在"中间件 / 平台层"获得现成数据，显著降低采集工作量。

---

## 7. 分阶段研发计划（概览）

> 详细任务拆解、里程碑与人力估算见 [service-monitoring-roadmap.md](./service-monitoring-roadmap.md)。

| 阶段 | 目标 | 核心交付 | 周期估算 |
| --- | --- | --- | --- |
| **一期 M1：基础指标** | 补齐"指标"这条腿，开箱即用 | Actuator + Micrometer + Prometheus + Grafana；基础设施 + JVM + HTTP 指标；总览仪表盘；健康探针 | 2~3 周 |
| **二期 M2：业务与中间件 + 告警** | 覆盖 USE + RED 全景，闭环告警 | Hikari/Redis/ES 指标；DDE 业务埋点与业务面板（打通 CallApiLog）；Alertmanager + 平台通知；下钻 | 3~4 周 |
| **三期 M3：链路与高级** | 补齐"链路"，可观测三支柱完整 | OpenTelemetry / SkyWalking 链路；租户级视角；容量与 SLO | 按需评估 |

---

## 8. 风险与应对

| 风险 | 影响 | 应对 |
| --- | --- | --- |
| Micrometer 高基数标签导致 Prometheus 存储膨胀 | 磁盘 / 性能 | 严格执行 5.6 基数规范；上线前 review 标签 |
| 业务埋点增加 DDE 执行开销 | 性能 | 异步 / 轻量埋点；压测对比；参照 CallApiLog 异步模式 |
| Actuator 端点暴露敏感信息 | 安全 | 独立 management 端口 + 鉴权；最小暴露集 |
| 新增 Prometheus/Grafana 增加运维负担 | 运维 | 一期最小部署；提供 docker-compose / 部署脚本；纳入平台部署文档 |
| 与多租户隔离冲突 | 数据泄露 | 指标不带租户明细；Grafana 按角色控制 |

---

## 9. 附录

### 9.1 参考资料

**方法论**
- [The 3 Pillars of Observability — Elastic](https://www.elastic.co/blog/3-pillars-of-observability)
- [Three Pillars of Observability — IBM](https://www.ibm.com/think/insights/observability-pillars)
- [USE Method — Brendan Gregg](https://brendangregg.com/usemethod.html)

**技术栈**
- [Observability with Spring Boot 3 — spring.io](https://spring.io/blog/2022/10/12/observability-with-spring-boot-3/)
- [Spring Boot Actuator Metrics — docs.spring.io](https://docs.spring.io/spring-boot/reference/actuator/metrics.html)
- [Configure Spring Boot to generate Prometheus metrics — Grafana Docs](https://grafana.com/docs/grafana-cloud/platform/knowledge-graph/advanced-configuration/enable-prom-metrics-collection/application-frameworks/springboot/)
- [JVM SpringBoot3 Dashboard #22108 — Grafana](https://grafana.com/grafana/dashboards/22108-jvm-springboot3-dashboard-for-prometheus-operator/)

**同类平台**
- [Mendix Operation Metrics](https://docs.mendix.com/developerportal/operate/metrics/) · [Monitor Mendix with Datadog](https://www.mendix.com/blog/monitor-your-mendix-apps-with-datadog/)
- [OutSystems Monitoring & Troubleshooting](https://success.outsystems.com/documentation/11/monitoring_and_troubleshooting_apps/)
- [MuleSoft Monitoring Dashboards](https://docs.mulesoft.com/hybrid-standalone/monitoring-dashboards-hybrid)

**对比**
- [Apache SkyWalking Micrometer Observations Setup](https://skywalking.apache.org/docs/main/next/en/setup/backend/micrometer-observations/)
- [OpenTelemetry vs Micrometer for Java Metrics — OneUptime](https://oneuptime.com/blog/post/2026-02-06-compare-opentelemetry-vs-micrometer-java-metrics/view)

### 9.2 术语表

- **USE**：Utilization / Saturation / Errors，资源监控方法。
- **RED**：Rate / Errors / Duration，服务监控方法。
- **TSDB**：时序数据库（Time-Series Database），本方案中为 Prometheus。
- **Scrape**：Prometheus 主动拉取指标端点的动作。
- **Cardinality（基数）**：指标标签取值组合数；过高会撑爆存储。

### 9.3 现状核实结果（代码盘点，2026-08-13）

> 下列结论已由全量代码盘点核实：

- ✅ `CallApiLog` 写入 **Elasticsearch**（索引 `call_api_logs`），并非 MySQL；PO 在 `locode-platform-adaptor`，DAO/Manager 在 `locode-platform-core`。
- ✅ `OperationLog` 经 AOP 切面 + `OperationLogCenter` 异步批量写入 Elasticsearch（索引 `operation_logs`），生产实现 `ElkOptLogManagerImpl`。
- ✅ 连接池为 **HikariCP**，**Druid 未实际引入**（仅 pom 版本号属性）；主池 / agent 池已开 leak-detection。
- ✅ **无** `spring-boot-starter-actuator` / `micrometer-*` / Prometheus 依赖，**无** `management.*` 配置——监控从零引入。
- ✅ **不存在** 独立 `TaskLogManager`，定时任务日志由 `CallApiLogManager` 兼任。
- ✅ 主代码**无** JVM/CPU/磁盘/线程池指标采集（仅测试类 `PerformanceSampler` 用 `Runtime` 采样堆内存）。
- ✅ 现成可复用内部计数器：`TransactionScopeMetrics`、`AbstractDBConnectPools.snapshotPoolStatus()`（均未对外暴露）。
- ✅ Agent 已有 `/heartbeat` + `/about`（`AgentAboutInfo` 含 `TaskSchedulerStatus` / `JobExecutorStatus`）。
- ✅ 前端**无**监控页面；可复用 `log-admin-host.ts` 适配器模式、`ApiLogsPanel.tsx`。

> 仅保留两项落地前确认：

- ⚠️ Agent 监控仍缺：主应用无 agent 注册表 / 地址清单，需新建发现机制才能聚合多 agent 健康状态。
- ⚠️ 部署形态：实际实例规模（单机 / 少量 / 集群）与是否需 Prometheus 高可用，待一期落地前确认（一期按单 Prometheus 规划）。
