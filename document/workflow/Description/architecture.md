# 工作流引擎架构

所属领域：workflow。状态：当前实现与契约。更新日期：2026-10-14。
代码核验：2026-10-14；文档清理基线 `b9177d40d`。

## 1. 定位与产品目标

- **自研轻量工作流引擎**，面向政府与企业办公业务流程。设计目标是"业务与流程逻辑分离"的**通用流引擎 + 审批语义封装层**：2026-08-27 起按路线 A 在通用引擎之上全量落地审批模式（`FlowApproveService`/`ApproveSupport`，C 节点 `optParam.approve` 声明式规则，支持 S 会签 / O 或签 / W 票决 / L 逐层 / F 自由加签链五模式，一票否决/通过主动收敛、审批宏一键生成 G+C 结构、approve/reject/转审提交语义、结构化意见变量，零 DDL、非审批节点行为不变；方案与实施记录见 `approval.md`）。政企审批主场景不再需要并行+汇聚+脚本手工组合。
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

- 可视化流程设计（前端 `editor-plugins/workflow` 插件，React Flow 画布）→ 保存为 `FlowInfo.flowJsonDesc`（草稿 version=0）→ 发布生成新版本（节点/流转复制、ID 重生成）。首节点、业务流转路径、路由条件等定义问题由统一报告提醒，不阻断保存和发布。
- 旧版本自动失效、回收站（禁用/恢复/删除）、流程复制、在办实例版本迁移（`FlowVersionMigrationService`：节点代码映射校验 + 实例版本升级）。
- 模块级附加定义：角色定义、变量定义（含默认值）、阶段定义、机构定义四组 CRUD，支持"本模块 + 应用公共模块"聚合（`FlowModuleManager`）。
- **业务交互节点的页面绑定配置**（2026-08 表单增强 Phase 1/2）：C 节点 optParam 结构化为 PageBinding JSON（打开方式 form/view、查看页、参数映射表——参数名下拉来自目标页 paramsSchema，映射来源支持 常量/任务上下文/流程实例字段）；一键"生成工作流办理页"脚手架（表单+校验提交动作链骨架自动回填）；定义问题通过统一报告提醒，不阻断保存和发布，真实页面加载与运行仍需验收。详见 §6 与 `workflow-engine-form-enhance.md`。
- 设计器元数据：节点/操作类型、角色类型与列表、单位表达式下拉（`FlowDefinitionMetadataService`）。

### 2.2 流程执行（7 种节点类型）

| nodeType | 名称     | 关键配置                                                                                            | 说明                            |
| -------- | -------- | --------------------------------------------------------------------------------------------------- | ------------------------------- |
| A        | 开始     | —                                                                                                   | 每流程一个，firstNodeId         |
| C        | 业务交互 | optType=A指定/B动态/C协同；optCode=页面；optParam=PageBinding JSON（页面绑定）与 approve 审批规则键 | 人工任务节点                    |
| D        | 自动     | optType=N哑元/S脚本/M消息/C调DDE API；optCode/optParam                                              | 自动执行后自动提交              |
| R        | 路由     | optType=D分支/E汇聚/H并行/G多实例/R游离                                                             | 流转控制                        |
| E        | 同步     | optType=T时间/M消息                                                                                 | 等待条件聚合                    |
| F        | 结束     | —                                                                                                   | —                               |
| S        | 子流程   | subFlowCode                                                                                         | 创建子流程实例，父节点置 W 等待 |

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

| 组             | 服务                                                                                                                                                                                                           |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 引擎核心       | FlowExecutionService（创建/提交入口+流转递归内核，1057 行）、FlowNodeDispatchService（调度 10 法）、FlowRoutingService（出口选择+流转预判）、FlowAssigneeResolver（人员解析）、FlowScriptRuntime（脚本解释器） |
| 审批           | FlowApproveService（审批模式判定矩阵/主动收敛/串行重开/摘要聚合，2026-08-27 新增）＋ utils 子包 ApproveSupport/PageBindingSupport                                                                              |
| 定义           | FlowDefine（392 行四合一：命令/查询/发布/回收）、FlowDefinitionMetadataService、FlowModuleManager、FlowVersionMigrationService                                                                                 |
| 生命周期       | FlowInstanceLifecycleService（状态流转+节点联动+删除级联+实例维护，330 行）                                                                                                                                    |
| 任务           | FlowTaskQueryService、FlowTaskTransferService、RoleRelegateService                                                                                                                                             |
| 查询/统计/视图 | FlowQueryService（列表+统计）、FlowRuntimeQueryService（引擎内按 ID 取实体）、FlowLogQueryService、FlowViewService、FlowDiagramProjectionService（流程图着色算法）                                             |
| 支撑           | FlowVariableService、FlowTeamService、FlowOrganizeService、FlowEventManager、FlowTimedTask、FlowTimerControlService、FlowNodeMaintenanceService、CallDdeApi（自动节点→DDE）                                    |

前端：`locode-www/packages/editor-plugins/workflow`（画布/属性面板/校验/管理面板/诊断），契约文件在 `packages/schema/contracts/gateway/`（nodes/_.ts + nodeCallParams/_.json，与后端 11 组件一一对应）。

### 3.2 核心实现机制（关键细节）

**执行内核**：`FlowExecutionService.createInstance/submitOpt` 是唯一公开入口——参数校验 + 可信租户派生（topUnit 从 WorkflowExecutionContext 强制写入，options 无法注入）+ 重复实例判断（flowCode+instState=N+topUnit+optId/optTag）后进入 `submitOptInside` 递归内核：关闭当前节点 → 路由出口选择 → 生成下一批节点实例（业务/路由/自动/子流程/游离各自展开）→ 自动节点执行后自递归提交。流转展开原为两个 200+ 行长管道方法，2026-08（R3-1）已按分段拆为 12 个职责方法（路由 4 个 expand\* + 业务节点 8 个步骤方法）。

**路由求值**：`FlowTransition.transCondition` 用 `VariableFormula.calcFormula` 求值，变量翻译器同脚本引擎；表达式引擎挂载 FlowAssigneeResolver 扩展函数（如 calcUsers）。注意：`viewNextNode` 预判用的是提交参数里的临时变量而非持久变量。

**人员解析优先级**（`FlowAssigneeResolver`）：参数直指定（nodeOptUsers）→ lockOptUser → nodeOptUsers → 按 roleType 四类计算（权限表达式引擎 ENGINE / 引擎公式 ENGINE_FORMULA / 通用角色 ITEM→FlowRoleDefine / 岗位角色）。`checkTaskGrantor` 判断委托代办关系。

**变量系统**：`f_flow_variable` 复合主键（FLOW_INST_ID + RUN_TOKEN + VAR_NAME），值全字符串，类型 S 单值/E 列表。RUN_TOKEN 表达节点分支作用域（"T"=全局，`calcSuperToken` 求父分支，游离节点有独立前缀）。查找链（`FlowVariableTranslate`）：内存 innerVariable → 外部注入 → 持久变量（token 须为当前 token 或其祖先前缀，最长 token 胜出）→ 办件角色 → 流程机构 → 节点用户/机构 → 内置变量（flowUser/flowUnit/nodeUnit/nodeUser）；跨流程沿 `preInstId` 父链 + flowGroupId 并入；模块级默认值从 `f_flow_variable_define` 按 moduleId 取。

**并发提交防护**（2026-08-20，R-B）：主路径与旁路（临时插入/游离节点）统一走 `updateNodeInstWithStateCheck`（`WHERE NODE_STATE IN ('N','W','T')`）+ `requireUpdated` 守卫（0 行抛 IncorrectNodeState）；W 态关闭先条件更新命中才触发子流程结束（防双 endInstance）；`endFlowInstance` 条件置 C（防双写结束节点）；运行中实例禁止删除（单条与批量）。

**提交链路 correlationId 贯穿**（2026-08-20，R-A）：入口从可信上下文写入 options（copy() 传递派生链路）→ 创建/提交操作日志落 ES correlationId 字段 → 定时任务复用批次 ID → 自动节点与超时回调以 correlationId 作为 DDE CallApiLog.runId（工作流与 DDE 执行明细互查）。

**归档与清理**（2026-08-20，R-D1/D2）：`FlowDataCleanupServiceImpl`——事件终态行 TTL（90 天常量）与终态实例标记归档（180 天常量，四守卫选批：终态+期满+在档+无未终态子流程），`PlatformTimedTasks` 夜间调度；查询口径四处排除归档（实例列表/节点列表与统计/已办/明细视图），includeArchived 开关查档。

**租户三道防线**：REST 侧 `FlowOptAuthUtil`（应用/流程归属断言）；DDE 侧 `WorkflowDdeTenantGuard`（fetchTopUnit 来自 optApiInfo 服务端配置，请求参数无法伪造；实体断言 assertFlow/assertNode；统一前置 prepareNodeOperation）；Service 层 `requireTopUnit`/`applyTrustTenant` 强制覆盖（QueryCondition 白名单净化参数）。DAO 层惯用 `[ :topUnit| and ... ]` 条件段——**无条件段命名参数 ParamsDrivenSQL 不绑定，SQL 残留 `:param` 导致查询恒空**（曾致 stats/节点列表恒空的生产 bug，已修复，规范见 document/dde/组件开发规范.md §4.2）。

**多方言统计**：`buildDateGroupExpression` 按 DBType 生成日期分组表达式（MySQL date_format / H2 formatdatetime / Oracle·PG·达梦 to_char / SqlServer format / DB2 / SQLite / ClickHouse），H2 与真实 MySQL 均有集成测试。

**flowJsonDesc 结构**：`{nodeList: NodeInfo[], transList: FlowTransition[], firstNodeId, 流程级 attrs}`。发布时 `toJavaObject(FlowInfo.class)` 反序列化 + 节点 UUID 重生成 + tag→id 映射 + moduleId/applicationId 继承 ，保留真实身份、归属和修订保护。定义规则统一提示，不作为发布门禁。前端 `flow-backend-format.ts` 同构转换（节点类型映射：start=A/commonly=C/auto=D/child=S/synchro=E/end=F，branch/parallel/instance/converge/youli 全部=R 由 optType 区分）。

**运行参数总线**（`FlowOptParamOptions`，创建/提交/脚本共用）：userCode/unitCode/topUnit/flowOptName/flowOptId/flowOptTag、lockOptUser/workUserCode、variables/globalVariables、flowRoleUsers/flowOrganizes、nodeUnits/nodeOptUsers（按节点码指定后续机构/人员）、clientLocale/debugMode/sessionUser/loginInfo。`loadFromMap` 仅识别 5 个 key（lockOptUser/workUserCode/nodeUnits/debugMode/nodeOptUsers），**其余 key 静默丢弃**。

---

## 4. 数据模型（16 张表）

| 表                                                                | 用途                                             | 关键点                                                                                                                                            |
| ----------------------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| f_flow_define (FlowInfo)                                          | 流程定义+版本                                    | version=0 草稿；flowJsonDesc 图 JSON；OPT\_\* 流程级时限/预警/超时                                                                                |
| f_flow_node_info (NodeInfo)                                       | 节点定义                                         | nodeType/optType/optCode/optParam；角色与机构表达式；多实例/汇聚/时限/超时/通知                                                                   |
| f_flow_transition (FlowTransition)                                | 流转线                                           | transCondition 条件表达式、canIgnore                                                                                                              |
| f_flow_variable_define / f_flow_variable                          | 变量定义(默认值,按模块) / 运行变量(token 作用域) | 值字符串化，S/E 类型                                                                                                                              |
| f_flow_role_define / f_flow_organize_define / f_flow_stage_define | 模块级角色/机构/阶段定义                         | 公共模块聚合                                                                                                                                      |
| f_flow_instance (FlowInstance)                                    | 流程实例                                         | flowOptId/Tag/Name 业务三字段；isSubInst/preInstId 子流程；deadline/warning/timerStatus；ARCHIVED 归档标记（R-D1，含 (INST_STATE,ARCHIVED) 索引） |
| f_flow_node_instance (NodeInstance)                               | 节点实例                                         | nodeState/taskAssigned(S静态/D动态)/runToken/userCode/grantor/nodeOptTag/Desc/NODE_PARAM                                                          |
| f_flow_work_team / f_flow_organize                                | 办件角色(人) / 流程机构                          | 差量合并维护                                                                                                                                      |
| f_flow_stage (FlowStage)                                          | 阶段实例                                         | 阶段计时                                                                                                                                          |
| f_flow_runtime_warning (FlowWarning)                              | 预警/运行告警记录                                | 除三级时限预警外，同表承载 'R'（超时重试计数）、'D'（死信）、'W'（催办）                                                                          |
| f_flow_event_info (FlowEventInfo)                                 | 事件队列                                         | OPT_STATE N/P/S/F/E（P=认领中）；主键 @ValueGenerator(UUID22)（M3 修复存量 NULL 主键插入必炸问题）                                                |
| role_relegate (RoleRelegate)                                      | 委托规则                                         | grantor/grantee/有效期/机构角色匹配                                                                                                               |

---

### 8.1 术语表

| 术语                              | 含义                                                                           |
| --------------------------------- | ------------------------------------------------------------------------------ |
| topUnit                           | 租户（顶级机构），全部数据的租户键                                             |
| runToken                          | 节点分支作用域标识（"T"全局；子分支为父 token 前缀；游离节点有 ISOLATED 前缀） |
| 办件角色（FlowWorkTeam）          | 某流程实例某角色码→具体办理人列表（运行时指定）                                |
| 流程机构（FlowOrganize）          | 流程实例的机构角色→机构列表                                                    |
| 游离节点                          | 不阻塞主流程的知会/抄送类节点                                                  |
| 静态/动态分配（taskAssigned S/D） | 节点任务指定到人（S）还是按角色动态解析（D）                                   |
| 委托（RoleRelegate）              | 用户间代办规则（配置态，查询 JOIN 生效）                                       |
| 工作日历                          | WorkCalendarManager，时限计算剔除非工作日                                      |
| DDE                               | 数据处理引擎（可视化 API 编排），工作流的业务宿主与回调目标                    |
