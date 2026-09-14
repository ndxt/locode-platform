# 工作流引擎重构目标复盘与 Service 实现审计

> 审计日期：2026-07-28
>
> 审计基线：提交 `d9769f21 refactor(workflow): remove legacy manager facades`
>
> 审计范围：
> `locode-platform-core/src/main/java/net/locode/platform/workflow/service/impl`
> 以及 Controller、DDE Operation 和工作流重构方案文档。

## 1. 总体结论

重构目标不是“所有 Service 都不能调用 DAO”，而是消除跨领域万能 Facade，把 Controller/DDE
直接接到职责明确的能力 Service，同时保留事务、租户隔离、状态规则和外部契约。

本轮结果可以判定为：**结构目标基本达到，行为和治理目标尚未全部达到；不宜宣称工作流重构已经完全收尾。**

| 目标 | 结论 | 证据与剩余问题 |
| --- | --- | --- |
| 删除 `FlowTaskManager` 纯中转层 | 已达到 | `FlowTaskManager`、`FlowTaskManagerImpl` 已删除；Controller/DDE 直接使用 Query/Delegation/Transfer Service。 |
| 删除 `FlowInstManager` 纯中转层 | 已达到 | `FlowInstManager`、`FlowInstManagerImpl` 已删除；变量、团队、机构、计时、查询、统计、视图、状态、维护等均已迁移。 |
| 缩小 `FlowEngine` 职责 | 基本达到 | 执行核心已进入 `FlowExecutionService`，路由和人员机构解析已拆出；Engine 剩余方法仍包含回退、撤回、节点生成、预判、预警等真实规则。 |
| Controller/DDE 接口保持不变 | 达到 | REST URL、HTTP 方法、Controller 方法签名、DDE Operation 名称和返回结构未改。 |
| 租户/实体归属隔离 | 主体达到 | `WorkflowExecutionContext`、`WorkflowDdeTenantGuard`、`FlowOptAuthUtil` 和类型化 Query 已接入；仍需持续审计所有 Map 查询入口的必填租户约束。 |
| 状态规则集中 | 部分达到 | 已有 `FlowStateService` 和状态白名单/转换校验；`updateFlowState` 的批量节点联动与受控转换路径仍不完全一致。 |
| 查询、统计、视图职责分离 | 达到主体目标 | `FlowQueryService`、`FlowStatsService`、`FlowRuntimeQueryService`、`FlowViewProjectionService` 已形成边界；`FlowViewService.statNodeInstance` 仍混合查询、投影和 ResponseData 包装。 |
| 任务委托/迁移职责分离 | 达到结构目标 | 已拆 `FlowTaskQueryService`、`FlowTaskDelegationService`、`FlowTaskTransferService`；任务迁移仍保留 Map/TaskMove 两套公开重载。 |
| 删除依赖完整性 | 达到 | `FlowInstanceCleanupService` 在事务内清理流程事件、预警、变量、机构、工作组、阶段、节点和实例。 |
| 脚本错误语义和函数注册表 | 未完全达到 | 未知函数/括号错误已可观察；部分函数的 null/对象不存在仍与“无返回值”混用，注册表重构暂缓。 |
| 定时任务可靠性 | 未完全达到 | 已补单项失败止损和预警构建去重；抢占、幂等键、outbox、重试/死信仍未实施。 |
| 定义发布集群并发安全 | 部分达到 | 字段复制、自赋值、异常吞噬等已修复；当前主要依赖单机 `synchronized`，缺数据库唯一约束/冲突重试。 |

### 1.1 测试与交付验证

- `locode-platform-core`：264/264 测试通过。
- `locode-background-apis`：17/17 集成测试通过。
- core 已重新安装，background-apis 可基于最新 core 编译并启动 Spring 测试上下文。
- 工作区中已有的 `_archive`、`workflow-domain-reference.md` 和方案文档未被本次提交纳入，保持原状。

## 2. Service 实现规模

`service/impl` 当前共有 **28 个实现类**，共 **175 个 public 方法**、**211 个方法总数**（包括 private、
package/static 辅助方法）。下表的“方法内容”按业务职责概括；列出的名字覆盖每个实现类的全部方法。

## 3. 全部 Service 实现方法清单

### 3.1 定义、运行时和执行

| 实现类 | public / 内部 / 总数 | 方法（全部） | 方法内容概括 |
| --- | ---: | --- | --- |
| `CallDdeApiImpl` | 1 / 0 / 1 | `runAutoOperator` | 根据流程变量、流程实例和节点实例调用自动操作 DDE API。 |
| `FlowAssigneeResolverImpl` | 4 / 0 / 4 | `createCalcUserUnitContext`；`calcNodeUnitAndOperator(FlowInstance, NodeInstance, …)`；`calcNodeUnitAndOperator(Context, …)`；`checkTaskGrantor` | 构造人员/机构计算上下文，解析节点可操作用户和机构，检查委托人。职责与“人员机构解析”名称一致。 |
| `FlowDefineImpl` | 21 / 3 / 24 | public：`listFlowInfos`；`listFlowForSelectedByModule`；`listFlowsByCode`；`saveNewFlowDefine`；`updateFlowDefine`；`publishFlowDef`；`getFlowInfo`；`getLastVersionFlowInfo`；`getFlowDefJson`；`disableFlow`；`enableFlow`；`moveToRecycleBin`；`recoverFromRecycleBin`；`deleteFromRecycleBin`；`listAllOptType`；`listAllNoteType`；`listRoleType`；`listAllRole`；`listRoleByType`；`listInsideUnitExp`；`copyWorkFlow`。内部：`createFlowDefByJSON`；`checkFlowDef`；`resetNodeTransIdToJSON` | 同时负责流程定义查询、草稿保存、发布/启停/回收、设计器元数据和复制。名称基本匹配，但仍是定义 Command、Query、Publisher、Designer Metadata 的聚合类。 |
| `FlowEngineImpl` | 18 / 4 / 22 | public：`createInstance`；`submitOpt`；`disableOtherBranchNodes`；`rollBackNode`；`nodeCanBeReclaim`；`reclaimNode`；`forceCommit`；`reStartFlow`；`resetFlowToThisNode`；`viewNextNode`；`viewNextNodeOperator`；`createPrepNodeInst`；`createIsolatedNodeInst`；`duplicateMultiNodeInst`；`listFlowWarning`；`listFlowWarningByInst`；`listFlowWarningByNodeInst`；`listFlowWarningByWarningCode`。内部：`getI18nMessage`；`workflowException`；`viewRouterNextNodeInside`；`getFlowInstanceWithNodeInfo` | 创建/提交入口负责上下文租户派生、流程定义校验和重复实例判断；其余方法负责回退、撤回、强制提交、节点生成、分支维护、预判和预警。`createInstance`/`submitOpt` 虽委派 Execution，但包含真实守卫逻辑，不是纯一行 Facade。 |
| `FlowExecutionServiceImpl` | 8 / 2 / 10 | public：`closeNodeInstanceInside`；`endFlowInstance`；`createInstanceInside`；`submitOptInside`（2 个重载）；`submitToNextNode`；`submitToNextRouterNode`；`submitToNextOptNode`。内部：`saveValueAndRoleInOptions`；`getI18nMessage` | 流程创建、节点提交、路由出口、普通/路由/业务节点生成、节点关闭和流程结束的执行核心。职责与名称完全匹配。 |
| `FlowRoutingServiceImpl` | 3 / 1 / 4 | public：`selectNextNodeByNodeId`；`selectOptNodeTransition`；`selectTransitions`。内部：`getI18nMessage` | 条件计算、出口选择、并行/汇聚流转路径选择。职责与名称匹配。 |
| `FlowVersionMigrationServiceImpl` | 1 / 2 / 3 | public：`upgradeFlowVersion`。内部：`checkUpgradeFlowVersion`；`migrateNodes` | 检查节点代码映射并更新在办流程和节点定义版本。职责与名称匹配；仍需数据库多方言/并发验证。 |

### 3.2 实例、节点和状态维护

| 实现类 | public / 内部 / 总数 | 方法（全部） | 方法内容概括 |
| --- | ---: | --- | --- |
| `FlowInstanceCleanupServiceImpl` | 1 / 0 / 1 | `cleanupFlowInstance` | 按依赖顺序事务清理流程实例关联数据。职责与名称完全匹配。 |
| `FlowInstanceMaintenanceServiceImpl` | 8 / 0 / 8 | `deleteFlowInstById`；`deleteFlowInstByIds`；`updateFlowInstModuleInfoAndUser`；`updateFlowInstUnit`；`updateFlow`；`resetFlowTimeLimit`；`updateFlowInstModuleInfo`；`updateFlowInstParentNode` | 删除、流程业务字段/机构/期限/父节点维护。总体匹配；`updateFlow` 过于泛化，且三个 update 方法是很薄的 DAO 包装。 |
| `FlowNodeMaintenanceServiceImpl` | 8 / 0 / 8 | `resetNodeTimelimt`；`updateNodeInstUnit`；`updateNodeRoleInfo`；`forceDissociateRuning`；`resetStageTimeLimit`；`assignNodeTask`；`updateNodeInstanceParam`；`lockNodeTask` | 节点/阶段期限、机构角色、分支游离、任务指定、节点参数和任务锁定。职责与名称匹配；保留了旧 API 中 `Timelimt`、`Runing` 拼写。 |
| `FlowStateServiceImpl` | 7 / 2 / 9 | public：`stopInstance`；`suspendInstance`；`activateInstance`；`updateFlowState`；`suspendNodeInstance`；`activizeNodeInstance`；`updateNodeState`。内部：`updateInstanceState`；`updateNodeInstState` | 受控暂停/恢复/终止及强制流程/节点状态修改，维护节点联动和操作日志。职责匹配，但强制更新与受控更新的联动语义仍有分叉。 |
| `FlowTimerServiceImpl` | 6 / 0 / 6 | `suspendNodeInstTimer`；`activizeNodeInstTimer`；`suspendFlowInstTimer`；`activizeFlowInstTimer`；`listPauseTimerNodeInst`；`listPauseTimerFlowInst` | 流程/节点计时暂停恢复和暂停计时列表。职责与名称匹配。 |
| `FlowTimedTaskImpl` | 1 / 10 / 11 | public：`doFlowTimerJob`。内部：`doNodeAlertWarning`；`doStageAlertWarning`；`doFlowAlertWarning`；`doNodeExpiredOpt`；`doFlowExpiredOpt`；`doStageExpiredOpt`；`runEventTask`；`doTimerSyncNodeEvent`；`runTimerStep`；`saveFlowWarning` | 定时扫描、事件同步、三级预警和三级超时处理。职责匹配；事务/副作用边界仍偏大。 |

### 3.3 上下文、查询、统计和视图

| 实现类 | public / 内部 / 总数 | 方法（全部） | 方法内容概括 |
| --- | ---: | --- | --- |
| `FlowRuntimeQueryServiceImpl` | 8 / 0 / 8 | `getFlowInstById`；`getNodeInstById`；`getFlowStageByNodeInstId`；`listFlowNodeForCreate`；`listNodeInstanceByNodeCode`；`listFlowInstNodes`；`listFlowActiveNodes`；`listStageInstByFlowInstId` | 运行时流程/节点/阶段实体读取及节点字段补全。职责与名称完全匹配。 |
| `FlowQueryServiceImpl` | 4 / 2 / 6 | public：`listNodeInstance`；`listFlowInstDetailed`；`listFlowInstance`；`listFlowNodeInstances`。内部：`appendDetailedRelation`；`sanitizePageDesc` | 实例/节点分页查询、详细列表关联字段组装、租户/查询类型过滤和分页边界校验。职责匹配。 |
| `FlowStatsServiceImpl` | 2 / 0 / 2 | `statFlowInstances`；`statFlowNodeInstances` | 白名单分组和可信租户过滤下的流程/节点聚合统计。职责匹配。 |
| `FlowViewProjectionServiceImpl` | 1 / 0 / 1 | `viewFlowInstance` | 流程图节点、连线和状态投影计算。职责完全匹配。 |
| `FlowViewServiceImpl` | 3 / 0 / 3 | `viewFlowNodes`；`viewFlowNodeInstance`；`statNodeInstance` | 面向 Web/DDE 的节点视图、节点详情和节点状态统计，并包装 `ResponseData`。前两个匹配；`statNodeInstance` 混合查询、统计和响应适配，边界略宽。 |
| `FlowLogQueryServiceImpl` | 4 / 0 / 4 | `listFlowActionLogs`；`listNodeActionLogs`（2 个重载）；`listUserActionLogs` | 流程、节点、用户操作日志查询及分页总数回写。职责与名称匹配。 |

### 3.4 任务、团队、机构、模块和脚本

| 实现类 | public / 内部 / 总数 | 方法（全部） | 方法内容概括 |
| --- | ---: | --- | --- |
| `FlowTaskQueryServiceImpl` | 9 / 0 / 9 | `listNodeOperators`；`listFlowActiveNodeOperators`；`listUserDynamicTask`；`listUserStaticTask`；`listUserGrantorTask`；`listUserStaticAndGrantorTask`；`listUserAllTask`；`listUserCompleteTasks`；`listUnitTask` | 待办、已办、动态/静态/委托/单位任务及节点操作人查询。职责匹配；部分 Map 查询仍需检查入口租户必填。 |
| `FlowTaskDelegationServiceImpl` | 8 / 2 / 10 | public：`saveRelegate`；`updateRelegate`；`listRelegateListByUser`；`listRoleRelegates`；`deleteRoleRelegate`；`changeRelegateValid`；`batchRelegateByModule`；`getRoleRelegateById`。内部：`pretreatment`；`assertRelegateTenant` | 委托记录预处理、租户校验、CRUD、生效切换、模块批量委托和字典字段补全。职责匹配。 |
| `FlowTaskTransferServiceImpl` | 3 / 1 / 4 | public：`moveUserTaskTo(Map, …)`；`moveUserTaskToByApp`；`moveUserTaskTo(TaskMove, …)`。内部：`innerMoveUserTaskTo` | 按过滤条件、应用和指定节点迁移任务，更新属主并记录日志。职责匹配，但重载语义仍未完全统一为单一 Command。 |
| `FlowTeamServiceImpl` | 5 / 0 / 5 | `assignFlowWorkTeam`；`deleteFlowWorkTeam`（2 个重载）；`viewFlowWorkTeam`（2 个重载） | 工作组差量同步、删除和查询。职责匹配；单条/批量重载是业务语义不同的兼容入口。 |
| `FlowOrganizeServiceImpl` | 7 / 0 / 7 | `assignFlowOrganize`（3 个重载）；`deleteFlowOrganize`（2 个重载）；`viewFlowOrganize`；`viewFlowOrganizeList` | 机构差量同步、删除、按角色查询和角色到机构集合投影。职责匹配；重载较多但包含追加/差量/描述语义。 |
| `FlowVariableServiceImpl` | 7 / 0 / 7 | `saveFlowNodeVariable`（2 个重载）；`saveFlowVariable`；`listFlowVariables`；`viewFlowVariablesByVarName`；`viewNodeVariable`；`deleteFlowVariable` | 流程变量/节点变量保存、查询和删除。职责与名称匹配。 |
| `FlowModuleManagerImpl` | 20 / 0 / 20 | `listFlowRoleDefines`；`listFlowRoleDefinesForMap`；`saveFlowRoleDefine`；`updateFlowRoleDefine`；`deleteFlowRoleDefine`；`listFlowVariableDefines`；`listFlowVariableDefinesForMap`；`saveFlowVariableDefine`；`updateFlowVariableDefine`；`deleteFlowVariableDefine`；`listFlowStageDefines`；`listFlowStageDefinesForMap`；`saveFlowStageDefine`；`updateFlowStageDefine`；`deleteFlowStageDefineById`；`listFlowOrganizeDefines`；`listFlowOrganizeDefinesForMap`；`saveFlowOrganizeDefine`；`updateFlowOrganizeDefine`；`deleteFlowOrganizeDefineById` | 流程模块下角色、变量、阶段、机构定义的 CRUD 和 Map 投影。名称基本匹配，但四组重复的 list/ForMap 结构仍可进一步抽公共策略。 |
| `FlowScriptRunTimeImpl` | 3 / 7 / 10 | public：`runFlowScript`；`runWorkflowFunction`；`closeAllIsolatedNodes`。内部：`beginFunction`；`endFunction`；`getAFunctionParam`；`getAllFunctionParams`；`closeNodeInstanceInside`；`closeNodes`；`closeAllOtherNodes` | 脚本解析/函数分派和节点关闭辅助。职责大体匹配；`RunTime` 命名不统一，函数注册表和严格错误语义尚未完成。 |
| `FlowEventManagerImpl` | 4 / 0 / 4 | `listEventForOpt`；`getEventByFlowEvent`；`saveNewEvent`；`updateEvent` | 工作流事件队列查询、保存和独立事务更新。职责匹配，但实现几乎是 DAO 直通包装。 |

## 4. Facade 模式残留审计

### 4.1 已删除的旧 Facade

- `FlowTaskManager` / `FlowTaskManagerImpl`：已删除。
- `FlowInstManager` / `FlowInstManagerImpl`：已删除。
- Controller、DDE、脚本运行时和工具类不再注入上述旧类型。

### 4.2 保留但不属于“纯中转”的入口

`FlowEngineImpl.createInstance` 和 `submitOpt` 最终会调用 `FlowExecutionService`，但它们先完成：

1. options/context 非空和必填字段检查；
2. 可信 `topUnit`、operator、locale、loginInfo 强制写入；
3. 流程定义加载和租户一致性校验；
4. 重复流程实例条件查询；
5. 执行上下文和变量参数准备。

因此它们是“上下文守卫 + 执行适配入口”，不是应删除的一行 Facade。Engine 中的回退、撤回、强制提交、
节点生成、预判、分支关闭和预警也有真实业务逻辑，不能仅因调用了 DAO 或其他 Service 就删除。

### 4.3 仍存在的薄封装/可进一步收敛点

以下代码是技术上很薄的 Service→DAO 包装，但不再是跨领域万能 Facade，是否继续合并应由领域边界和
事务需求决定：

| 位置 | 方法 | 判断 |
| --- | --- | --- |
| `FlowEventManagerImpl` | `listEventForOpt`、`saveNewEvent`、`updateEvent` | 基本是事件 DAO 包装；`updateEvent` 使用 `REQUIRES_NEW`，因此仍有事务边界价值。 |
| `FlowInstanceMaintenanceServiceImpl` | `updateFlow`、`updateFlowInstModuleInfo`、`updateFlowInstModuleInfoAndUser` | 方法体很薄，但属于流程实例维护命令，保留 Service 边界可避免 Controller 直接碰 DAO；`updateFlow` 名称过于泛化。 |
| `FlowRuntimeQueryServiceImpl` | `getFlowInstById`、`getNodeInstById` | 直接读取 DAO，但该服务承担运行时实体读取和后续归属/投影组合，是明确 Query 边界，不属于旧 Facade。 |
| `FlowStatsServiceImpl` | `statFlowInstances`、`statFlowNodeInstances` | DAO 调用很短，但执行条件类型化、租户派生、分组白名单和空结果归一均在 Query/Condition 边界内。 |
| `FlowModuleManagerImpl` | 各组基础 save/update/delete | 这是模块定义领域 CRUD，不是把多个领域能力集中转发到一个 Manager；后续可抽公共 CRUD 策略，但不应恢复万能 Manager。 |

**结论：当前没有发现需要继续删除的“旧 Manager 纯中转方法”。** 仍有薄封装，但它们属于明确领域服务的
DAO 适配，不构成原先 `FlowInstManager`/`FlowTaskManager` 那种跨能力 Facade。

## 5. 与原计划相比仍未完全闭环的事项

1. **状态机治理**：`FlowStateService` 已集中入口和合法状态白名单，但 `updateFlowState` 的批量节点更新和
   受控暂停/恢复路径使用不同联动规则，返回值/异常语义也未完全统一。
2. **任务迁移契约**：`FlowTaskTransferService` 仍保留 Map 与 `TaskMove` 两套重载；“全部迁移”和“指定节点迁移”
   的公共 API 语义需要继续用 Command 统一，并补跨租户、计数和回滚测试。
3. **委托查询安全**：委托服务自身有租户校验，但 `FlowTaskQueryServiceImpl` 的若干 Map 查询依赖调用方传入
   `topUnit`，应在 Service 入口统一拒绝空租户，避免 DAO 退化为跨租户查询。
4. **流程定义发布**：`publishFlowDef` 使用单机 `synchronized`，集群并发仍需数据库唯一约束和冲突重试。
5. **脚本运行时**：函数注册表暂缓；部分函数的参数为空或业务对象不存在时仍可能返回 null/跳过，无法区分脚本错误
   与无返回值。
6. **定时任务可靠性**：抢占、幂等、outbox、重试/死信和单项事务尚未完成；当前仅完成止损、异常隔离和预警构建去重。
7. **定义服务进一步细分**：`FlowDefineImpl` 仍同时包含定义命令、定义查询、发布、回收和设计器元数据，后续可按计划
   拆成 Definition Command/Query/Publisher/Metadata，但这不是旧 Facade 删除的阻塞项。
8. **命名债务**：`FlowScriptRunTime`、`resetNodeTimelimt`、`forceDissociateRuning` 等旧拼写仍存在；修改前需完成
   REST、DDE、脚本和反射引用审计。

## 6. 最终判断

如果验收标准是“Controller/DDE 不变、旧 Manager 不再承担跨领域中转、核心能力按领域服务拆开”，本轮目标已经达到。

如果验收标准是“完全实现原计划第 5 节所有 P0/P1 治理目标、完成统一状态机、脚本注册表、定时任务可靠性和定义服务
全拆分”，则目标尚未达到，当前应标记为 **Phase 5/入口瘦身完成，Phase 4/6 若干治理项待后续迭代**，而不是宣称
整个工作流引擎重构全部完成。

后续优先级建议：

1. 先补齐 `FlowTaskQueryService` 的租户强制入口和状态批量联动规则；
2. 再统一 `FlowTaskTransferService` 的 Command/计数/事务语义；
3. 然后处理发布并发唯一约束、脚本错误语义和定时任务幂等；
4. 最后再决定是否继续拆 `FlowDefineImpl`、重命名旧拼写并抽取公共 CRUD 策略。
