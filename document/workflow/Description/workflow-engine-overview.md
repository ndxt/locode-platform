# locode 工作流引擎现状总结（背景文档）

> 编写日期：2026-08-19；2026-09-16 第二次同步。供 AI 与开发者使用的**工作流引擎唯一权威背景材料**。
> 本文收编了历史目录（现存 `document/workflow/process/engine-refactor/`）全部文档中仍然有效的信息，
> 并与当前代码逐项核对。2026-09-16 同步了 2026-08-21 后落地的四块工作：审批模式（路线 A 全量实施）、
> 待办性能 P3 与阶段 5 业务侧三表、发布并发 DB 行锁（2026-09-02）、多实例 V 型实现。
> 平台总体背景见 `document/platform/Description/architecture.md`。

---

## 1. 定位与产品目标

- **自研轻量工作流引擎**，面向政府与企业办公业务流程。设计目标是"业务与流程逻辑分离"的**通用流引擎 + 审批语义封装层**：2026-08-27 起按路线 A 在通用引擎之上全量落地审批模式（`FlowApproveService`/`ApproveSupport`，C 节点 `optParam.approve` 声明式规则，支持 S 会签 / O 或签 / W 票决 / L 逐层 / F 自由加签链五模式，一票否决/通过主动收敛、审批宏一键生成 G+C 结构、approve/reject/转审提交语义、结构化意见变量，零 DDL、非审批节点行为不变；方案与实施记录见 `../process/workflow-approve-mode-plan.md`）。政企审批主场景不再需要并行+汇聚+脚本手工组合。
- 平台定位：locode 低代码平台的四类核心工件之一（表 / 页面 / API / 工作流，见 architecture.md §4）。工作流具备"设计态（flowVersion=0 草稿）→ 发布（正版本）→ 运行态（实例）"的工件生命周期骨架，与页面/DDE API 的草稿-发布机制同构。
- **与 DDE 引擎双向互调**是核心架构特征：DDE API 编排中可通过 11 个工作流组件驱动流程；流程自动节点可回调 DDE API（`NodeInfo.optCode` = DDE API ID）。业务系统通过 DDE 编排"先跑业务逻辑再提交流程"，而非流程内嵌业务。
- 引擎相对独立：**流程不感知业务表单与页面**，业务交互靠少量约定字段（详见 §6 专题）。

**架构原则**（收编自重构评审，仍然有效）：
- Controller 负责 Web 会话到可信执行上下文的转换（`FlowOptAuthUtil` 统一授权与操作日志）；DDE Operation 是业务运行时入口（业务角色权限由 DDE 权限机制在入口处理）；**Controller 的 Web 权限与 DDE 的业务角色权限是两套机制，Service 层是租户隔离与状态不变式的最终边界**。
- View/Query/Stats 是只读投影，不得先查全量再内存过滤租户。
- 不为"整齐"重命名 REST URL；实施顺序永远是"修安全缺陷 → 建契约与测试 → 拆 Service → 优化 DAO → 最后删冗余"。

---

## 2. 功能总览（现有能力）

### 2.1 流程定义与版本

- 可视化流程设计（前端 `editor-plugins/workflow` 插件，React Flow 画布）→ 保存为 `FlowInfo.flowJsonDesc`（草稿 version=0）→ 发布生成新版本（节点/流转复制、ID 重生成、图校验：首节点存在、业务流转路径唯一、路由条件配置等）。
- 旧版本自动失效、回收站（禁用/恢复/删除）、流程复制、在办实例版本迁移（`FlowVersionMigrationService`：节点代码映射校验 + 实例版本升级）。
- 模块级附加定义：角色定义、变量定义（含默认值）、阶段定义、机构定义四组 CRUD，支持"本模块 + 应用公共模块"聚合（`FlowModuleManager`）。
- **业务交互节点的页面绑定配置**（2026-08 表单增强 Phase 1/2）：C 节点 optParam 结构化为 PageBinding JSON（打开方式 form/view、查看页、参数映射表——参数名下拉来自目标页 paramsSchema，映射来源支持 常量/任务上下文/流程实例字段）；一键"生成工作流办理页"脚手架（表单+校验提交动作链骨架自动回填）；发布时格式校验（后端）与页面存在性诊断（前端）。详见 §6 与 `workflow-engine-form-enhance.md`。
- 设计器元数据：节点/操作类型、角色类型与列表、单位表达式下拉（`FlowDefinitionMetadataService`）。

### 2.2 流程执行（7 种节点类型）

| nodeType | 名称 | 关键配置 | 说明 |
| --- | --- | --- | --- |
| A | 开始 | — | 每流程一个，firstNodeId |
| C | 业务交互 | optType=A指定/B动态/C协同；optCode=页面；optParam=PageBinding JSON（页面绑定）与 approve 审批规则键（发布校验两者都查） | 人工任务节点 |
| D | 自动 | optType=N哑元/S脚本/M消息/C调DDE API；optCode/optParam | 自动执行后自动提交 |
| R | 路由 | optType=D分支/E汇聚/H并行/G多实例/R游离 | 流转控制 |
| E | 同步 | optType=T时间/M消息 | 等待条件聚合 |
| F | 结束 | — | — |
| S | 子流程 | subFlowCode | 创建子流程实例，父节点置 W 等待 |

- 路由能力：条件分支（`FlowTransition.transCondition` 表达式，支持 else 兜底）、并行（全命中流转线同时展开）、汇聚（A全到/R按比例/L按最后/X票数等 convergeType）、多实例（按机构 D/人员 U 展开同构节点）、游离节点（知会类，不阻塞主流程）。
- 调度操作（`FlowNodeDispatchService`）：回退 rollBackNode、撤回 reclaimNode、强制提交 forceCommit、重置到指定节点 resetFlowToThisNode、前置加签 createPrepNodeInst、游离节点创建、多实例节点复制、关闭其他分支。
- 子流程：数据模型完整（`isSubInst/preInstId/preNodeInstId/subFlowInstId`、父节点 W 状态、子流程结束回调父流程、变量沿父链查找），**但端到端能力未系统验证**（历史文档判断"模型有、逻辑未验证"仍然成立）。

### 2.3 任务管理

- 待办查询 8 类（`FlowTaskQueryService`）：静态/动态/委托/静态+委托/全部/已办(complete)/机构/节点操作人——个人维度入口强制 userCode、全部入口强制 topUnit。
- 任务迁移（`FlowTaskTransferService`）：按应用/按过滤条件/指定节点三种模式，单一 `transfer(TaskTransferCommand)` 内核，计数分离、整批事务。
- 角色委托（`RoleRelegateService`）：委托规则 CRUD/启停/按模块批量委托，靠待办查询 SQL JOIN 生效（配置态，不直接改节点属主）；委托代办人可代提交（grantorUser 机制）。
- 办件角色（FlowWorkTeam）与流程机构（FlowOrganize）运行时维护，差量合并算法共享。

### 2.4 状态与生命周期

- 状态常量：流程 N正常/P暂停/F强制终止/C完成/W等待子流程；节点另有 B回退/S等待前置/T等待消息。
- `WorkflowStateTransitionPolicy` 统一状态机：受控暂停/恢复/终止与强制状态修改共用联动矩阵（F→联动 N/P/S 节点、P→仅 N、N→仅 P），非法状态抛错；实例/节点不存在统一抛 DATA_NOT_FOUND。
- 实例删除级联清理（依赖先于主表，事务内）。

### 2.5 计时、超时与预警

- 节点/阶段/流程三级 deadline 与 warningTime（按工作日历 `WorkCalendarManager` 计算，支持循环时限）。
- 定时任务（`FlowTimedTaskImpl`，8 步串行批次 + correlationId 追踪）：事件队列消费 → 同步节点自动提交 → 三级预警 → 三级超时处理（O不处理/N通知/X挂起/E终止流程/C强制提交/A调DDE API `expireCallApi`）。
- **超时动作限次重试与死信**（2026-08-20，零 DDL）：超时处理失败保持计时状态原状由 `listExpire*` 下轮天然重扫，`f_flow_runtime_warning` 追加 'R' 记录计数（上限 5 次），超限置 E + 'D' 死信；死信清单 `GET /flow/manager/deadLetters`、人工重触发 `POST /flow/manager/node/{id}/resetTimer`。
- **催办**（2026-08-27 审批专项 A5-2）：`POST /flow/manager/node/{nodeInstId}/urge`（FlowManagerController → FlowNodeMaintenanceService.urgeNodeTask）发 NotificationCenter 提醒并记操作日志，`approve.urge.dailyLimit` 可按日限次；催办记录落 `f_flow_runtime_warning`（warningType='W'，sendUsers=被催人），与超时预警统一表承载。
- **事件乐观认领**（2026-08 新增）：`claimEvent` N→P 条件 UPDATE 抢占（REQUIRES_NEW），集群多实例安全；认领超 10 分钟复位重入队。
- **运行数据生命周期**（2026-08-20，可靠性专项）：终态实例标记式归档（ARCHIVED 列，保留期 180 天，夜间 Job；常规查询默认排除、includeArchived 开关查档，已归档实例禁止重启/重置）；事件终态行 TTL 清理（90 天）；从表 FLOW_INST_ID 索引补齐。
- 手动计时控制：暂停/恢复节点或流程计时（`FlowTimerControlService`），恢复时按工作日历顺延。

### 2.6 流程事件与脚本

- 事件表 `f_flow_event_info`：脚本/消息节点投递事件，同步节点(M)按事件名匹配唤醒；P 为处理中（认领标记）。
- 脚本 DSL（`FlowScriptRuntime`，17 函数）：变量类 setValue/saveValue/saveGlobalValue/saveSuperValue/saveParentValue；人员机构类 setNextOptUser/assign·deleteFlowWorkTeam/assign·deleteFlowOrganize；节点控制类 closeNodes/closeAllIsolatedNodes/closeAllOtherNodes/runIf；消息类 event/parentEvent/sendMessage。语法错误（未知函数/缺括号）抛错；参数空/对象不存在静默跳过并记 warn 日志。

### 2.7 DDE 组件层（11 个，编排视角）

createFlow（建实例+变量+角色+机构）、submitFlow（提交+代提交；2026-08 审批专项新增 approvalResult/approvalOpinion/nextApprover/rejectAction 四个审批参数，rejectAction 支持 end/toStart/toPrev/route 拒绝策略）、flowDispatch（回退/撤回/重置/前置加签）、flowStatus（停止/暂停/激活/删除/节点状态）、flowRuntime（变量/角色/机构写入删除）、flowScript（远程执行脚本）、taskList（8 类待办查询）、taskManager（任务迁移+委托全能力 9 种 optType）、viewFlow（节点列表/流程图投影；2026-08 性能专项新增 viewType=lastUpdateNode 增量拉取模式，节点列出参含 approveSummary 审批摘要）、flowQuery（实例/节点分页查询）、flowStats（分组统计）。
注册于 `AWorkflowOperationRegister`；租户防护统一走 `WorkflowDdeTenantGuard`（requireTopUnit/assertFlow/assertNode/prepareNodeOperation）。11 个组件的 skill 契约文档已建（`locode-www/skills/locode-api/references/nodes/gateway-workflow/*.md`）。

### 2.8 REST API（6 个 Controller，URL 前缀）

`/flow/define`（定义发布版本）、`/flow/module`（模块附加定义）、`/flow/engine`（创建/提交/调度/变量/角色机构）、`/flow/manager`（实例运维/状态/计时/日志/删除/版本迁移/催办）、`/flow/task`（待办/迁移/委托）、`/flow/view`（节点视图/图投影/状态统计）。全部经 `FlowOptAuthUtil` 做 Web 授权 + 操作日志。

---

## 3. 代码结构与实现方式

### 3.1 分层与规模

```
workflow/
├── po/          16 个 PO（定义/节点/流转/实例/节点实例/变量×2/角色/机构/团队/阶段×2/预警/事件/委托）
├── dao/         参数化 SQL DAO（ParamsDrivenSQL 条件段 + DatabaseOptUtils）
├── commons/     WorkflowExecutionContext / WorkflowQueryCondition / WorkflowStatsCondition /
│                WorkflowStateTransitionPolicy（状态机）/ FlowTaskQueryCondition
├── dto/         CreateFlowOptions / SubmitOptOptions（含 approvalResult/approvalOpinion/
│                nextApprover/rejectAction 审批提交参数）/ ApproveRule /
│                FlowOptParamOptions（运行参数总线）/ TaskTransfer(Command/Result) 等
├── service/     27 个领域服务接口 + impl（impl 28 个文件约 7700 行；另有 utils 子包：
│                ApproveSupport/PageBindingSupport/FlowOptUtils/FlowRoleAssignmentSupport/
│                FlowVariableTranslate/UserUnitCalcEngine 6 文件约 1400 行）
└── controller/  6 个 Controller + FlowOptAuthUtil

dde/engine/bizopt/workflow/   11 组件 + WorkflowDdeTenantGuard + 注册器（约 2100 行）
```

27 服务按职责分组（2026-08 审批专项后格局）：

| 组 | 服务 |
| --- | --- |
| 引擎核心 | FlowExecutionService（创建/提交入口+流转递归内核，1057 行）、FlowNodeDispatchService（调度 10 法）、FlowRoutingService（出口选择+流转预判）、FlowAssigneeResolver（人员解析）、FlowScriptRuntime（脚本解释器） |
| 审批 | FlowApproveService（审批模式判定矩阵/主动收敛/串行重开/摘要聚合，2026-08-27 新增）＋ utils 子包 ApproveSupport/PageBindingSupport |
| 定义 | FlowDefine（392 行四合一：命令/查询/发布/回收）、FlowDefinitionMetadataService、FlowModuleManager、FlowVersionMigrationService |
| 生命周期 | FlowInstanceLifecycleService（状态流转+节点联动+删除级联+实例维护，330 行） |
| 任务 | FlowTaskQueryService、FlowTaskTransferService、RoleRelegateService |
| 查询/统计/视图 | FlowQueryService（列表+统计）、FlowRuntimeQueryService（引擎内按 ID 取实体）、FlowLogQueryService、FlowViewService、FlowDiagramProjectionService（流程图着色算法） |
| 支撑 | FlowVariableService、FlowTeamService、FlowOrganizeService、FlowEventManager、FlowTimedTask、FlowTimerControlService、FlowNodeMaintenanceService、CallDdeApi（自动节点→DDE） |

前端：`locode-www/packages/editor-plugins/workflow`（画布/属性面板/校验/管理面板/诊断），契约文件在 `packages/schema/contracts/gateway/`（nodes/*.ts + nodeCallParams/*.json，与后端 11 组件一一对应）。

### 3.2 核心实现机制（关键细节）

**执行内核**：`FlowExecutionService.createInstance/submitOpt` 是唯一公开入口——参数校验 + 可信租户派生（topUnit 从 WorkflowExecutionContext 强制写入，options 无法注入）+ 重复实例判断（flowCode+instState=N+topUnit+optId/optTag）后进入 `submitOptInside` 递归内核：关闭当前节点 → 路由出口选择 → 生成下一批节点实例（业务/路由/自动/子流程/游离各自展开）→ 自动节点执行后自递归提交。流转展开原为两个 200+ 行长管道方法，2026-08（R3-1）已按分段拆为 12 个职责方法（路由 4 个 expand* + 业务节点 8 个步骤方法）。

**路由求值**：`FlowTransition.transCondition` 用 `VariableFormula.calcFormula` 求值，变量翻译器同脚本引擎；表达式引擎挂载 FlowAssigneeResolver 扩展函数（如 calcUsers）。注意：`viewNextNode` 预判用的是提交参数里的临时变量而非持久变量。

**人员解析优先级**（`FlowAssigneeResolver`）：参数直指定（nodeOptUsers）→ lockOptUser → nodeOptUsers → 按 roleType 四类计算（权限表达式引擎 ENGINE / 引擎公式 ENGINE_FORMULA / 通用角色 ITEM→FlowRoleDefine / 岗位角色）。`checkTaskGrantor` 判断委托代办关系。

**变量系统**：`f_flow_variable` 复合主键（FLOW_INST_ID + RUN_TOKEN + VAR_NAME），值全字符串，类型 S 单值/E 列表。RUN_TOKEN 表达节点分支作用域（"T"=全局，`calcSuperToken` 求父分支，游离节点有独立前缀）。查找链（`FlowVariableTranslate`）：内存 innerVariable → 外部注入 → 持久变量（token 须为当前 token 或其祖先前缀，最长 token 胜出）→ 办件角色 → 流程机构 → 节点用户/机构 → 内置变量（flowUser/flowUnit/nodeUnit/nodeUser）；跨流程沿 `preInstId` 父链 + flowGroupId 并入；模块级默认值从 `f_flow_variable_define` 按 moduleId 取。

**并发提交防护**（2026-08-20，R-B）：主路径与旁路（临时插入/游离节点）统一走 `updateNodeInstWithStateCheck`（`WHERE NODE_STATE IN ('N','W','T')`）+ `requireUpdated` 守卫（0 行抛 IncorrectNodeState）；W 态关闭先条件更新命中才触发子流程结束（防双 endInstance）；`endFlowInstance` 条件置 C（防双写结束节点）；运行中实例禁止删除（单条与批量）。

**提交链路 correlationId 贯穿**（2026-08-20，R-A）：入口从可信上下文写入 options（copy() 传递派生链路）→ 创建/提交操作日志落 ES correlationId 字段 → 定时任务复用批次 ID → 自动节点与超时回调以 correlationId 作为 DDE CallApiLog.runId（工作流与 DDE 执行明细互查）。

**归档与清理**（2026-08-20，R-D1/D2）：`FlowDataCleanupServiceImpl`——事件终态行 TTL（90 天常量）与终态实例标记归档（180 天常量，四守卫选批：终态+期满+在档+无未终态子流程），`PlatformTimedTasks` 夜间调度；查询口径四处排除归档（实例列表/节点列表与统计/已办/明细视图），includeArchived 开关查档。

**租户三道防线**：REST 侧 `FlowOptAuthUtil`（应用/流程归属断言）；DDE 侧 `WorkflowDdeTenantGuard`（fetchTopUnit 来自 optApiInfo 服务端配置，请求参数无法伪造；实体断言 assertFlow/assertNode；统一前置 prepareNodeOperation）；Service 层 `requireTopUnit`/`applyTrustTenant` 强制覆盖（QueryCondition 白名单净化参数）。DAO 层惯用 `[ :topUnit| and ... ]` 条件段——**无条件段命名参数 ParamsDrivenSQL 不绑定，SQL 残留 `:param` 导致查询恒空**（曾致 stats/节点列表恒空的生产 bug，已修复，规范见 document/dde/组件开发规范.md §4.2）。

**多方言统计**：`buildDateGroupExpression` 按 DBType 生成日期分组表达式（MySQL date_format / H2 formatdatetime / Oracle·PG·达梦 to_char / SqlServer format / DB2 / SQLite / ClickHouse），H2 与真实 MySQL 均有集成测试。

**flowJsonDesc 结构**：`{nodeList: NodeInfo[], transList: FlowTransition[], firstNodeId, 流程级 attrs}`。发布时 `toJavaObject(FlowInfo.class)` 反序列化 + 节点 UUID 重生成 + tag→id 映射 + moduleId/applicationId 继承 + 校验。前端 `flow-backend-format.ts` 同构转换（节点类型映射：start=A/commonly=C/auto=D/child=S/synchro=E/end=F，branch/parallel/instance/converge/youli 全部=R 由 optType 区分）。

**运行参数总线**（`FlowOptParamOptions`，创建/提交/脚本共用）：userCode/unitCode/topUnit/flowOptName/flowOptId/flowOptTag、lockOptUser/workUserCode、variables/globalVariables、flowRoleUsers/flowOrganizes、nodeUnits/nodeOptUsers（按节点码指定后续机构/人员）、clientLocale/debugMode/sessionUser/loginInfo。`loadFromMap` 仅识别 5 个 key（lockOptUser/workUserCode/nodeUnits/debugMode/nodeOptUsers），**其余 key 静默丢弃**。

---

## 4. 数据模型（16 张表）

| 表 | 用途 | 关键点 |
| --- | --- | --- |
| f_flow_define (FlowInfo) | 流程定义+版本 | version=0 草稿；flowJsonDesc 图 JSON；OPT_* 流程级时限/预警/超时 |
| f_flow_node_info (NodeInfo) | 节点定义 | nodeType/optType/optCode/optParam；角色与机构表达式；多实例/汇聚/时限/超时/通知 |
| f_flow_transition (FlowTransition) | 流转线 | transCondition 条件表达式、canIgnore |
| f_flow_variable_define / f_flow_variable | 变量定义(默认值,按模块) / 运行变量(token 作用域) | 值字符串化，S/E 类型 |
| f_flow_role_define / f_flow_organize_define / f_flow_stage_define | 模块级角色/机构/阶段定义 | 公共模块聚合 |
| f_flow_instance (FlowInstance) | 流程实例 | flowOptId/Tag/Name 业务三字段；isSubInst/preInstId 子流程；deadline/warning/timerStatus；ARCHIVED 归档标记（R-D1，含 (INST_STATE,ARCHIVED) 索引） |
| f_flow_node_instance (NodeInstance) | 节点实例 | nodeState/taskAssigned(S静态/D动态)/runToken/userCode/grantor/nodeOptTag/Desc/NODE_PARAM |
| f_flow_work_team / f_flow_organize | 办件角色(人) / 流程机构 | 差量合并维护 |
| f_flow_stage (FlowStage) | 阶段实例 | 阶段计时 |
| f_flow_runtime_warning (FlowWarning) | 预警/运行告警记录 | 除三级时限预警外，同表承载 'R'（超时重试计数）、'D'（死信）、'W'（催办） |
| f_flow_event_info (FlowEventInfo) | 事件队列 | OPT_STATE N/P/S/F/E（P=认领中）；主键 @ValueGenerator(UUID22)（M3 修复存量 NULL 主键插入必炸问题） |
| role_relegate (RoleRelegate) | 委托规则 | grantor/grantee/有效期/机构角色匹配 |

---

## 5. 与主流工作流引擎对比

对比基准：Flowable / Camunda / Activiti（BPMN 2.0 系，Java 事实标准）与 Camunda 8（Zeebe，云原生）。

### 5.1 对比表

| 维度 | locode 引擎 | Flowable/Camunda 7 | Camunda 8 (Zeebe) |
| --- | --- | --- | --- |
| 流程语言 | 自有 JSON（nodeList+transList），编辑器自有 | BPMN 2.0 标准，工具生态丰富 | BPMN 2.0 子集 |
| 定位 | 平台内嵌，与租户/应用/模块/DDE 原生一体 | 独立引擎嵌入或独立部署 | 独立集群服务 |
| 组织模型 | 平台原生（机构/角色/岗位/权限表达式/角色公式），解析内建 | 需自行对接（IdentityService 通常对接 LDAP/自建） | 同左 |
| 人工任务 | 静态/动态分配、委托、迁移、加签、游离知会；内建审批模式 S 会签/O 或签/W 票决/L 逐层/F 自由链（主动收敛+结构化意见，2026-08 落地） | Task + Candidate 组 + 委派（会签/或签需多实例+边界事件组合） | Task（能力较 7 精简） |
| 变量 | 自有变量表（token 作用域+父流程链+默认值），值字符串化 | 流程/任务/局部变量，类型化（JSON 序列化） | 类型化文档变量 |
| 业务挂接 | PageBinding 契约化页面绑定 + DDE 双向互调 + flowOptId 三字段（2026-08 增强，见 §6）；无监听器/回调机制 | ServiceTask/DMN/监听器/执行监听/表达式 EL | Job worker（外部任务模型） |
| 表单 | 经页面引擎承载（2026-08 起）：节点绑定办理/查看页 + 参数映射（桥接器自动注入任务上下文），表单本体在页面引擎 | Camunda 内置表单引擎 / Flowable 可插拔 | 内置/外置 |
| 超时/SLA | 节点/阶段/流程三级时限+预警+五种超时动作+工作日历 | 边界定时器/任务超时需自建 | 计时器事件，无完整 SLA 体系 |
| 集群 | 单机锁+事件乐观认领（2026-08 起）；发布锁单机 | 完整（作业执行器/乐观锁/历史清理） | 天然分布式 |
| 历史/审计 | 操作日志（OperationLog）+预警+事件记录 | 历史表完整（可查询级/审计级） | 全事件流导出（Elasticsearch） |
| 迁移 | 版本升级+节点码映射校验 | 流程实例迁移 API（成熟） | 有限 |
| 测试生态 | core 单测最近一次提交记录 757 项+审批集成 29-33 项+真线程并发集成用例（H2/MySQL 真库；数字为 2026-08-31 时点） | 社区+商业工具链 | 同左 |

### 5.2 优点

1. **轻量可控**：无 BPMN 解析/历史表/作业执行器包袱，核心约 6200 行 + 2100 行组件层，全链路可读可改可 debug；数据库仅 16 张业务化表。
2. **组织与权限原生**：多租户（topUnit 贯穿）、机构/岗位/角色表达式、角色公式、委托、数据范围——这些在 BPMN 引擎里恰恰是要大量定制的部分。
3. **与低代码平台一体**：DDE 双向互调（流程组件 11 个 / 自动节点回调 DDE）、租户-应用-模块工件体系共享、前端编辑器与页面/API 编辑器同一宿主。
4. **本土化概念齐全**：游离节点（知会）、多实例（按机构/人员展开）、阶段（Stage）计时、工作日历、三级超时五种动作、前置加签——贴合政企办公语义。
5. **租户与状态安全经专项治理**：三道防线 + 统一状态机 + 参数白名单（2026-07/08 重构成果）。

### 5.3 缺点（2026-08-21 复评）

1. **非标准**：无 BPMN compliance，无法复用标准建模工具、迁移工具、分析工具（含流程模拟/优化）；对外交换流程定义困难。
2. ~~业务交互弱~~ → **已大幅缓解**：表单经页面引擎契约化承载（Phase 1/2 落地，见 §6）；剩余缺口为流程变量求值（var 源）、onComplete 完成联动、无监听器/回调机制（业务"提交时做自己的事"仍靠 DDE 编排）。
3. ~~可靠性基建未完成~~ → **五项硬缺口已闭合**（2026-08-20/21 可靠性专项 + 2026-09-02 发布 DB 行锁）：并发提交防护（条件更新+守卫）、超时重试/死信（零 DDL）、数据归档与事件 TTL、correlationId 贯穿、发布并发（`FlowInfoDao.lockFlowDraft` 行锁，synchronized 已移除）。剩余：ES 日志 TTL 未实施（属 R-D3 关闭范围）。
4. ~~执行内核集中~~ → **已缓解**：R3-1 巨型方法拆分完成（12 个职责方法）；剩余为脚本 DSL 无注册表、错误语义宽松（静默跳过+warn，可观察性已补）。
5. **集群能力有限**：事件认领已解决定时任务抢占，超时重试经计数限次，发布并发已有 DB 行锁；调度仍是"每实例全量扫、认领防重"模式，规模上限低于专业引擎。
6. **前端运行时缺口**（部分缓解）：待办→业务页面跳转已接通；统一待办中心页面仍缺位。三条替代路线：业务用 taskList 组件自建、page+Model 嵌套、阶段 5 业务侧三表（`biz_flow_task`/`biz_flow_info`/`biz_flow_opt_log` + DDE 对账同步模板，2026-08-28，见 `../../dde/BestPractice/阶段5-流程业务集成/`）——S1 场景即统一待办中心的业务侧实现。
7. **测试深度**（部分缓解）：审批专项已新增真线程并发集成测试（`ApproveConcurrencyIntegrationTest`，两线程同组一同一拒）；超时重试仅节点级有流程/阶段级无用例——集成深度待补。

### 5.4 当前最薄弱、最须改进的环节（2026-09-16 第三次复评）

> 第一轮复评（2026-08-20）列出的可靠性四项硬缺口（①数据生命周期 ②并发提交 ③超时重试 ④correlationId）
> 已全部闭合（含完工校验后的缺口修复 L1-L8），详见 `../process/workflow-reliability-plan.md` §5.2。
> 第二轮复评（2026-08-21）的第 1 项（发布集群并发）已于 2026-09-02 以 **DB 行锁**闭合
> （`FlowInfoDao.lockFlowDraft`：`select FLOW_CODE from f_flow_define where FLOW_CODE=? and flow_version=0 for update`，
> FlowDefineImpl 注释明言并发发布串行化由该行锁保证，synchronized 已移除）；第 2 项（审批场景易用性）
> 已于 2026-08-27 按路线 A 全量落地。复评后当前最薄弱的环节转移如下：

| # | 薄弱环节 | 对比主流引擎 | 风险场景 | 改进方向（最小闭环） |
| --- | --- | --- | --- | --- |
| ~~1~~ | ~~发布集群并发~~ | — | — | **已解决**（2026-09-02 DB 行锁，见上） |
| ~~2~~ | ~~审批场景易用性~~ | — | — | **已解决**（2026-08-27 审批模式路线 A，见 §1 与审批专项方案） |
| 3 | **集群规模化**（按需） | Camunda 8：流式分区架构 | 事件认领防重后中等并发可行（日万级）；更大规模每实例全扫开销增长 | 触达瓶颈时做分片调度；当前非紧迫 |
| 4 | **ES 日志 TTL + 物理清理**（R-D3 关闭范围） | Flowable：history level+清理作业 | ES operation_logs 无限增长（归档只管 DB） | ES ILM 或 OperationLogWriter.deleteByTime 定时化；实例物理清理默认关、运行半年后评估 |

**建议的下一步**：③④ 按需；可靠性专项的"生产上线硬性前提"（归档+并发锁+发布锁）已全部达成。

---

## 6. 业务交互专题

> 表单/页面衔接的完整设计方案与执行记录见
> [`workflow-engine-form-enhance.md`](./workflow-engine-form-enhance.md)；
> 审批模式见 `../process/workflow-approve-mode-plan.md`。本节保留业务交互的全景事实与剩余方向。

### 6.1 现有交互机制全景（代码事实）

| 通道 | 机制 | 现状与问题 |
| --- | --- | --- |
| 业务反查三字段 | `FlowInstance.flowOptId/flowOptTag/flowOptName`（业务主键/待办过滤标签/待办显示名） | 创建/提交时可写、可事后修正（/flow/manager/instance）；参与防重、待办过滤、统计维度。**flowOptId 若以 `{` 开头会被当 JSON 整体并入自动节点 DDE 参数**（CallDdeApiImpl:52-58）——业务主键字段兼任 JSON 参数载体，语义过载 |
| 节点业务挂载 | `NodeInfo.optCode` + `optParam`（varchar 2000） | optCode 多义（C 节点=页面 ID、D(C)=DDE API ID、D(M)/E(M)=事件名）；optParam 在 D(S)=脚本、D(C)=API 参数、多实例 V=变量名。**C 节点 optParam 已结构化为 PageBinding JSON**（`{viewPageId?, mode?, params:[{name,from,expr}], approve?}`，方案 §3.1）：发布格式校验（checkFlowDef，同时校验 approve 审批规则格式与审批节点 nodeCode 必填）+ 出参映射数组（PageBindingSupport，含 from）+ 编辑器参数映射表（参数名下拉来自目标页 paramsSchema，from 三源 常量/任务上下文/流程实例字段）+ "生成工作流办理页"脚手架 + 游离引用诊断。approve 键为审批模式声明（mode S/O/W/L/F、param、reject 拒绝策略、maxChainLength、dedup、allowBlankSubmit、opinionRequired、urge.dailyLimit 等），见审批专项方案 |
| 运行期挂载槽 | `NodeInstance.NODE_PARAM`（varchar 128） | 引擎创建节点实例时**不复制** optParam；只能从 REST updateNodeParam 写入，引擎**从不读回**——给业务方的裸槽位 |
| 变量表 | `f_flow_variable`（token 作用域+父链+模块默认值） | 最成体系的通道（见 §3.2），但值一律字符串化、类型仅 S/E、无 schema 校验 |
| 提交载荷 | variables/globalVariables/workTeam/flowOrganize/nodeOptTag/nodeOptDesc/optParams | optParams 仅 5 个引擎 key 生效，**其余 key 静默丢弃**；无任意业务回调/监听器——业务想"提交时做自己的事"只能 DDE 编排或事后轮询 |
| 页面回传 | `optParamsJson`（nodeList 统一出参 {pageId, viewPageId, mode, params:[{name,from,expr}], ...}）；待办行 optApiId（已修复映射） | 前端桥接器 `task-page-link.ts`：活动节点"办理页面"按钮经 `workspace.openRuntimeResource`（已扩展 query 透传）打开运行时页面；**跳转参数按 from 求值**（Phase 2：const 透传 / task 取节点记录 / flow 取实例记录——缺省自动按 flowInstId 补查；var 留待 Phase 3），URL query 自动进页面 params。待办→页面→表单提交链路端到端打通 |

**配置面与执行面脱节的样本**（改进时需一并收口）：多实例 V 型（变量多实例）**已于 2026-08 审批专项实现**（`FlowExecutionServiceImpl`：multiInstParam 指向值为人员列表的流程变量，有序逐人展开，与 L 逐层同机制；`multi_inst_not_support` 仅剩未知类型兜底）；同步节点 T 型"通过变量获取同步时间"仍是 TODO 未实现。

### 6.2 历史设想（三份概念文档，仅作参考素材）

`document/workflow/process/engine-refactor/` 中有三份概念文档：**AIWorkFlow**（AI 驱动的业务流设想）、**RuleFlowEngine**（规则驱动的材料审核流设想）、**ApproveFlowEngine**（轻量审批流引擎设想）。

**定位声明：三者都只是想法，不是独立引擎的实际实现**（2026-08-27 落地的审批模式是通用引擎之上的语义封装层，属于 §6.3 路线 A，不是这里的独立第二套引擎）；三者方案互不兼容（各自独立的设计，并非同一方案的迭代）；RuleFlowEngine 与 AIWorkFlow 目前没有实施计划。收编于此仅作为未来设计业务交互时的参考素材，不构成路线图或承诺。三份设想在"业务交互"话题上各自提出的思路（各有取舍、不可混搭）：

1. **ApproveFlowEngine 的思路**：流程级 subject 声明（业务对象表/主键/标题/详情页/列表页）；任务携带 formPage/viewPage 双页面；onComplete 完成联动（回写业务表字段、按模板生成文书、通知）；审批语义（有序阶段+条件跳过、会签/或签/票决 passRule、三种加签、6 种指派规则含 `initiator.deptManager` 公式、审批意见、驳回到任意前置阶段）。
2. **RuleFlowEngine 的思路**："材料"作为交互单元（每份材料带录入页面+录入角色+条件录入）；待办直接携带操作页/展示页；运行时纯规则驱动（每次操作后全量评估规则生成待办，无预定义流转线）；AI 退出运行时、只做设计期辅助。
3. **AIWorkFlow 的六要素业务抽象**（需求分析框架）：资料谁录入/送谁审/送谁阅/通过标准/输出物生成条件/完成标记。

### 6.3 增强方向建议（分三层，供决策）

> 表单/页面衔接的完整设计方案见 [`workflow-engine-form-enhance.md`](./workflow-engine-form-enhance.md)
> （2026-08-19：基于页面引擎全量调研的三层桥接契约 + 三阶段实施，含调研中发现的待办页面绑定丢失
> 等 bug 清单）——短期/中期方向以该方案为准。

**短期（结构化现有字段，不改表结构）——✅ 已由表单增强 Phase 1/2 完成（2026-08-19/20）**：
1. ~~optParam 结构化~~ ✅ PageBinding JSON（含发布格式校验与结构化编辑器）；optCode 保持多义但 C 节点语义已契约化（页面绑定权威来源）。
2. ~~接通待办→页面跳转~~ ✅ 前端桥接器 + workspace.openRuntimeResource(query) + "办理页面"按钮；getNodeOptUrl 死代码删除。
3. `optParams` 未知 key warn 日志——**未做**（低优先级遗留）。
4. 配置面/执行面脱节项——**未做**：多实例 V 型（前端可配后端抛错）、同步节点时间变量化 TODO。

**中期（一等业务挂接，需 DDL）**：
5. 流程级 subject 声明（业务对象表/主键/标题/详情页/列表页），实例冗余标题；待办查询 JOIN 输出业务标题与页面信息。
6. 节点级 formPage/viewPage 双页面（或统一为 actionBinding 结构：{pageId, apiId, params}），随待办与 nodeList 下发。
7. 流程完成联动：onComplete 事件（DDE API 引用 + 参数模板）替代/封装现在"结束节点+自动节点调 API"的手工组合；通知模板挂 NotificationCenter。

**长期（审批场景封装，两条候选路线）**：
8. ~~路线 A：在通用引擎上叠审批模式~~ → **已实施（2026-08-27 全量落地）**：`FlowApproveService` + C 节点 `optParam.approve` 声明式规则 + 审批宏 + approve/reject/转审提交语义，零 DDL，复用现有引擎全部基建（方案与六批次实施记录见 `../process/workflow-approve-mode-plan.md`）。
9. 路线 B：独立轻量审批引擎，与通用引擎并存（历史设想 ApproveFlowEngine 属于此类）。**已否决**——审批语义经路线 A 在通用引擎上兑现，引入第二套引擎的维护成本且与现有待办/委托/租户体系割裂。
10. ~~会签/或签/票决（passRule）只能组合模拟~~ → 已由审批模式 S/O/W 内建解决。

---

## 7. 遗留问题与改进建议

### 7.1 技术债（按优先级）

| # | 问题 | 现状 | 建议 |
| --- | --- | --- | --- |
| ~~1~~ | ~~submitToNextOptNode/submitToNextRouterNode 巨型管道方法~~ | **已于 2026-08-19 完成（R3-1）**：Router 拆为 4 个 expand* 方法（+resolveCollectReady 汇聚判定），OptNode 拆为 8 个步骤方法（createTracedNodeInstance/enterOrCreateStage/assignOptNodeUser/resolveTokenGenerationConflict/activateSyncNode/startSubFlow/sendNodeArriveNotice/executeAutoNode），主方法各约 40/60 行流水线；测试先行补 13 个分段用例，行为零变化 | 已关闭 |
| ~~2~~ | ~~流程发布集群并发~~ | **已解决**（2026-09-02）：`FlowInfoDao.lockFlowDraft` DB 行锁（`select ... for update`）替换单机 synchronized，并发发布串行化不再依赖单实例；§5.4 复评第 1 项关闭 | FLOW_DEFINE 补 (FLOW_CODE, 版本) 唯一约束作为二道防线仍可选（R5-2 原案，低优先） |
| 4 | 性能基线缺失 | 性能专项 P0/P1 高频索引已建（2026-08，用户侧执行）；UserTask 共享投影模型未抽（R5-3）；重负载场景已给出业务侧三表路线（§5.3 #6） | UserTaskListDao 投影收敛（R5-3）；按需补 explain 基线 |
| 5 | 子流程端到端未验证 | 模型完整、逻辑未系统测试 | 补"创建→执行→回调父流程→变量回传"集成测试后再对外承诺能力 |
| ~~6~~ | ~~定时任务无 outbox/重试/死信~~ | **已闭合**（2026-08-20 可靠性专项）：超时动作限次重试（`listExpire*` 下轮重扫 + 'R' 计数上限 5）+ 'D' 死信 + `deadLetters`/`resetTimer` 人工处置端点，见 §2.5 | 已关闭 |
| 7 | NodeInfo.optType "一字段四义" + 命名漂移（OPT_CODE vs optApiId） | 历史包袱 | 随 §6.3 中期改造一并收口（新增结构化字段而非改旧列） |

> 运行时可靠性与数据生命周期类技术债（归档、并发锁、超时重试、correlationId）**已于 2026-08-20/21 专项闭合**（workflow-reliability-plan.md §5.2 含完工校验）；发布集群并发（原第 2 项）2026-09-02 以 DB 行锁关闭、审批封装（原产品缺口 #3）2026-08-27 以路线 A 关闭。当前最高优先：子流程端到端验证（第 5 项）与 ES 日志 TTL（§5.4 第 4 项）。

### 7.2 产品缺口（按价值排序）

1. **待办中心**（P0）：平台内置统一待办视图（待办/已办/我发起的/委托管理）。后端能力齐备（REST+DDE），缺页面与聚合接口（myTasks）。
2. ~~业务交互增强~~（P0）：**Phase 1/2 已落地**（页面绑定契约化+跳转接通+参数映射，见 §6）；剩余 var 变量求值（Phase 3）、subject 声明式挂接（中期 5-7 项，待决策）。
3. ~~审批场景封装~~（P0）：**已于 2026-08-27 按路线 A 全量落地**（§1/§6.3：S/O/W/L/F 五模式、审批宏、拒绝策略、催办），§5.4 复评第 2 项关闭。
4. **流转通知**（P1）：节点到达通知（noticeType=DEFAULT）与审批环节通知（noticeType=R：审批结果 A5-1 + 被收敛人"无需审批"旁路 E-2，随审批模式实现）、催办 urge（`/flow/manager/node/{id}/urge`，`approve.urge.dailyLimit` 限次）均已落地；剩余缺口为 flowNotify 组件化（提交流转/超时/完成事件供业务订阅）与通知模板管理。
5. **任务能力补齐**（P1）：通用调度层的转办 transferNode、后置加签 appendNode 仍缺（当前仅前置加签 createPrepNodeInst）。注：审批场景内的加签已由 F 自由链承接（2026-08-27），但那是审批链重开机制，不等于任意节点的通用后置加签。
6. **监控统计页面**（P1）：flowStats/flowQuery 组件已备，缺监控看板（注：按平台定位，业务看板属业务应用自建，平台侧仅提供编辑器内状态面板与组件能力）。
7. **流程日志/预警查询组件化**（P2）：日志查询 service 已有，未暴露为 DDE 组件。

### 7.3 已关闭的历史问题（供 AI 了解治理脉络，勿重复建议）

- **可靠性专项五批**（2026-08-20/21，R-A~R-D2 + 完工校验缺口修复）：correlationId 贯穿、并发提交收口、超时重试/死信（零 DDL）、事件 TTL+索引、实例标记归档——见 workflow-reliability-plan.md §5.2。
- **审批模式专项**（2026-08-27，路线 A 全量落地）：FlowApproveService/ApproveSupport、C 节点 optParam.approve、S/O/W/L/F 五模式、审批宏、提交审批语义与拒绝策略、催办、多实例 V 型、审批通知（A5-1/E-2）——见 workflow-approve-mode-plan.md（交叉验证记录见 workflow-approve-mode-crosscheck-report.md）。
- **待办性能专项**（2026-08-26 方案、08-27 P3 执行、08-28 扩展阶段 5 业务侧三表）：viewFlow(lastUpdateNode) 增量同步 + biz_flow_task/biz_flow_info/biz_flow_opt_log 最佳实践——见 workflow-performance-plan.md 与 `../../dde/BestPractice/阶段5-流程业务集成/`。
- **发布并发 DB 行锁**（2026-09-02）：`FlowInfoDao.lockFlowDraft` 行锁替换单机 synchronized。

旧 Facade（FlowEngine/FlowInstManager/FlowTaskManager）已删除；状态机/租户入口/命名/迁移 Command/发布锁/事件认领/stats 恒空 bug 均已在 2026-07/08 关闭；详细执行记录见 `workflow-cross-validation-and-improvement-plan.md` §0（该文档随本目录收编后同样以本文为准）。

---

## 8. 附录

### 8.1 术语表

| 术语 | 含义 |
| --- | --- |
| topUnit | 租户（顶级机构），全部数据的租户键 |
| runToken | 节点分支作用域标识（"T"全局；子分支为父 token 前缀；游离节点有 ISOLATED 前缀） |
| 办件角色（FlowWorkTeam） | 某流程实例某角色码→具体办理人列表（运行时指定） |
| 流程机构（FlowOrganize） | 流程实例的机构角色→机构列表 |
| 游离节点 | 不阻塞主流程的知会/抄送类节点 |
| 静态/动态分配（taskAssigned S/D） | 节点任务指定到人（S）还是按角色动态解析（D） |
| 委托（RoleRelegate） | 用户间代办规则（配置态，查询 JOIN 生效） |
| 工作日历 | WorkCalendarManager，时限计算剔除非工作日 |
| DDE | 数据处理引擎（可视化 API 编排），工作流的业务宿主与回调目标 |

### 8.2 测试与运行

- core 单测最近一次全量记录 757 项（2026-08-31 时点；`mvn -o -pl locode-platform-core test -DskipTests=false`，父 pom 默认 skipTests=true）；background-apis 工作流集成 29–33 项（H2 内存库 + 真实 MySQL 专库 IT，`-Dtest=FlowStatsMySqlDialectIT`、`ApproveConcurrencyIntegrationTest` 真线程并发等）。
- 前端：`packages/schema` 契约测试 3417 项（含 gateway 工作流节点契约）；编辑器工作流插件 `editor-plugins/workflow` 89–97 项（数字为 2026-08-31 时点）。契约源三处：`nodes/*.ts`（组件定义）、`fixtures/nodeCallParams/*.json`（调用参数）、后端组件 javadoc。
- 契约同步纪律：改 DDE 组件参数必须同步三处 + `document/dde/improve/dde-operator-manifest.json`。

### 8.3 历史文档处置说明

本文已收编历史目录（原 `document/ai-prompt/workflow/`，2026-09-14 迁移至 `document/workflow/process/engine-refactor/`）全部有效信息：三份概念文档（AIWorkFlow/RuleFlowEngine/ApproveFlowEngine）的业务规则与交互设计（§6.2）、优化方案的产品缺口判断（§7.2）、评审文档的架构原则（§1）、领域术语（§8.1）。该目录现为历史归档定位（含 phase2-5、facade-removal、code-review、cross-validation 等重构过程文档），不再更新；后续一切工作流背景查询以本文为准。
