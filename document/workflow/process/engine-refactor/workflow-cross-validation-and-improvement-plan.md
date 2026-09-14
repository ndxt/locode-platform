# 工作流引擎交叉验证与进一步完善计划

> 编写日期：2026-08-19
>
> 验证方法：通读 `document/ai-prompt/workflow/` 全部计划/进展/审计文档，对照
> `locode-platform-core/src/main/java/net/locode/platform/workflow/`（service 26 类 6191 行 + controller 7 + dao/po/commons/dto）
> 与 `locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/workflow/`（13 文件 2015 行）
> 的当前代码逐项核实。重点复核 [`workflow-engine-refactoring-review-summary.md`](./workflow-engine-refactoring-review-summary.md)
> §5 遗留问题在 7-28 下午至 7-29 的 follow-up 提交（ef517e94a…73fbf040f）之后的真实状态。
>
> 状态：**分析与计划文档，未改任何 Java 代码**。执行前待确认（见 §5 决策点）。

## 0. 执行记录（2026-08-19）

按用户确认的范围执行完毕：**R1 全部、R2 全部、R3-2~R3-8、R4-2/R4-3、R5-1/R5-4、R6 全部**（R3-1 巨型方法拆分与 R5-2/R5-3 未做）。验证：core 648/648、background-apis 26/26（含 H2 集成 2 项 + 真实 MySQL IT 1 项）、前端 schema 契约 3374/3374 全绿。

执行中的关键产出与发现：

1. **R5-4 调研发现生产级 bug**：`FlowInstanceDao.FLOW_STATS_FILTER_SQL` 与 `NodeInstanceDao.NODE_INSTANCE_FILTER_SQL` 的 `where a.TOP_UNIT = :topUnit` 写在无条件段——`ParamsDrivenSQL` 只收集条件段参数，导致**流程统计、节点统计、节点实例列表查询在真实库上恒为空**（单测 mock DAO 掩盖了问题）。已改为 `[ :topUnit| and ...]` 条件段写法，并在 H2 与真实 MySQL（专用测试库）双端验证修复生效。经验已写入 `document/dde/组件开发规范.md` §4.2。
2. **R5-1 事件抢占**：`FlowEventDao.claimEvent`（N→P 乐观认领，REQUIRES_NEW 即时提交）+ `recoverStaleClaims`（P 超 10 分钟复位 N），`runEventTask` 批次开头恢复超时认领、逐事件先认领再处理，集群多实例并发不再依赖"配置单实例"约定。claim SQL 在 H2 与 MySQL 均验证（二次认领返回 0、复位后可再认领）。
3. **R1-1 数据范围收紧**：taskList 的 static/grantor/staticGrantor 补 userCode 必填，unit 要求 unitCode/userCode 至少其一，complete（R4-2 新增）同样强制 userCode；前端契约与 fixture 同步标注。
4. **R2-1 状态语义统一**：updateFlowState 静默 return、stopInstance 返回 0、updateInstanceState 抛异常的三态，统一为"实例/节点不存在抛 DATA_NOT_FOUND + 成功返回 1"；updateFlowState void→int、updateNodeState void→long，接口 javadoc 同步。
5. **R2-5 分层修复**：`queryNodeInstancesByType` 返回纯 JSONArray（pageDesc 回传 totalRows），ResponseData 包装上移 `FlowViewController.wrapNodeStats`，外部响应结构不变。
6. **R3 结构收敛**：ForMap 四段同构 → `listOwnAndCommonDefinitions` 模板；Team/Organize 孪生 → `FlowRoleAssignmentSupport.applyDeltaMerge`；三处超时回调 → `expireEndFlow`/`expireCallApi`；组件层 5 处"取节点→取实例→断言→用户"样板 → `WorkflowDdeTenantGuard.prepareNodeOperation`；Resolver 直连 RoleRelegateDao/RoleFormulaDao → 改走 RoleRelegateService.checkGrantee 与 RoleFormulaManager；create 链双重定义加载去重（顺带修复子流程 subFlowCode 无效时 createInstanceInside 的 NPE 隐患）；FlowScriptOperation 直连 DAO 收口到 `FlowScriptRuntime.runFlowScriptWithTranslate`。
7. **R4-2/R4-3 组件能力**：taskList 新增 `complete` 已办查询；taskManager 新增 `updateRelegate`/`changeRelegateValid`/`batchRelegateByModule`/`listRelegates` 四个 optType（含 relegateStatus 接通、前端契约/facilities 同步）。
8. **R1-2 契约修复**：relegateStatus 后端接通（T/F 校验，缺省 T）；R1-9 moveTask 由全量加载改分页迭代收集 + 500/批迁移。
9. **R2-2**：删 `TaskTransfer.operatorUser` 冗余字段（后端 + 前端 5 处同步清理）；补迁移失败传播与停止批处理的回滚契约测试。
10. **R2-4**：FlowScriptRuntime 接口/实现 javadoc 函数清单补全（17 函数）；全部静默跳过点（setValue/saveValue/saveGlobalValue/saveSuperValue/saveParentValue/event/parentEvent/sendMessage）加 warn 日志（logSkippedFunction），行为不变。
11. **R6 文档**：background-apis/CLAUDE.md 旧类名修正；前端 3 处描述失真修复（flowStatus 描述、createFlow 输出端口、flowScript DSL 标注）；组件开发规范新增 §4.1 数据范围收紧、§4.2 命名 SQL 参数惯例、§4.3 评审检查表。

未做（维持原计划状态）：R5-2（发布集群唯一约束）、R5-3（索引/性能基线）、R4-1（flowRuntime 读能力）等产品/风险决策项。R3-1 已于 2026-08-19 补做完成（见 §3 R3-1 行）。

---

## 1. 交叉验证结论总览

### 1.1 review summary §5 八项遗留问题现状

| # | 遗留问题 | 现状 | 关键证据 |
| --- | --- | --- | --- |
| 1 | 状态机治理 | 🟡 联动规则已统一 | `WorkflowStateTransitionPolicy.nodeCascadeSources` 统一矩阵，三入口（updateFlowState/updateInstanceState/stopInstance）全部走同一规则（`FlowInstanceLifecycleServiceImpl.java:89/154/200`），有 10 个测试用例。**但"实例不存在"的处理三态并存**：updateFlowState 静默 return、updateInstanceState 抛异常返回 int、stopInstance 返回 0（:186/:76/:139） |
| 2 | 任务迁移契约 | 🟡 内核已统一 | 三公开入口全部归约 `transfer(TaskTransferCommand)`（`FlowTaskTransferServiceImpl.java:89-94`，dacc85568），计数分离 load/moved，7+8 个测试。**剩余**：Map/TaskTransfer 双公开入口仍在（DDE 用 Map 版、Controller 用 DTO 版）；回滚行为仅靠单一 @Transactional 无测试；`TaskTransfer.operatorUser` 字段无人消费 |
| 3 | 委托查询安全 | ✅ 已解决 | `FlowTaskQueryServiceImpl` 全部 7 个 Map 入口强制 `requireTopUnit()`（ef517e94a），空白抛异常 + fromMap 白名单净化 |
| 4 | 定义发布并发 | 🟡 单机已修，集群未解 | `publishFlowDef` 已改为 `NOT_SUPPORTED` 挂起类事务 + 锁内 `TransactionTemplate` 手动事务，**锁包住提交**（`FlowDefineImpl.java:220-230`，369397c30）。仍是单机 `synchronized`，无分布式锁/唯一约束声明/冲突重试；无并发测试 |
| 5 | 脚本运行时 | ❌ 未动 | 无函数注册表——`runWorkflowFunction` 仍是 17 函数巨型 switch（`FlowScriptRuntimeImpl.java:149-458`，:126 还留着注释掉的注册表草稿）；参数空/对象不存在依旧静默 `return null`（:166/:240/:376/:417）。唯一改进：close* 三函数已收敛委托执行层（73fbf040f）。接口 javadoc 函数清单缺 7 个函数 |
| 6 | 定时任务可靠性 | 🟡 止损有，可靠性无 | 单项 try/catch 隔离、失败置 E 止损、correlationId 追踪已有；`runEventTask` 已改走 `FlowEventManager`（:316/:356，P0-7 完成）。**无抢占锁**（`FlowEventDao.listEventForOpt` 是普通 SELECT）、无幂等/outbox/重试；集群防护仅靠配置单实例启用（`FlowTimedTaskScheduler` @ConditionalOnProperty）。注：此项按记忆约定此前有意跳过 |
| 7 | FlowDefineImpl 细分 | 🟡 Metadata 已拆 | `FlowDefinitionMetadataService`（93 行只读）已承接 6 个设计器字典方法（01261ff78）。剩余 392 行/15 方法仍四合一：定义命令 + 定义查询 + 发布引擎 + 回收/启停 |
| 8 | 命名债务 | ✅ 已解决 | `Timelimt`/`Runing`/`dissociateRuning` 全仓（java/xml/sql/ts/vue）零命中（d23a76132）；FlowScriptRuntime 拼写统一。仅 `locode-background-apis/CLAUDE.md` 文档仍引用已删除的 FlowEngine/FlowTaskManager |

两项补充核对：

| 补充项 | 现状 |
| --- | --- |
| `statNodeInstance` 混合职责 | 仅改名 `queryNodeInstancesByType`，查询（C/N/A）+ 视图（V）+ 统计（S）+ **Service 层直接构建 ResponseData** 仍混在一个方法（`FlowViewServiceImpl.java:83-130`） |
| `FlowEventManagerImpl` 薄包装 | 仍 4 方法单行 DAO 直通（47 行），增值仅类级事务 + `updateEvent` REQUIRES_NEW + 空参短路 |

### 1.2 structure-analysis §6/§7 建议执行情况

19 项建议/缺陷：**13 ✅ / 3 🟡 / 3 ❌**。

| 组 | 结论 | 明细 |
| --- | --- | --- |
| P0（7 项） | 5✅ 2❌ | ✅ 关闭节点收敛、i18n 下沉（FlowOptUtils.getI18nMessage）、View 只读事务、死依赖删除、事件走 Manager；❌ **P0-2** FlowModuleManagerImpl 四个 `*ForMap` 仍逐字同构（:51/:94/:137/:180）、**P0-3** Team/Organize 孪生差量合并未抽共享模板 |
| P1（5 项） | 2✅ 2🟡 1❌ | ✅ 预警查询归位 RuntimeQuery、close* 委托；🟡 **P1-2** Resolver 仍直连 `RoleRelegateDao`（:44/:196）与 `RoleFormulaDao`（:41）——RoleRelegateService 没有 checkGrantee 可走；🟡 **P1-5** topUnit 校验集中在 FlowExecutionServiceImpl 三处，但 create 链双重校验 + facade guard 21 处；❌ **P1-4** 三处超时回调仍各自内联组装 RunOptApi 参数（FlowTimedTaskImpl:219/:255/:297）。注：原建议"复用 CallDdeApi"路径不成立——它是自动节点 SPI，正确做法是抽公共参数组装 |
| P2（3 项） | 3✅ | Cleanup 并入 Lifecycle（private cleanupFlowInstance）、Stats 并入 FlowQueryService（FlowStatsOperation 已改调）、State+Maintenance 合并。遗留：Lifecycle 内节点级联有**三种写法**（逐节点循环 :90 / 内联循环 :154 / DAO 批量 :200），规则统一但执行代码近重复 |
| P3（5 项） | 5✅ | 三组改名完成；statNodeInstance 改名；FlowEngine 已删，能力归位 Execution(1057 行)/NodeDispatch(671)/RuntimeQuery/Routing/Lifecycle，无类吃下全部能力 |
| §7 缺陷（2 项） | 1✅ 1🟡 | 事务不一致已修；**删除审计**：REST 路径由 Controller `assertAndLogFlowInstance` 兜住，**DDE 路径 `FlowStatusOperation.handleDeleteFlow`（:195-218）无任何审计日志**，且 service 方法本身与同包其他 update 的服务内审计模式不一致 |

### 1.3 整体判断

- **结构重构目标可以宣告完成**：旧 Facade 全删、能力按领域归位、命名统一、租户强制入口齐备、外部契约零变化。两份审计文档列出的结构类建议已完成 80%+。
- **剩余工作性质变了**：不再是"拆类"，而是四类——①组件层（bizopt）的正确性/一致性缺陷（本轮新发现最多）；②治理半成品收尾（返回语义、双重入口、静默 null）；③巨型方法级结构债（submitToNext* 两方法 274/222 行）；④功能补全（组件能力缺口）。
- **可靠性专项**（定时任务抢占/幂等、发布集群约束）按此前约定有意跳过，本计划单列为 R5 待决策。

---

## 2. 本轮新发现问题清单（两份审计文档未列或未展开）

### 2.1 数据范围与安全（组件层）

| # | 严重度 | 问题 | 证据 |
| --- | --- | --- | --- |
| N1 | 高 | **taskList 四种 taskType 不校验 userCode，可返回全租户待办**：`static/grantor/staticGrantor/unit` 分支不做 userCode 校验（仅 :108/:118 的 dynamic/all 校验），底层 SQL userCode 是可选条件——配置了 `taskType=static` 且未绑 userCode 的 DDE API 会泄露整个租户所有人的待办。service 层（`FlowTaskQueryServiceImpl`）同样不强制 | `TaskListOperation.java:102-128`、`UserTaskListDao.java:156` |
| N2 | 高 | **moveTask 全量加载流程实例拼巨型 IN**：以 `PageDesc.createNotPaging()` 拉全部实例再拼 `flowInstIds_in`，大租户/宽过滤时内存与 SQL 长度双风险 | `TaskManagerOperation.java:171-186` |
| N3 | 中 | 身份参数（createFlow/submitFlow 的 userCode、grantorUser、dispatch 指定办理人、委托 grantor/grantee）均可来自请求模板，组件不校验"当前用户=办理人"，可代任何人创建/提交/办理。Guard javadoc 已声明此为 DDE 权限模型边界，但**无任何可选收紧开关**，编排者易踩坑 | `CreateFlowOperation.java:99`、`SubmitFlowOperation.java:119-127` 等 |
| N4 | 中 | **DDE 删除流程实例无审计**（见 1.2 §7-2） | `FlowStatusOperation.java:195-218` |

### 2.2 契约缺陷（前后端）

| # | 严重度 | 问题 | 证据 |
| --- | --- | --- | --- |
| N5 | 中 | **relegateStatus 前端可配、后端不读**：taskManager 前端暴露 `relegateStatus` 参数，后端硬编码 `setRelegateStatus("T")`，配置静默失效 | `task-manager.ts:123-129` vs `TaskManagerOperation.java:214` |
| N6 | 中 | **resetNode 的 userCode 被编辑器隐藏**：dependsOn 只挂 addPreNode，resetNode 时无法指定办理人，但后端支持 | `flow-dispatch.ts:56-62` vs `FlowDispatchOperation.java:115-118` |
| N7 | 低 | 前端描述失真 3 处：flowStatus 描述写"获取流程状态"实为纯变更组件；createFlow 输出端口声明 `flowId: string` 而后端 putDataSet 整个 FlowInstance PO；flowScript 的 script 标注 `language: 'javascript'` 实为工作流专用 DSL | `flow-status.ts:75`、`create-flow.ts:45`、`flow-script.ts:10` |
| N8 | 低 | taskList `nodeOperators` 分页失真：service 不分页，组件却包 PageQueryResult，totalRows 恒 0 | `TaskListOperation.java:164-175` |

### 2.3 组件层一致性

| # | 严重度 | 问题 | 证据 |
| --- | --- | --- | --- |
| N9 | 中 | **错误契约分叉**：分页参数非法时 taskList 抛 ObjectException（硬编码中文）而 flowQuery 返回 ResponseData——抛异常走引擎节点异常/重试逻辑，行为分叉 | `TaskListOperation.java:204-205` vs `FlowQueryOperation.java:101-103` |
| N10 | 中 | **i18n 双轨**：guard 用 I18nSupport（workflow.611/403 系列），组件用 MessageSource（error.701 等），另有 3 处硬编码中文（委托租户提示、分页提示、"重置节点时指定"——后者会写入办理日志） | `TaskManagerOperation.java:276`、`TaskListOperation.java:205`、`FlowDispatchOperation.java:117` |
| N11 | 中 | **null 结果语义不一**：createFlow/submitFlow 结果 null 仍 success(1)，flowDispatch null 返回 success(0) | `CreateFlowOperation.java:124-127`、`SubmitFlowOperation.java:135-138` vs `FlowDispatchOperation.java:149` |
| N12 | 中 | **组件层无事务边界**：flowRuntime 三段循环写、deleteRelegate 循环删、moveTask 先查后写均为逐条独立事务，失败即部分提交（引擎默认 COMMIT_PARTIAL） | `FlowRuntimeOperation.java:121-170`、`TaskManagerOperation.java:296-299` |
| N13 | 低 | "取 node→取 flow→判空→assertNode→currentUser"样板在 6 处重复（约 60 行同构） | Submit/Dispatch/Script/Status×3/TaskList |
| N14 | 低 | **FlowScriptOperation 唯一直连 DAO 的组件**（FlowInstanceDao/FlowVariableDao，为构造 FlowVariableTranslate） | `FlowScriptOperation.java:39-43,160-162` |
| N15 | 低 | 死代码/脆弱点：FlowStatusOperation 内层 switch default 不可达（:106-110）；TaskManagerOperation 恒真判断 :156、二次判空 :263；FlowQuery/FlowStats 冗余三元 :70/:64；TaskManagerOperation :217-218 连环 getOptApiInfo() 仅靠顺序保证不 NPE | 各组件 |
| N16 | 低 | deleteRelegate 删 0 条也返回 success(1)；taskList/taskManager 仍用弱类型 Map 传参（flowQuery/flowStats 已用 WorkflowQueryCondition 收敛） | `TaskManagerOperation.java:301` |

### 2.4 service 层结构债

| # | 严重度 | 问题 | 证据 |
| --- | --- | --- | --- |
| N17 | 中 | **FlowExecutionServiceImpl 两个巨型管道方法**：`submitToNextOptNode` 约 274 行（:687-960）、`submitToNextRouterNode` 约 222 行（:465-686）——FlowEngine 归位后该类 1057 行成为包内最大（17%），风险形态是"长方法"而非"长类清单" | `FlowExecutionServiceImpl.java` |
| N18 | 低 | Lifecycle 节点级联三种写法（见 1.2 P2-3 遗留） | `FlowInstanceLifecycleServiceImpl.java:90/:154/:200` |
| N19 | 低 | `queryNodeInstancesByType` 仍在 Service 层构建 ResponseData（分层泄漏，Controller 职责） | `FlowViewServiceImpl.java:83-130` |
| N20 | 低 | `TaskTransfer.operatorUser` 冗余字段无人消费 | `dto/TaskTransfer.java` |

### 2.5 文档债

- `FlowScriptRuntime` 接口 javadoc 函数清单缺 7 个（saveGlobalValue/saveSuperValue/saveParentValue/event/parentEvent/sendMessage/runIf）。
- `locode-background-apis/CLAUDE.md` 仍引用已删除的 FlowEngine/FlowTaskManager。
- `deprecatedFunctions.md`（2026-02-10 静态扫描）已过时，死代码大多已清。

---

## 3. 进一步完善与改进计划

> 原则沿用既有约定：结构项不加功能不改运行时行为；功能项单列（R4）；契约变更同步前端；Controller/REST 删除仍推迟；每阶段完成由用户确认后提交。
>
> 注：todolist 早期提到的契约文件路径 `editor-plugins/gateway/optNodeList.json` 已不存在，现行契约源为 `locode-www/packages/schema/contracts/gateway/nodes/*.ts` + `fixtures/nodeCallParams/*.json` + `document/dde/improve/dde-operator-manifest.json`（drift 当前全空）。

### R1 — 缺陷修正包（正确性/契约，最高优先，全部小改动）

| # | 动作 | 类型 | 影响 |
| --- | --- | --- | --- |
| R1-1 | **taskList 数据范围收紧**：`static/grantor/staticGrantor/unit` 分支补 userCode 必填校验（与 dynamic/all 一致），同步 taskList 前端 fixture/节点描述标注 userCode 必填性 | 行为变更（误配场景从"泄露"变"报错"） | 后端 + 前端契约文档 |
| R1-2 | relegateStatus 后端接通：`TaskManagerOperation` 读取请求参数（缺省 T 保持兼容），消除前端可配不生效 | 缺陷修复 | 后端 |
| R1-3 | flowDispatch 前端 `userCode` dependsOn 扩到 resetNode；顺手修 fixture 文案残缺括号 | 契约修复 | 前端 |
| R1-4 | 组件层错误契约统一：分页/参数校验统一一种形态（建议统一为 ResponseData 返回，避免触发引擎重试），3 处硬编码中文 i18n 化 | 行为收敛 | 后端 |
| R1-5 | null 结果语义统一：create/submit/dispatch 对"未创建/未提交"统一 success(0) + 明确 message | 行为收敛（低风险） | 后端 |
| R1-6 | DDE 删除流程实例补审计：handleDeleteFlow 复用 OperationLog 模式（与 REST 路径对齐） | 审计补齐 | 后端 |
| R1-7 | nodeOperators 分页修正：去掉假分页包装或 service 补真分页（二选一，倾向去掉包装如实返回列表） | 缺陷修复 | 后端 |
| R1-8 | 死代码/脆弱点清理：不可达 default、恒真判断、二次判空、冗余三元、getOptApiInfo 判空顺序 | 纯清理 | 后端 |
| R1-9 | moveTask 巨型 IN 治理：改为直接下推过滤条件查询（复用 FlowQueryService/DAO 条件查询），或至少分批 | 性能 | 后端 |

验证：core 单测 + background-apis 集成 + 前端 schema 契约测试；R1-1 需补两租户/两用户隔离用例。

### R2 — 治理收尾包（review summary 半成品闭环，均不改外部契约）

| # | 动作 | 说明 |
| --- | --- | --- |
| R2-1 | **状态入口返回/异常语义统一**：updateFlowState 静默 return、updateInstanceState 抛异常、stopInstance 返回 0 → 统一为"实例不存在抛同一种异常 + 受控入口统一返回值类型"。已有 WorkflowStateTransitionPolicyTest/生命周期测试兜底 | 遗留 1 收尾 |
| R2-2 | 任务迁移补回滚测试（模拟中间节点更新失败验证整批回滚）；删 `TaskTransfer.operatorUser` 冗余字段；Map 公开入口是否收敛见 §5 决策 6 | 遗留 2 收尾 |
| R2-3 | Lifecycle 级联三写法合一：抽 private `cascadeNodeStates(flowInst, targetState, operator)`，循环版与 DAO 批量版统一走一个实现 | N18 |
| R2-4 | 脚本运行时可观察性：javadoc 函数清单补全（必做）；参数空/对象不存在场景至少记 warn 日志带函数名与 flowInstId；注册表重构与严格错误语义列为决策项（§5 决策 2） | 遗留 5 部分收尾 |
| R2-5 | `queryNodeInstancesByType` 出 ResponseData：响应包装上移 Controller（内部返回数据结构），消除 Service 层 HTTP 语义 | N19 |
| R2-6 | 文档债清理：background-apis/CLAUDE.md 旧类名、前端 3 处描述失真（N7） | 文档 |

### R3 — 结构优化包（纯重构，测试兜底先行）

| # | 动作 | 风险 |
| --- | --- | --- |
| R3-1 ✅ | **submitToNextOptNode/submitToNextRouterNode 巨型方法拆分**（2026-08-19 完成）：测试先行补 13 个分段用例（spy 短路递归，18/18 全绿）后，Router 拆为 expandBranchOrParallel/expandCollect(+resolveCollectReady)/expandMultiInstance/expandIsolated 四方法（主方法 40 行分派），OptNode 拆为 createTracedNodeInstance/enterOrCreateStage/assignOptNodeUser/resolveTokenGenerationConflict/activateSyncNode/startSubFlow/sendNodeArriveNotice/executeAutoNode 八步骤（主方法 60 行流水线）；行为零变化，core 661/661 + 集成 26/26 验证 | 已完成 |
| R3-2 | P0-2：FlowModuleManagerImpl 四段 `*ForMap` 抽 `<T> listOwnAndCommon(moduleId, query)` 模板（约省 50 行） | 低 |
| R3-3 | P0-3：FlowTeam/FlowOrganize 差量合并抽共享模板/基类（不合并两个类） | 低 |
| R3-4 | P1-4：FlowTimedTaskImpl 三处超时回调抽公共参数组装方法（替代不成立的"复用 CallDdeApi"） | 低 |
| R3-5 | 组件层样板下沉：guard 增加 `fetchAndAssertNode(flowInstId, nodeInstId, ctx)` 类辅助，6 处样板收敛 | 低 |
| R3-6 | P1-2：RoleRelegateService 增加 `checkGrantee`（或暴露只读查询），Resolver 不再直连 RoleRelegateDao/RoleFormulaDao | 低 |
| R3-7 | P1-5：create 链双重租户校验去重（入口校验后 createInstanceInside 不重复取定义再校） | 中 |
| R3-8 | FlowScriptOperation 直连 DAO 收口：FlowVariableTranslate 构造下沉 FlowOptUtils/service 层工厂 | 低 |

### R4 — 组件能力补全包（功能项，需用户排优先级）

按编排场景价值排序（对照 §5 决策 3）：

| # | 能力 | 方案 | 备注 |
| --- | --- | --- | --- |
| R4-1 | **流程变量/角色/机构读回** | flowRuntime 增加查询 optType（或只读新组件）：listVariables/viewVariable/viewWorkTeam/viewOrganize | 最明显缺口——编排中写完变量无法读回做分支判断 |
| R4-2 | 已办查询 | taskList 增加 `complete` taskType（service `listUserCompleteTasks` 已存在） | 小改动 |
| R4-3 | 委托管理完善 | taskManager 增加 update/changeValid/batchByModule/管理列表 optType；配合 R1-2 | 中 |
| R4-4 | 流程日志查询 | 新组件 flowLog（nodeLogs/flowLogs/userLogs，service 已存在） | 中 |
| R4-5 | 预警/计时/版本迁移/预判路由/强制操作 | 低频运维能力，按需逐个评估（forceCommit、reStartFlow、updateFlowState、viewNextNode、upgradeFlowVersion、FlowTimerControl 全组） | 低优先 |
| R4-6 | 产品方向项（1 月 optimization-plan 遗留） | flowNotify 通知组件、催办 urge、flowApprove 审批流封装、待办中心页面 | 产品决策，不在本计划展开 |

每项都需按既有三处契约源同步（nodes/*.ts + nodeCallParams/*.json + manifest）。

### R5 — 可靠性/性能专项（此前有意跳过，启动与否单列决策）

| # | 项 | 说明 |
| --- | --- | --- |
| R5-1 | 定时任务抢占与幂等 | FlowEventDao 查询改 claim 语义（先置"处理中"或 SELECT FOR UPDATE SKIP LOCKED）；或引入 ShedLock 单实例锁替代"配置单实例"约定 |
| R5-2 | 发布集群并发 | 确认/补 FLOW_INFO(flow_code, flow_version) 复合唯一约束 DDL + 冲突重试，替代单机 synchronized |
| R5-3 | 性能基线 | 原 Phase 4 未做项：索引评审（TOP_UNIT+CREATE_TIME 等）、高频查询 explain、UserTask 共享投影模型 |
| R5-4 | 多数据库方言 | 统计时间表达式在 MySQL/PG/达梦等的一致性集成测试 |

### R6 — 文档与收尾（随手项）

FlowScriptRuntime javadoc（随 R2-4）、CLAUDE.md 修正（随 R2-6）、重新生成 deprecatedFunctions 清单（可选）、组件开发规范纳入租户/数据范围检查表（原 Phase 6 项）。

---

## 4. 建议执行顺序与验证

```
R1（缺陷修正，1-2 天粒度，可拆 2-3 个 commit）
 → R2（治理收尾，低风险）
 → R3（结构优化；R3-1 单独一批，测试先行）
 → R4（功能补全，按用户挑选的项逐个做）
R5 整体等决策；R6 随各批顺手完成。
```

- 每批验证：`mvn -o -pl locode-platform-core test`（当前 291+ 用例）+ `locode-background-apis` 集成（17 用例）+ 涉及契约时前端 `pnpm` schema/契约测试。
- R1-1（数据范围收紧）与 R1-4（错误契约统一）是仅有的两个对外行为变更点，需要同步前端契约描述。
- 均不触碰 REST URL / DDE 组件名。

## 5. 待确认决策点

1. **R1-1 收紧方式**：service 层对个人维度查询统一强制 userCode（推荐，与 topUnit 同构），还是仅组件层校验 + 文档标注？
2. **脚本严格错误语义**（R2-4/遗留 5）：保持现状（静默 null + warn 日志）还是启用严格模式（参数空/对象不存在抛错）？严格模式是行为变更，存量流程定义可能受影响。函数注册表重构是否做？
3. **R4 组件能力补全**：R4-1～R4-4 本轮做哪些？（R4-1 变量读回建议最优先）
4. **R5 可靠性专项**是否启动？（涉及 DDL 与调度行为，此前约定跳过）
5. **FlowDefineImpl（遗留 7）**：维持四合一（推荐——15 方法/392 行尚可控，Metadata 已拆），还是继续拆 Publisher/Recycle？
6. **任务迁移 Map 公开入口**（遗留 2 尾巴）：内部已归约 Command，公开 Map 入口仅供 DDE TaskManagerOperation 一处——是否值得收敛（改 Operation 内部转换后删 Map 重载），还是保留现状？
