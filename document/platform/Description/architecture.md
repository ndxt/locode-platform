# Locode 现有总体架构（第二版）

> 2026-09-15 文件与项目配置重构补充：文件目录由应用 workspace 统一管理；业务模块（菜单）组织权限、业务日志、工作流业务上下文、数据范围定义和接口。IDE 将相关入口合并为“配置与管理”。文档身份、A/M 授权、目录浏览与离线目录契约见 [文件、文档与权限的组织方式](./file-and-permission-organization.md)，其中单独记录数据切换与验收状态。以下历史盘点中的模块文件组织描述不作为新开发约定。

> 状态：基于当前代码库的架构盘点，供后续智能设计与本体模型设计使用。
>
> 范围：Java 后端、`locode-www` 现代前端、表结构 / 页面 / API / 工作流四类设计工件，以及 `document/mcp` 已分析的 AI 与 MCP 能力。本文描述**已经存在的实现**，不把目标方案当作现状。未覆盖的细节将在后续专题中细化。
>
> 版本说明：第一版为 2026-07 基线。第二版（2026-09-01）在第一版基础上收编了三块已完成工作的
> 事实：DDE 数据范围权限（`document/dde/process/data-scope-power`，第一/二阶段已实施）、数据集成（调度）
> 与数据治理底座（`document/dde/process/DataMiddlePlatform`，阶段 0–4 已实施）、工作流引擎审批业务加强
> 与可靠性专项（`document/workflow`，2026-08 已实施）。计划中的本体论与最佳实践仍不计入现状。
>
> 位置说明：本文于 2026-09-01 从 `document/ai-prompt/model-design/` 迁移至 `document/platform/`
> （平台能力文档目录，见 [README.md](../README.md)）；全仓引用已同步更新。

## 1. 一句话定位

Locode 是一个以租户、应用和模块作为业务边界，把数据资源、页面、可执行 API、工作流等工件以可编辑描述保存，并由运行时引擎执行的低代码平台。现代前端提供统一编辑器与多种领域插件；后端提供元数据、DDE、工作流等领域服务。设计期 AI 通过工件上下文、MCP 工具和浏览器 Agent Runtime 接入；应用业务助手复用 AgentBubble 和 Node 编排，Java 保持业务执行权威，两者权限场景分开。

平台的核心不是单一的“页面生成器”，而是下列链路：

```mermaid
flowchart TB
  User[用户 / 开发者 / 外部 Agent]

  subgraph Web[设计与交互层：locode-www]
    Shell[Locode Shell / Preview\nReact + TypeScript + Vite]
    Editor[编辑器宿主\neditor-ui + editor-core]
    Plugins[领域插件\n数据 ER、页面、Gateway API、工作流、文件等]
    Runtime[页面运行引擎\nengine]
    Shell --> Editor --> Plugins
    Editor --> Runtime
  end

  subgraph API[平台服务层：Spring Boot]
    Gateway[主 API 进程\nlocode-background-apis /apis]
    System[系统、认证、租户、组织、权限、应用]
    Resource[资源与元数据\n数据服务、表结构、字典、规则]
    Page[页面草稿与发布]
    DDE[DDE API 定义与执行引擎]
    Flow[工作流定义与运行引擎]
    Base[文件、消息、日志、项目等基础领域]
    Gateway --> System & Resource & Page & DDE & Flow & Base
  end

  subgraph Infra[基础设施与外部资源]
    MainDB[平台关系库]
    Redis[Redis：缓存 / Session]
    FileStore[文件存储]
    DataSource[租户数据服务\n外部或受管数据库 / ES / HTTP / Redis]
    TaskAgent[独立定时任务进程\nlocode-timed-task-agent]
  end

  User --> Shell
  Shell <--> Gateway
  Gateway <--> MainDB
  Gateway <--> Redis
  Gateway <--> FileStore
  Resource <--> DataSource
  DDE <--> DataSource
  TaskAgent --> DDE
  TaskAgent <--> MainDB
```

## 2. 分层与部署边界

| 层次                    | 当前实现                                                       | 主要职责                                                                                                                                                                                                                                                                                                                                                |
| ----------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 设计与运行前端          | `locode-www` pnpm monorepo，React 19、TypeScript、Vite         | 应用工作台、可视化编辑、草稿同步、页面预览、插件装配、AI 交互入口。活跃实现位于 `apps/*`、`packages/*`、`packages/editor-plugins/*`。                                                                                                                                                                                                                   |
| 主 API 进程             | `locode-background-apis`                                       | Spring Boot 主服务，默认上下文为 `/apis`；聚合系统、应用、资源、页面、DDE、工作流、文件等控制器。                                                                                                                                                                                                                                                       |
| 核心领域库              | `locode-platform-core`                                         | 领域 PO / DAO / Manager / Controller，以及资源、DDE、工作流等执行逻辑。                                                                                                                                                                                                                                                                                 |
| 适配契约库              | `locode-platform-adaptor`                                      | DDE 图模型、业务操作接口、文件与响应等跨模块契约，避免执行模型直接耦合于具体领域实现。                                                                                                                                                                                                                                                                  |
| 定时任务 / 作业执行进程 | `locode-timed-task-agent`                                      | 独立 Spring Boot / Quartz 进程。除按配置筛选定时 DDE API 并调用 `RunOptApi.callApiFromAgent(...)` 外，2026-08 起承担作业执行器角色：`JobRunPoller` 轮询平台库 `F_DDE_JOB_RUN` 中的 PENDING 作业，CAS 抢占后由 `JobExecutor` 执行并回写终态。控制面（主 API 进程）与 agent 之间只共享数据库，无 HTTP/MQ。这里的 _agent_ 指任务代理，不等同于 LLM Agent。 |
| 外部依赖                | JDBC 数据库、Redis、文件系统、可选 Elasticsearch、受管数据服务 | 平台库保存身份、工件、定义、日志和运行态；资源模块还可连接应用数据源。                                                                                                                                                                                                                                                                                  |

主 API 的 Springdoc 分组也反映了当前后端领域边界：系统、平台与应用、基础服务、文件、资源与元数据、页面、DDE、工作流、项目管理、IM。

## 3. 租户、应用和资源隔离模型

### 3.1 逻辑作用域

当前系统以 `topUnit`（顶级机构 / 租户）作为核心租户键，而不是在代码中把每个租户固定映射为一个独立的主库或独立部署单元。`TenantInfo`、应用、页面、DDE API、流程定义和流程实例等对象均保存 `topUnit`；用户通过机构成员关系进入租户。

```mermaid
flowchart LR
  Tenant[租户 topUnit]
  Unit[机构 / 用户组]
  User[用户]
  Role[角色与组角色]
  App[应用 applicationId]
  Module[模块 moduleId]
  Workspace[应用 workspace\n文件目录与稳定对象引用]
  Resource[资源 resourceId\n数据服务、字典、规则、权限表达式]
  Artifact[设计工件\n表 / 页面 / API / 流程]

  Tenant --> Unit --> User
  User --> Role
  Tenant --> App
  App --> Module
  App --> Workspace -->|目录组织| Artifact
  Module -->|业务关联、权限与上下文| Artifact
  Tenant --> Resource
  App -->|ApplicationResources\nR / W 关联| Resource
  Role -->|应用成员 / 开发者 / 管理员| App
```

隔离和授权由多层共同完成：

- **用户隔离**：`UserUnit` 的租户成员关系是 `SecurityMetadata.isTenantUser(...)` 的基础；认证信息由 Session / JWT 过滤链提供。
- **角色隔离**：`CertificateFilterAspect` 从控制器参数解析 `topUnit`、`applicationId` 等表达式，校验租户成员、租户管理员、项目经理或项目开发者等角色；业务代码也会调用 `SecurityMetadata.assertAdminOrDeveloper(...)` 等断言。
- **应用隔离**：`ApplicationInfo` 归属 `topUnit`；`ModuleInfo` 归属应用；应用资源关系 `ApplicationResources` 记录资源类型及只读 (`R`) / 可写 (`W`) 关联。
- **资源隔离**：`DataService` 是可配置的数据服务；表结构、元数据和数据操作通过 `serviceId` 选择资源。资源授权、应用绑定、控制器权限和 DDE 数据权限共同决定可访问范围。

因此，现状可概括为“**共享平台服务 + 租户键、成员关系、应用归属和资源授权的逻辑隔离**”。具体数据源是否物理独立由数据服务配置决定，不能仅由 `topUnit` 字段推断为固定的一租户一库。

## 4. 统一工件模型：设计态、发布态与运行态

四类核心低代码工件都已经具备可被 AI 消费的结构化载体，但描述格式和生命周期尚未统一为单一模型。

| 工件         | 设计态                                                          | 发布 / 运行态                                             | 主要描述载体                                                               | 执行或消费者                                        |
| ------------ | --------------------------------------------------------------- | --------------------------------------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------- |
| 数据资源与表 | `TableStruct`、`F_APPLICATION_DOCUMENT` 中的 `tableDesign` 文档 | 物理表 / 视图与 `MetaTable`、`MetaColumn`、`MetaRelation` | 表、列、关系、视图 SQL、ER 图 JSON；文档正文以 `resourceId` 关联数据库资源 | `TableStructManagerImpl`、元数据查询 / DDE 数据节点 |
| 页面         | `PageDraft`                                                     | `PageDefine`                                              | PC / 移动页面定义 JSON、数据结构                                           | 前端 `@shenbi/engine` 渲染；后端页面定义接口        |
| 业务 API     | `OptApiDraft`                                                   | `OptApiInfo`                                              | `dataOptDescJson`（节点图）、`extProps`（请求 / 返回等）、`schemaProps`    | 动态路由、`RunOptApiImpl`、`BizOptFlowImpl`         |
| 工作流       | `FlowInfo(flowVersion=0)`                                       | `FlowInfo(flowVersion>0)` 与 `FlowInstance`、节点实例     | `flowJsonDesc`、节点、连线、角色、变量、阶段                               | 工作流服务族、待办与实例运行时                      |

页面和 DDE API 的发布逻辑是把草稿内容复制到同 ID 的正式记录；DDE 发布后会刷新应用的路由元数据。工作流用版本 `0` 表示草稿、正版本表示发布定义，实例记录其使用的流程版本。表结构是其中最接近物理资源的工件：发布前生成并校验 DDL，实际执行后记录发布日志，并同步元数据。

这说明当前平台已具备“**可编辑定义 → 审核 / 发布 → 可执行运行态**”的共同骨架；但各工件的 JSON Schema、版本语义、校验结果和依赖关系仍分散在各领域中，是后续统一智能设计模型需要优先面对的事实。

## 5. 核心领域与执行链路

### 5.1 资源管理与表结构设计

资源域不仅管理表，还包含数据服务、元数据、数据字典、校验规则、角色公式与国际化。表结构设计的关键类是 `TableStructManagerImpl`：

1. 保存 / 修改 `TableStruct`，维护未发布、待发布、已发布等状态；可从创建 SQL 或视图 SQL 反推部分结构。
2. 根据 `DataService` 的数据库类型，比较待发布结构和已同步的 `MetaTable`，生成创建或变更 DDL。
3. `publishTable(...)` 校验定义、在目标 JDBC 数据源事务中执行 DDL、写入 `TablePublishLog`。
4. 成功后将表 / 列 / 关系同步到 `MetaTable`、`MetaColumn`、`MetaRelation`，供数据查询、ER 图、DDE 节点及 AI 上下文复用。

资源事务包中的 `ResourceScope`、`TransactionScope` 和连接池封装用于在 DDE 等跨资源操作中管理连接和事务结果。

项目资源配置与系统管理的应用资源配置共用表格和资源命令。项目侧不提供引入资源操作，缺少本地文件数据库时可创建。资源绑定通过 `ApplicationResourcesManagerImpl.ensureApplicationTableDesignDocument` 及 workspace 事务登记表设计文档，文件树以 `db` 类型展示，避免仅创建资源而遗漏设计文件。

### 5.2 页面设计与页面运行

后端页面域维护 `PageDraft` 与 `PageDefine`，包含页面定义、移动端定义及数据结构字段；`PageDefineManagerImpl.publishPageDraft(...)` 将草稿发布为正式页。现代前端则将页面能力拆为清晰的三层：

- `@shenbi/schema`：页面 Schema、动作、表达式、组件契约、上下文 Schema 的唯一类型来源；
- `@shenbi/engine`：将 `PageSchema` 编译、运行并渲染为 React 页面；
- `@shenbi/editor-core` / `@shenbi/editor-ui`：编辑器状态、命令、历史、文件持久化、宿主壳与扩展点。

应用 shell 通过后端同步 VFS 保存和读取草稿，本地 IndexedDB 用于工作区映射与写穿缓存；页面画布、React 页面编辑等能力作为插件接入宿主。

### 5.3 DDE：可视化 API / 业务逻辑引擎

DDE（数据处理引擎）把一个 API 定义为可执行的有向图：`OptApiDraft` / `OptApiInfo` 的 `dataOptDescJson` 被解析为 `DataOptStep`、`OptNode` 和 `LinkEdge`。定义同时携带路由、方法 / 触发类型、默认参数、缓存、日志、异常回滚和请求 / 返回描述。

运行链路为：

```text
HTTP 动态路由 / 调试 / 定时任务
  → RunOptApiImpl（上下文、缓存、日志、定时信息）
  → BizOptFlowImpl（图调度、分支、循环、模块调用、重试、事务）
  → BizOperation 注册表中的具体节点
  → 数据源 / 文件 / 系统服务 / 工作流 / 外部 HTTP 等
  → DataOptResult / 调用日志
```

节点按 6 个注册器（`@Component`）装配到 `BizOptFlowImpl.registerOperation`：data（11 个：sqlQuery / sqlWrite / sqlRun / http / esQuery / esWrite / redisRead / redisWrite / query / update 等）、logic（23 个：check / stat / map / script / 集合运算等）、file（22 个：csv / excel / ftp / sqlite 等）、system（15 个：notice / dictionary / logWrite 等）、workflow（11 个，见 §5.4）、hub（8 个：sqlAnalyze / schemaInspect / recordMatch / jobContext / jobSubmit / jobDependency / jobRunQuery / jobRunControl），另有 7 个引擎内置控制节点（start / results / branch / callModule / cycle / finishCycle / jumpCycle）。算子清单与前端契约、fixture、`dde-operator-manifest.json` 保持四源同步。DDE 因而既是业务 API 引擎，也是当前最适合被封装为 AI Action / Tool 的可执行能力库。

#### 5.3.1 作业运行模型（JobRun，2026-08 落地）

DDE API 除同步调用外，已具备面向数据集成的长时作业执行模型：

- 平台主库新增唯一一张运行态表 `F_DDE_JOB_RUN`（`dde/po/JobRun.java`），状态机为 PENDING → RUNNING → SUCCESS / FAILED / CANCELLED，抢占靠 `markRunning` 条件更新（CAS），提交靠 dedupeKey 幂等；
- 支持 DAG 依赖触发（下游全依赖 barrier）、按业务日期的补数据（backfill）、持久化重试（重试实例复制失败实例的 progressJson 断点）、协作式取消（`jobRunControl`，明确拒绝 pause/resume）；
- 编排入口是 4 个生产注册的 hub 算子（jobSubmit / jobDependency / jobRunQuery / jobRunControl）加 `JobController` 管理 API；作业可视化由编辑器内"日志与状态"面板承担，平台不内置数据中台业务页面；
- 数据边界：治理事实（元数据快照、血缘边、质量规则、集成水位）存**被研发项目库**（`dmp_*` 模板表），普通 DDE flow 不得直写平台 `f_meta_*` 或 `f_dde_job_run`。

#### 5.3.2 数据范围权限（2026-08 第一/二阶段落地）

DDE 数据权限在原有 RolePower（操作权限）之上补齐了行级数据范围：

- 配置载体：`OptDataScope`（数据范围定义，含 FILTER_CONDITION 表达式与机构表达式 DSL）+ API 绑定的 `OPT_SCOPE_CODES`，权威存储格式规范见 `document/dde/process/data-scope-power/08-data-scope-config-spec.md`；
- 产品语义：**按需启用**——API/目标完全未配置时放开访问，已配置但无效时失败关闭（fail-close）拒绝；主体覆盖用户、匿名、API Client、定时任务；
- 执行机制：元数据驱动算子（query/update）由平台全自动注入过滤；参数驱动 SQL 经 `centit-database` 的 `ParamsDrivenSQL` strict API 按 `{required ...}` 锚点注入并报告锚点覆盖；写保护区分旧行（update/delete 校验数据库旧行）与新行（insert/merge 校验新行）；GET 缓存禁用；
- 设计期保障：`DataScopeExpressionValidator` 保存时编译校验（错误消息国际化），permission 插件提供"全部数据 / 指定数据范围 / 不启用"三态授权界面与本人/本机构/本机构及下级/仅下级四预设模板；
- 已裁决的边界：不做数据库管理系统式的行权限建模（ROW_SCOPE_CONFIG 提案已否决）；字段权限（明文/脱敏/隐藏）为后续候选（D10 待裁决）。

#### 5.3.3 数据集成与治理底座（数据中台工具路线，2026-08 阶段 0–4 完成）

平台对"数据中台"类需求的路线是**做研发数据中台的工具底座，不内置数据中台业务**（详见 `document/dde/process/DataMiddlePlatform/阶段3-4集成能力总结报告.md`）：

```text
L0 作业运行模型（JobRun + timed-task-agent 执行器）   → 已落地（生产迁移/部署验收为条件项）
L2 执行算子（既有 90 算子 + 组合模板）                → 已落地（模板经真实 MySQL 专项测试）
L3 管理外壳（数据源管理、监控看板、血缘图等页面）      → 由被研发项目用页面编辑器 + DDE CRUD 自建
```

已交付的组合模板（`document/dde/BestPractice`，形态为"既有算子 + 项目库表 + flow JSON"，不是新算子）：阶段 1 集成模板（`full-table-sync` 页批全量、`watermark-increment` 水位增量 CAS、`ddl-sync` 探查-差异-受控 DDL），阶段 3-4 治理组合模板（元数据扫描-发布、SQL 表级血缘采集、递归血缘/影响查询、有界质量作业），阶段 5 流程业务集成（业务侧统一待办表 `biz_flow_task` 与操作流水表）。每条模板带验收矩阵与真实库测试证据。**明确不具备且为非目标**：日志级 CDC（binlog/日志位点）、指标体系/资产目录/主数据（阶段 5，用户决定不实施）；API 图血缘与字段级血缘为条件阻塞项。

### 5.4 工作流引擎

> 权威背景材料为 `document/workflow/Description/workflow-engine-overview.md`（2026-08，已收编
> `document/ai-prompt/workflow/` 历史文档并与代码逐项核对）；此处只保留架构视角摘要。

工作流域分离定义、实例、节点实例、事件、变量、阶段、组织角色、任务和委托等 16 张持久表。`FlowInfo` 维护流程图、节点和迁移；`FlowInstance` 记录运行版本、发起人、租户 / 应用 / 模块、状态和计时信息；26 个领域服务按引擎核心、定义、生命周期、任务、查询/统计/视图、支撑六组拆分。与 DDE 引擎双向互调是核心特征：DDE 编排通过 11 个工作流组件驱动流程（统一经 `WorkflowDdeTenantGuard` 租户防护），流程自动节点经 `CallDdeApi` 回调 DDE API。

2026-08 完成的三块加强（均已实施并有测试证据）：

- **审批模式（路线 A：通用引擎上叠审批语义，零 DDL）**：`FlowApproveService` / `ApproveSupport` 提供审批宏（同意/拒绝/驳回）、会签/或签/票决的语义化配置、自由审批链（L 逐层 + F 后加签）、催办（与超时预警统一落 `f_flow_warning`）、同人自动沿用、审批变量按 token 分支隔离（`_approveResult_<nodeCode>`），并发提交语义为"先到先得"（流程行锁 + 组状态当前读）。政企审批主场景不再需要靠并行+汇聚+脚本手工组合。
- **表单增强（PageBinding）**：业务交互节点（C 节点）的 `optParam` 结构化为 PageBinding JSON（办理/查看页 + 参数映射表），提供"生成工作流办理页"脚手架，待办→页面跳转经前端桥接器端到端打通。
- **可靠性专项**：并发提交防护（条件更新 + 守卫）、超时动作限次重试与死信（零 DDL）、事件乐观认领（集群安全）、终态实例标记归档（180 天）与事件 TTL 清理（90 天）、创建/提交/定时任务/自动节点全链路 correlationId 贯穿。

工作流可通过 DDE 节点调用或被 DDE API 调用，待办查询则以应用和 `topUnit` 作为授权边界。前端 `editor-plugins/workflow` 同时提供流程定义画布（含审批节点快捷配置）、运行实例列表 / 图、上下文、诊断、日志和管理面板。已知的主要边界：发布并发仍是单机锁（多实例部署前需补 FLOW_DEFINE 唯一约束）、子流程端到端未系统验证、统一待办中心页面仍缺位（业务可用 `taskList` 组件或阶段 5 最佳实践的统一待办表自建）。

## 6. 现代前端架构

前端的稳定分层与协议关系如下（箭头表示主要依赖或装配方向，不表示所有包都是串行依赖）：

```text
schema ──> engine（页面编译 / 运行 / 渲染）
  │
  └──> editor-core（状态、命令、历史、VFS、Schema patch）
          └──> editor-ui（工作台壳、插件运行时、宿主桥接）

editor-plugin-api（唯一插件协议） <──> editor-ui
editor-plugin-api ────────────────────> editor-plugins/*（数据库 ER、Gateway、工作流、页面等）
editor-ui + editor-plugins/* + engine ──> apps/locode-shell 与 apps/preview（具体宿主）
```

其中，`editor-plugin-api` 定义 `PluginContext`、命令、菜单、面板、画布渲染器与快捷键等贡献点；领域功能不应直接写进编辑器壳。与本目标直接相关的插件包括：

- `database-er`：数据服务、表、关系、设计 / 元数据 / 物理库差异视图；
- `gateway`：`.api.json` 的 React Flow 编排。保存时会把参数默认值写入 DDE `extProps.params`，把 Gateway 编辑文档写入 `schemaProps.gatewayEditorDocument`；
- `workflow`：流程定义文档与后端流程格式互转，并呈现流程实例运行态；
- `page-canvas`、`react-page`、`setter`、`files`：页面编辑、源码页面、属性配置及工件文件工作流。

项目 IDE 的“配置与管理”由 dictionary 插件贡献统一侧栏，按数据与资源、业务模块、数据字典、校验规则、角色管理、权限管理、权限表达式、常量排序。业务模块和授权页面仍归 permission 插件，项目资源表格复用 admin 插件；保留原分栏、表格和操作方式。业务模块页显示全部模块并在右侧维护数据范围；授权页既可在业务下展开接口，也可按 workspace 目录浏览接口。两种浏览方式共享 A/M 授权数据及带 fingerprint 的保存契约。

`apps/locode-shell` 是后端同步的正式宿主，`apps/preview` 是预览与集成宿主。二者通过 API 客户端访问 Java 后端，并由 shell 的 VFS / draft-link 机制维护本地文件与远端草稿 ID 的对应关系。

## 7. AI、Agent 与 MCP：设计期与业务运行期

`document/mcp` 的既有分析表明，当前 AI 相关实现不应被理解为单一“内置 Agent 服务”。当前链路如下；业务助手动态目录改造的目标与现状分别说明：

| 能力线                     | 位置                                                               | 作用与边界                                                                                                                                                                                                                         |
| -------------------------- | ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DDE 的 MCP 工具描述        | `ApiMetaController`、`ApiMetaDataServiceImpl`、`McpToolBuilder`    | `/dde/meta/mcp-tools` 按用户、租户、应用等过滤已发布 DDE API，并生成工具描述。这是“把平台业务 API 变成可发现工具”的后端能力；该控制器本身不是 MCP stdio Server。                                                                   |
| 外部 CLI MCP Server        | `locode-www/vendor/claude-lib/packages/locode-mcp`                 | 独立 Node 进程，通过 MCP over stdio 面向 Codex、Claude Code、OpenCode 等客户端；工具处理器以 HTTP 调用 Java 后端，支持工件读取、校验、暂存、提交、数据库、流程、菜单等能力。Shell 负责生成配置和展示连接状态，不代理模型工具流量。 |
| 设计期浏览器 Agent Runtime | `locode-bridge`、`core`、web API                                   | 浏览器内 Runtime 把编辑器命令和部分后端能力封装为本地 `RuntimeTool`，可请求用户权限后执行；资源 / skill 还通过 MCP 风格的 facade 暴露。它采用 MCP 命名和语义，但不等价于对外 stdio MCP 传输。                                      |
| 应用业务助手               | `apps/applications` 的 AgentBubble、web-api Node Runtime、Java DDE | P0/P1 原范围本地验收完成；已从固定工具集迁到动态 API、菜单/待办导航与会话。P2 正在开发参数办理；2026-09-21 新目标是页面协作的第二入口，全发布页面目录仍待接线。浏览器缓存，Node 按需重验，Java 执行鉴权。                          |

这些链路共同使用的关键资产是：应用 / 模块 / 工件的结构化上下文、数据库元数据、DDE API 的参数与返回描述、工作流运行态，以及明确区分只读、暂存、校验、提交和真实写入的工具语义。外部 MCP 与设计期 Runtime 的连接状态可在状态端点汇聚，但其工具调用路径不同。

2026-10-12 产品范围澄清：外部 `locode-mcp` 与浏览器内 ShenBi Agent Runtime 服务于 Locode 开发助手，覆盖需求材料、平台上下文、工件设计/保存、计划进度和开发验收等能力。Agent Bubble 的问答、导航、业务查询/待办、办理和统计由应用内 AgentBubble / web-api / Java 运行时完成，不要求另设外部业务 MCP Server。Bubble 若消费 `/dde/meta/mcp-tools` 返回的 API 描述，该端点属于既有 DDE 元数据发现路径，不等于把 Bubble 业务工具暴露到外部 `locode-mcp`。

应用业务助手随应用开发和发布，不提供预制助手工具集选择或独立工具集维护接口，不把业务能力目录保存在 IDE 项目文件或服务端目录缓存中。浏览器缓存是当前授权资源的可重建视图，不改变 Node 编排和 Java 鉴权职责；应用政策与组件配置仍随现有应用/页面资源管理。长期规则见[业务助手总体设计](../../im/Description/application-business-assistant.md)，迁移顺序及尚未实现项见[执行计划](../../im/process/optAgent/execution-plan.md)。

应用业务 API 发现直接复用 `ApiMetaController` 的 `/dde/meta/mcp-tools` 列表与单接口描述。现有 P1 页面候选按菜单和本人待办筛选；2026-09-21 目标调整为登录用户可打开当前应用全部有效发布页面，菜单仅组织/推荐，任务参数单独核验（P2.0 待实现）；`/page/info/definition/{pageId}` 保持匿名访问以支持公开业务，页面内 API 另行鉴权；一次性页面 `/page/onetime` 沿用登录与生成者校验。接入助手不统一收紧这些不同用途的后台入口，必要的控制变更先提出冲突由用户修改。

本次盘点未把 Maven 中的 AI 相关依赖视作“已完成的后端 LLM 编排”：在所分析的生产 Java 代码中，已经确认的是 DDE 工具描述生成，未将依赖声明本身作为模型调用或多 Agent 调度的证据。

## 8. 对后续智能设计的架构含义（现状结论）

现有平台已经具备建设智能设计层的四项基础：

1. **结构化事实源**：资源元数据、页面 / API / 流程 JSON、模块需求描述、运行日志和流程实例均可提供 Agent 上下文。
2. **受控可执行能力**：DDE 节点、工作流服务和资源发布流程已有权限、事务、日志、缓存、校验和发布边界，可被包装为 Action / Tool，而不需要让模型直接拼接生产操作。2026-08 起，数据访问还受数据范围权限（§5.3.2）约束，Agent 经 DDE/元数据路径读写业务数据时自动继承行级过滤，不需要在提示词层重复表达数据权限。
3. **人机协作落点**：前端已有草稿、诊断、文件、差异、暂存 / 提交和可视化编辑器，适合呈现 AI 生成结果、校验结果及人工确认。
4. **多入口接入能力**：外部 Agent、浏览器内 Agent 与 DDE MCP 描述已并存，后续应围绕同一授权、上下文和工件版本语义收敛，而不是复制新的工具体系。

同时，当前架构也明确暴露出后续要解决的统一性问题：

- 表、页面、API、流程各有 JSON 格式、草稿 / 发布机制和版本规则，跨工件依赖没有一个统一、可查询的语义图；
- 权限检查分布在注解切面、服务断言、资源授权和 DDE 数据权限（操作权限 + 数据范围）中，Agent 的最小权限上下文需要显式汇总，不能只依赖提示词；
- MCP Server、浏览器 Runtime 和 DDE 工具描述是互补实现，工具目录、授权、审计和写入确认需要定义统一边界；
- 表结构发布、API 执行、流程推进都可能产生真实副作用，AI 方案必须把“生成 / 校验 / 暂存 / 人工确认 / 发布 / 回滚或审计”作为一等生命周期，而非一次工具调用。

## 9. 代码与文档索引

| 主题                 | 首要入口                                                                                                                                                                                                                                                                                 |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 启动与基础设施       | `locode-background-apis/src/main/java/net/locode/platform/config/IdePlatformApplication.java`、`SystemBeanConfig.java`、`src/main/resources/application.yaml`                                                                                                                            |
| 租户与权限           | `locode-platform-core/.../system/po/TenantInfo.java`、`framework/certification/CertificateFilterAspect.java`、`SecurityMetadata.java`                                                                                                                                                    |
| 应用、模块、资源绑定 | `application/po/ApplicationInfo.java`、`ModuleInfo.java`、`ApplicationResources.java`                                                                                                                                                                                                    |
| 表结构与元数据       | `resource/service/impl/TableStructManagerImpl.java`、`resource/po/TableStruct.java`、`MetaTable.java`                                                                                                                                                                                    |
| 页面                 | `page/po/PageDraft.java`、`PageDefine.java`、`page/service/impl/PageDefineManagerImpl.java`                                                                                                                                                                                              |
| DDE                  | `dde/po/OptApiDraft.java`、`OptApiInfo.java`、`dde/engine/impl/RunOptApiImpl.java`、`BizOptFlowImpl.java`                                                                                                                                                                                |
| 作业调度（JobRun）   | `dde/po/JobRun.java`、`dde/engine/bizopt/hub/`、`dde/controller/JobController.java`、`locode-timed-task-agent/.../JobRunPoller.java`、`JobExecutor.java`                                                                                                                                 |
| 数据范围权限         | `dde/po/OptDataScope.java`、`dde/service/impl/DataScopePowerManagerImpl.java`、`DataScopeExpressionValidator.java`、`document/dde/process/data-scope-power/08-data-scope-config-spec.md`                                                                                                 |
| 数据集成与治理底座   | `document/dde/process/DataMiddlePlatform/阶段3-4集成能力总结报告.md`、`document/dde/BestPractice/阶段1-集成模板`、`阶段3-4治理组合模板`、`阶段5-流程业务集成`                                                                                                                            |
| 工作流               | `workflow/po/FlowInfo.java`、`FlowInstance.java`、`workflow/service/impl/*`、权威背景 `document/workflow/Description/workflow-engine-overview.md`、审批模式 `workflow/service/impl/FlowApproveServiceImpl.java`、`workflow/service/utils/ApproveSupport.java`、`PageBindingSupport.java` |
| 前端编辑器           | `locode-www/packages/schema`、`engine`、`editor-core`、`editor-ui`、`editor-plugins`                                                                                                                                                                                                     |
| MCP / Agent          | `document/mcp/README.md`、`document/mcp/Description/01-architecture.md`、`locode-www/vendor/claude-lib/packages/locode-mcp`、`locode-bridge`                                                                                                                                             |

## 10. 后续细化顺序

第一版先建立共同词汇和边界。建议后续按以下顺序补充，而不是立即改动现有实现：

1. 形成跨工件清单：页面、API、流程、表、数据服务、模块之间的引用与发布依赖。
   → 已细化：[01-跨工件清单与发布依赖.md](./01-跨工件清单与发布依赖.md)
2. 细化统一的租户 / 应用 / 资源 / 数据权限模型，明确每一种 Agent 工具的授权输入和审计输出。
   → 已细化：[02-统一权限模型与Agent授权边界.md](./02-统一权限模型与Agent授权边界.md)
3. 归纳四类工件 JSON 的共同元模型，确定哪些字段可成为“业务对象、关系、动作、约束”的本体层候选。
   → 已细化：[03-工件JSON共同元模型.md](./03-工件JSON共同元模型.md)
4. 以 DDE、表发布、工作流推进为样本，定义 AI 的生成、验证、暂存、审批、发布与回滚契约。
   → 已细化：[04-AI生成-校验-暂存-发布契约.md](./04-AI生成-校验-暂存-发布契约.md)
5. 最后再统一外部 MCP、应用内 Agent Runtime 与 DDE 工具目录，建立可演进的 Agent 工具治理。
   → 已细化：[05-Agent工具治理统一方案.md](./05-Agent工具治理统一方案.md)
