# 工作流 service/impl 结构分析（29 类拆分合理性评估）

> 编写日期：2026-07-28
>
> 分析范围：`locode-platform-core/src/main/java/net/locode/platform/workflow/service/impl`（29 个实现类，6424 行，214 个方法）
>
> 参照系：`locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/workflow`（13 个 DDE 工作流操作组件，按"动词/动作"划分）
>
> 状态：**纯分析文档，不修改任何 Java 代码**。结论与建议供重构决策参考。

---

## 1. 背景与分析方法

### 1.1 这 29 个类从哪来

Phase 3（见 [`phase3-6-refactoring-roadmap.md`](./phase3-6-refactoring-roadmap.md)）把原本 3 个"万能类"按**业务能力 + 事务边界**拆开：

| 原万能类 | 拆分前规模 | 现状 |
| --- | --- | --- |
| `FlowEngineImpl` | 2190 行 | 1036 行（Facade + 管理操作） |
| `FlowInstManagerImpl` | 1504 行 | 已拆为查询/视图/状态/维护等 |
| `FlowTaskManagerImpl` | 65 方法 | 已拆为任务查询/迁移/委派/解析等 |

拆分采用 **Facade 渐进策略**：拆出的新 Service 先由旧 Manager 委派，Controller/DDE 入口全程不变，Facade 方法留到 Phase 5 统一审计后删除（[`facade-removal-and-direct-service-call-plan.md`](./facade-removal-and-direct-service-call-plan.md) 正在处理）。

接口层 `service/` 同样是 **29 个接口**（1353 行），与 impl 一一对应。**这是关键前提：合并 Impl 必然牵连合并接口**。

### 1.2 方法

- `wc -l` 统计行数；
- 分 6 组并行逐类通读源码，统计方法数、提取职责、依赖关系、职责重叠点；
- 方法计数口径：**类体内显式定义的方法（含 `@Override`），不计字段、不计 lambda、不计匿名内部类方法**；构造器单列。

---

## 2. 总览统计（按功能分组）

### A. 引擎核心（运行时流转）—— 3 类 / 2509 行 / 42 方法

| 类 | 行数 | 方法 | pub/priv | 接口 | 事务语义 |
| --- | --- | --- | --- | --- | --- |
| `FlowEngineImpl` | 1036 | 22 | 18 / 4 | `FlowEngine` | `@Transactional` 读写 |
| `FlowExecutionServiceImpl` | 960 | 10 | 8 / 2 | `FlowExecutionService` | `@Transactional` 读写 |
| `FlowScriptRuntimeImpl` | 513 | 10 | 3 / 7 | `FlowScriptRuntime` | 无类级事务（随调用方） |

### B. 流程定义与元数据 —— 4 类 / 766 行 / 49 方法

| 类 | 行数 | 方法 | pub/priv | 接口 | 事务语义 |
| --- | --- | --- | --- | --- | --- |
| `FlowDefineImpl` | 392 | 20 | 16 / 4 | `FlowDefine` | `@Transactional` 读写 |
| `FlowModuleManagerImpl` | 216 | 20 | 20 / 0 | `FlowModuleManager` | 无类级，方法各自 |
| `FlowDefinitionMetadataServiceImpl` | 93 | 6 | 6 / 0 | `FlowDefinitionMetadataService` | `readOnly` |
| `FlowVersionMigrationServiceImpl` | 65 | 3 | 1 / 2 | `FlowVersionMigrationService` | `@Transactional` |

### C. 任务与角色解析 —— 6 类 / 949 行 / 42 方法

| 类 | 行数 | 方法 | pub/priv | 接口 | 事务语义 |
| --- | --- | --- | --- | --- | --- |
| `FlowAssigneeResolverImpl` | 204 | 4 | 4 / 0 | `FlowAssigneeResolver` | 无 |
| `FlowTaskQueryServiceImpl` | 182 | 9 | 9 / 0 | `FlowTaskQueryService` | 无类级 |
| `FlowTaskTransferServiceImpl` | 178 | 7 | 4 / 3 | `FlowTaskTransferService` | 方法级 `@Transactional` |
| `FlowTaskDelegationServiceImpl` | 171 | 10 | 8 / 2 | `FlowTaskDelegationService` | `@Transactional` |
| `FlowOrganizeServiceImpl` | 126 | 7 | 7 / 0 | `FlowOrganizeService` | `@Transactional` |
| `FlowTeamServiceImpl` | 88 | 5 | 5 / 0 | `FlowTeamService` | `@Transactional` |

### D. 查询 / 视图 / 统计 / 日志 + 状态写入 —— 7 类 / 925 行 / 33 方法

| 类 | 行数 | 方法 | pub/priv | 接口 | 事务语义 |
| --- | --- | --- | --- | --- | --- |
| `FlowViewProjectionServiceImpl` | 232 | 1 | 1 / 0 | `FlowViewProjectionService` | `readOnly` |
| `FlowStateServiceImpl` ⚠️ | 190 | 9 | 7 / 2 | `FlowStateService` | `@Transactional` **读写（写入类）** |
| `FlowQueryServiceImpl` | 135 | 6 | 4 / 1+1静 | `FlowQueryService` | `readOnly` |
| `FlowRuntimeQueryServiceImpl` | 134 | 8 | 8 / 0 | `FlowRuntimeQueryService` | `readOnly` |
| `FlowViewServiceImpl` ⚠️ | 131 | 3 | 3 / 0 | `FlowViewService` | **无事务注解（读类里唯一例外）** |
| `FlowLogQueryServiceImpl` | 59 | 4 | 4 / 0 | `FlowLogQueryService` | `readOnly` |
| `FlowStatsServiceImpl` | 44 | 2 | 2 / 0 | `FlowStatsService` | `readOnly` |

### E. 维护 / 清理 / 定时 / 事件 / 路由 / 变量 / DDE 集成 —— 9 类 / 1275 行 / 48 方法

| 类 | 行数 | 方法 | pub/priv | 接口 | 事务语义 |
| --- | --- | --- | --- | --- | --- |
| `FlowTimedTaskImpl` | 425 | 11 | 1 / 10 | `FlowTimedTask` | `@Component`（非 `@Service`），无类级事务 |
| `FlowInstanceMaintenanceServiceImpl` | 135 | 8 | 8 / 0 | `FlowInstanceMaintenanceService` | `@Transactional` |
| `FlowNodeMaintenanceServiceImpl` | 135 | 6 | 6 / 0 | `FlowNodeMaintenanceService` | `@Transactional` |
| `FlowTimerServiceImpl` | 163 | 6 | 6 / 0 | `FlowTimerService` | `@Transactional` |
| `FlowVariableServiceImpl` | 115 | 7 | 7 / 0 | `FlowVariableService` | `@Transactional` |
| `FlowRoutingServiceImpl` | 125 | 4 | 3 / 1 | `FlowRoutingService` | 无（纯只读） |
| `CallDdeApiImpl` | 81 | 1 | 1 / 0 | `CallDdeApi` | 无 |
| `FlowInstanceCleanupServiceImpl` | 49 | 1 | 1 / 0 | `FlowInstanceCleanupService` | `@Transactional` |
| `FlowEventManagerImpl` | 47 | 4 | 4 / 0 | `FlowEventManager` | `@Transactional`（`updateEvent` = `REQUIRES_NEW`） |

> ⚠️ 标注：`FlowStateServiceImpl` 实为**状态写入服务**，放在"查询/读侧"评估组是错位（见 §5.3）；`FlowViewServiceImpl` 是读类里**唯一**未声明 `@Transactional(readOnly=true)` 的。

---

## 3. 各类职责（逐类一句话定位）

### A. 引擎核心

| 类 | 在工作流引擎中的具体作用 |
| --- | --- |
| `FlowEngineImpl` | **对外门面 + 管理类操作**：建实例、提交、回退、重置、强制提交、加签、收回、流转预览。做参数与可信上下文校验后，把流转执行委派给 `FlowExecutionServiceImpl`、路由选择委派给 `FlowRoutingServiceImpl`、人员解析委派给 `FlowAssigneeResolverImpl`。 |
| `FlowExecutionServiceImpl` | **流转递归核心**：节点状态机推进、路由出口选择、汇聚/并行/多实例/子流程/游离/同步节点的递归展开、自动节点（脚本/DDE/消息）执行后自调用。三者中真正"驱动节点走位"的那个，是三者中依赖最重的（注入 8 个同包 Impl）。 |
| `FlowScriptRuntimeImpl` | **脚本函数解释器**：把流程定义里的脚本（`setValue`/`saveValue`/`assignFlowWorkTeam`/`closeNodes`/`runIf`/`sendMessage`/`event` 等 17 个函数）映射成对变量、角色、机构、事件、节点的副作用。无类级事务，运行在 `FlowExecutionServiceImpl` 事务内。 |

### B. 流程定义与元数据

| 类 | 在工作流引擎中的具体作用 |
| --- | --- |
| `FlowDefineImpl` | 流程定义（`FlowInfo`）主体的 CRUD + 发布引擎：把草稿版本（version=0）的 `FlowJsonDesc` 解析成 `FlowInfo + NodeList + TransList`、校验后发布为新版本，联动旧版本/草稿状态；并管理启/禁/回收站/复制。 |
| `FlowModuleManagerImpl` | 模块级附加定义（角色 / 变量 / 阶段 / 组织）的 CRUD；`*ForMap` 系列做"本级模块 + 应用公共模块"聚合，供流程设计器下拉。 |
| `FlowDefinitionMetadataServiceImpl` | 流程定义设计器的**下拉字典**供应：节点类型、操作类型、角色类型/角色列表、单位表达式。全只读。 |
| `FlowVersionMigrationServiceImpl` | 流程版本升级后，把运行中实例（`INST_STATE in ('N','P')`）的节点 ID 和实例版本号**映射到新版本**；升级前校验是否存在无法映射的活跃节点。 |

### C. 任务与角色解析

| 类 | 在工作流引擎中的具体作用 |
| --- | --- |
| `FlowAssigneeResolverImpl` | **流程推进时的统一角色解析入口**：按优先级合并参数直指定→lockOptUser→nodeOptUsers→按 roleType 分四类（ENGINE / ENGINE_FORMULA / ITEM / gw·xz·ro）计算办理人；`checkTaskGrantor` 判断委托关系。 |
| `FlowTaskQueryServiceImpl` | 纯查询服务：节点操作人、用户待办（动态/静态/委托/全部/已办）、单位维度任务的列表入口。 |
| `FlowTaskTransferServiceImpl` | **即时任务迁移/转办**：把一组 `NodeInstance` 的 `userCode`（可连同角色属性）从 fromUser 改成 toUser，三个历史入口归约到 `transfer(...)` 单一算法，整批事务。 |
| `FlowTaskDelegationServiceImpl` | 维护 `RoleRelegate`（委托规则表）的 CRUD + 启停 + 批量按模块委托。**配置态**，不直接改 NodeInstance，靠查询时 JOIN 生效。 |
| `FlowOrganizeServiceImpl` | 维护 `FlowOrganize`（流程机构角色表），与 `FlowTeamServiceImpl` 是孪生设计（机构集合 vs 用户集合）。 |
| `FlowTeamServiceImpl` | 维护 `FlowWorkTeam`（流程临时审批人组），把 `FlowAssigneeResolverImpl` 算出的 ITEM 角色结果集落库。 |

### D. 查询 / 视图 / 统计 / 日志 + 状态写入

| 类 | 在工作流引擎中的具体作用 |
| --- | --- |
| `FlowStateServiceImpl` ⚠️ | 流程/节点实例状态的**写入**入口：受控 stop/suspend/activate 与强制 updateFlowState/updateNodeState，经 `WorkflowStateTransitionPolicy` 校验合法转换、节点状态联动并记日志。 |
| `FlowQueryServiceImpl` | 面向 Controller 的**分页列表 + JSON 投影**查询（原始 Map 与类型化 `WorkflowQueryCondition` 两种入参）。 |
| `FlowRuntimeQueryServiceImpl` | 面向引擎内部的**按 ID 取实体/PO** 读接口（取实例、节点、阶段；列节点实例），不做 JSON 投影。 |
| `FlowViewServiceImpl` | 节点视图（附待办人/最后更新人）、流程实例视图，以及一个按 queryType 分发的混合查询入口 `statNodeInstance`。 |
| `FlowViewProjectionServiceImpl` | **流程图状态着色算法**：结合节点定义与实际节点实例，推导每个节点的展示状态（ready/waiting/suspend/complete）和流转线激活状态。232 行单方法、嵌套 5 层。 |
| `FlowStatsServiceImpl` | 流程/节点实例的分组统计（白名单 groupBy + 强制租户过滤派生）。 |
| `FlowLogQueryServiceImpl` | 查询操作日志（`OperationLogWriter`）中的工作流日志，按实例/节点/用户三维度。 |

### E. 维护 / 清理 / 定时 / 事件 / 路由 / 变量 / DDE 集成

| 类 | 在工作流引擎中的具体作用 |
| --- | --- |
| `FlowTimedTaskImpl` | `@Scheduled` 周期调度入口，分 8 个 step 串行处理：事件队列 → 同步节点自动提交 → 节点/阶段/流程预警 → 节点/阶段/流程超时（终止/提交/调 API）。本组最大类（425 行 / 11 方法）。 |
| `FlowTimerServiceImpl` | 用户**手动**暂停/恢复节点和流程实例的计时器，恢复时按工作日历顺延 deadline 与 warning 时间。 |
| `FlowEventManagerImpl` | `FlowEventInfo` 的 CRUD 薄封装；`updateEvent` 独立事务（`REQUIRES_NEW`）避免外层失败回滚事件状态变更。 |
| `FlowNodeMaintenanceServiceImpl` | 节点实例级人工维护（机构/角色/参数/任务静态化/锁定）+ 阶段时限重置，均记审计日志。 |
| `FlowInstanceMaintenanceServiceImpl` | 流程实例级人工维护（基本信息修改、父流程挂载、流程级时限重置）+ 删除（委托 `FlowInstanceCleanupService`）。 |
| `FlowInstanceCleanupServiceImpl` | 按 flowInstId 级联清理：FlowEvent → FlowWarning → FlowVariable → FlowOrganize → FlowWorkTeam → FlowStage → NodeInstance → FlowInstance。 |
| `FlowRoutingServiceImpl` | 纯粹的节点出口选择（直连出口/单出口冲突检测/分支首匹配/并行全命中/else 兜底），**无任何业务副作用**，只读范本。 |
| `FlowVariableServiceImpl` | 流程变量 CRUD，核心逻辑是按值形态自动判定变量类型（标量 `S` / 列表 `E`）。 |
| `CallDdeApiImpl` | 自动执行节点（`AUTO_RUN_API`）封装 DDE `RunOptApi.directCallApi` 调用，含参数组装 + 变量替换。 |

---

## 4. 与 bizopt/workflow 的对比（两种划分维度）

bizopt 层 11 个 `*Operation` 类（+ 注册器 + 租户守卫）都实现同一接口 `BizOperation`，按**用户动词/动作**划分，是 service 层的"用例视角外壳"。

### 4.1 bizopt 11 个操作的动作归类与对应 service

| 动作类别 | Operation | 调用的核心 service |
| --- | --- | --- |
| 创建/启动 | `CreateFlowOperation`、`SubmitFlowOperation` | `FlowEngine` |
| 流转/调度 | `FlowDispatchOperation`（回退/回收/重跑/加签） | `FlowEngine` + `FlowNodeMaintenanceService` |
| 运行时写入 | `FlowRuntimeOperation`（变量/角色/机构）、`FlowScriptOperation`（脚本 DSL） | `FlowVariableService` / `FlowTeamService` / `FlowOrganizeService` / `FlowScriptRuntime` |
| 状态/实例管理 | `FlowStatusOperation`（stop/suspend/activate/delete） | `FlowStateService` + `FlowInstanceMaintenanceService` |
| 任务行政 | `TaskManagerOperation`（迁移/委托） | `FlowTaskTransferService` + `FlowTaskDelegationService` |
| 查询/只读 | `TaskListOperation`、`FlowQueryOperation`、`ViewFlowOperation` | `FlowTaskQueryService` / `FlowQueryService` / `FlowViewService` / `FlowRuntimeQueryService` |
| 统计 | `FlowStatsOperation` | `FlowStatsService` |

### 4.2 两种划分的本质

> **service 按"领域名词"切**（为了内聚与复用），**bizopt 按"用户动词"切**（为了编排与表达），两者大体 **N : M 对应**。这是一种**合理且常见**的分层（领域层 + 用例/应用层），不存在谁对谁错。

### 4.3 bizopt 视角揭示的两个 service 层"语义裂缝"

这两个点对评估"是否该合并/重组"最有价值：

1. **`FlowEngine` 是个"大名词桶"**：createInstance / submitOpt / rollBackNode / reclaimNode / resetFlowToThisNode / createPrepNodeInst… 跨了"创建/提交/调度"三个动作维度。bizopt 把它拆到 Create/Submit/Dispatch 三个 Operation 非常自然——提示 **`FlowEngine` 未来可按生命周期阶段再拆细**（`FlowNodeMaintenanceService` 已朝这方向走了一步）。
2. **实例生命周期管理被人为切开**：bizopt 的 `FlowStatusOperation` 把"状态变更"和"删除"放在一个动作里，但 service 把 delete 放在 `FlowInstanceMaintenanceService`、stop/suspend/activate 放在 `FlowStateService`——提示这两个 service 可能本是一家。

---

## 5. 评估：划分是否合理？是否凌乱？是否该合并？

### 5.1 总结论

> **整体划分合理，不凌乱，不需要大规模合并。** 29 个类绝大多数都有清晰、正交的存在理由；从 3 个万能类（累计 5000+ 行）拆到现在的粒度，方向正确、收益明确。真正的问题**不是"类太碎要合并"**，而是三类**低质量重复**与**边界泄漏**。

### 5.2 看似重复、实则正交——**不应合并**的对照

| 对照对 | 为什么不该合并 |
| --- | --- |
| `FlowEngineImpl` ↔ `FlowExecutionServiceImpl` ↔ `FlowScriptRuntimeImpl` | Facade → 流转核心 → 脚本解释器，调用方向单一（Engine→Execution→Script），骨架清晰 |
| `FlowDefineImpl` ↔ `FlowDefinitionMetadataServiceImpl` ↔ `FlowVersionMigrationServiceImpl` | 流程主体写入 vs 设计器字典（只读）vs 实例跨版本迁移，事务语义、SQL 风格、生命周期阶段都不同 |
| `FlowTaskTransferServiceImpl` ↔ `FlowTaskDelegationServiceImpl` | 即时改 `NodeInstance`（运行时、一次性）vs 配置 `RoleRelegate` 规则（靠查询 JOIN 生效），数据模型/触发时机/生效路径全不同 |
| `FlowQueryServiceImpl` ↔ `FlowRuntimeQueryServiceImpl` | 外部分页列表 + JSON 投影 vs 内部按 ID 取 PO，调用方与演化方向不同 |
| `FlowViewServiceImpl` ↔ `FlowViewProjectionServiceImpl` | 节点列表视图 vs 流程图状态着色算法（232 行单方法），算法与数据形态完全不同 |
| `FlowTimerServiceImpl` ↔ `FlowTimedTaskImpl` | 用户手动暂停/恢复（同步）vs 系统周期调度扫描超时（异步），语义完全不同 |
| `FlowNodeMaintenanceServiceImpl` ↔ `FlowInstanceMaintenanceServiceImpl` | 节点级 vs 流程实例级维护 |
| `FlowTeamServiceImpl` ↔ `FlowOrganizeServiceImpl` | 孪生但领域概念不同（临时人 vs 机构），合并会模糊语义（但可共享基类，见 §6.2） |

### 5.3 评估中的两个错位（分类标签 vs 实际）

- **`FlowStateServiceImpl` 被错放进"查询/读侧"**：它是状态**写入**服务（带 `WorkflowStateTransitionPolicy` 状态机校验），与读侧无关。它在职责上是 `FlowInstanceMaintenanceService` 的近亲（都改实例状态）——这正是 §4.3 提到的语义裂缝。
- **`FlowViewServiceImpl.statNodeInstance` 命名为 stat 却不是统计**：实为按 queryType 的查询分发器（C/N/A/V/S 五分支），与真正的 `FlowStatsServiceImpl` 撞名，造成误导。

### 5.4 真正"碎片化"的类（仅 2 个）

| 类 | 规模 | 碎片化理由 |
| --- | --- | --- |
| `FlowInstanceCleanupServiceImpl` | 49 行 / 1 方法 | 全仓**仅被 `FlowInstanceMaintenanceServiceImpl` 调用一次**，独立成类 + 独立接口略显过度。 |
| `FlowStatsServiceImpl` | 44 行 / 2 方法 | 与 `FlowQueryServiceImpl` 同源（只读、同 `WorkflowQueryCondition.toFilterMap` 派生、同 DAO）。 |

**这两组我想合并，另外 FlowViewServiceImpl 和 FlowViewProjectionServiceImpl 我也想合并起来**

> 即便是这两个，也**各有站得住脚的理由**（Cleanup 的级联删除是独立关注点；Stats 是聚合语义而非列表），属于"可合可不合"的边界，而非"必须合并"。

---

## 6. 行动建议（按优先级）

> 原则（沿用 MEMORY 记录）：重构只优化结构、不加功能；改接口名涉及前端契约须同步前端；Controller/REST 删除推迟。以下 **P0/P1 不触碰外部契约**，P2/P3 涉及接口名变更需评估前端影响。

### P0 — 低风险高价值（消除重复 / 修一致性，不改类边界）

| # | 动作 | 收益 |
| --- | --- | --- |
| P0-1 | **"关闭节点 + 结束子流程"逻辑收敛到 `FlowExecutionServiceImpl.closeNodeInstanceInside` 一处**；`FlowEngineImpl.disableOtherBranchNodes`/`resetFlowToThisNode` 改为调用、`FlowScriptRuntimeImpl` 删掉 private 副本改调用 | 消除**四处同构**冗余（最大重复点） |
| P0-2 | 抽 `<T> List<T> listOwnAndCommon(moduleId, query)` 模板，消除 `FlowModuleManagerImpl` 四个 `*ForMap` 的同构聚合 | 消除约 50 行重复 |
| P0-3 | 抽 `FlowRoleAssignmentTemplate<E,Key>` 泛型基类，承载 `FlowTeamServiceImpl` 与 `FlowOrganizeServiceImpl` 逐字相同的差量合并 + 标准 CRUD | 消除孪生重复（**不合并两个类**，只共享实现） |
| P0-4 | 两份相同的 `private getI18nMessage`（`FlowEngineImpl` + `FlowExecutionServiceImpl`）下沉到 `FlowOptUtils` | 消除跨类复制 |
| P0-5 | `FlowViewServiceImpl` 补 `@Transactional(readOnly=true)`，与其他读类事务策略一致 | 修一致性 |
| P0-6 | 删除 `FlowTeamServiceImpl` 注入但从未使用的 `nodeInstanceDao` 死依赖 | 清理废依赖 |
| P0-7 | **`FlowTimedTaskImpl.runEventTask` 改注入 `FlowEventManager` 而非直连 `FlowEventDao`** | 统一事件访问入口，并让 `updateEvent` 的 `REQUIRES_NEW` 事务语义在定时任务路径生效（**潜在事务 bug**，见 §7） |

### P1 — 边界收口（中风险，消除"绕过 Service 直连 DAO"的架构异味）

| # | 动作 | 收益 |
| --- | --- | --- |
| P1-1 | `FlowEngineImpl` 的 `listFlowWarning*` 四个纯透传查询**下沉到 `FlowQueryServiceImpl`/`FlowRuntimeQueryServiceImpl`** | 引擎类只留流转职责，去除错位的查询 |
| P1-2 | `FlowAssigneeResolverImpl` 访问 `FlowWorkTeam` 改走 `FlowTeamService`、访问 `RoleRelegate` 改走 `FlowTaskDelegationService`，**不再绕开 Service 直连 DAO** | 确立 Resolver 是唯一角色解析入口的边界 |
| P1-3 | `FlowScriptRuntimeImpl` 的 `close*` 方法改为委托 `FlowExecutionService`，不再直接写 `NodeInstance`/`FlowInstance` PO | 节点状态变更收口在执行层 |
| P1-4 | `FlowTimedTaskImpl` 三处超时回调改复用 `CallDdeApiImpl`（或抽公共参数组装），不再各自注入 `RunOptApi` | 统一 DDE 调用参数规则 |
| P1-5 | `topUnit` 一致性校验只在 `FlowExecutionServiceImpl` 入口保留一处，Facade 不再重复断言 | 消除重复校验 |

### P2 — 可选的结构合并（涉及接口，需评估）

| # | 动作 | 说明 |
| --- | --- | --- |
| P2-1 | `FlowInstanceCleanupServiceImpl` 降级为 `FlowInstanceMaintenanceServiceImpl` 的 private 方法（或保留） | 全仓仅一处调用，独立接口收益低 |
| P2-2 | `FlowStatsServiceImpl` 并入 `FlowQueryServiceImpl`（统一只读查询/统计） | 同源 condition 派生；但列表 vs 聚合语义不同，保留也合理 |
| P2-3 | 合并 `FlowStateService` + `FlowInstanceMaintenanceService` 为 `FlowInstanceStateService`（实例生命周期统一负责方） | 呼应 bizopt `FlowStatusOperation` 的语义裂缝；**改动较大，需单列方案** |

### P3 — 命名修正与未来方向（涉及前端契约，须同步）

| # | 动作 | 理由 |
| --- | --- | --- |
| P3-1 | `FlowViewProjectionService` → `FlowDiagramProjectionService` | 与 `FlowViewService`（节点列表）区分，"图着色"语义 |
| P3-2 | `FlowTimerService` → `FlowTimerControlService` | 与 `FlowTimedTask`（系统调度）区分"手动控制"语义 |
| P3-3 | `FlowTaskDelegationService` → `RoleRelegateService` | 对应 PO 名，消除"转办/委派"中文歧义 |
| P3-4 | 重命名 `FlowViewServiceImpl.statNodeInstance` → `queryNodeInstancesByType` | 消除与真统计的命名撞车 |
| P3-5 | `FlowEngine` 按生命周期阶段拆为 `FlowInstanceCreationService` / `FlowNodeSubmissionService` / `FlowNodeDispatchService` | 借鉴 bizopt Create/Submit/Dispatch 三分；`FlowNodeMaintenanceService` 已朝此方向，**大改，Phase 6+ 再议** |

---

## 7. 附：发现的一处潜在缺陷（非结构问题，单列）

- **`FlowTimedTaskImpl.runEventTask` 直接 `flowEventDao.updateObject(eventInfo)`**，而 `FlowEventManagerImpl.updateEvent` 声明了 `REQUIRES_NEW`。两条路径对同一张表的事务行为不一致——目前 `updateEvent` 无副作用所以表现相同，但**一旦未来在 `updateEvent` 加入副作用（发通知等），定时任务路径不会触发**。建议统一走 `FlowEventManager`（即 P0-7）。
- **`FlowInstanceMaintenanceServiceImpl.deleteFlowInstById(flowInstId, userCode)`** 的 `userCode` 参数仅用于一行 `logger.info`，**未生成审计 `OperationLog`**，与其他 update 方法的审计模式不一致（疑似遗漏）。

> 这两项属功能/语义问题，按 MEMORY「重构只优化结构不加功能」原则，应记录到缺陷清单单独修复，不夹带在结构重构里。

---

## 8. 一句话总结

29 个类的拆分**方向正确、边界整体清晰**，不需要为"减少类数量"而合并；真正值得投入的是 **P0 的重复代码消除 + 边界收口**（不改类边界、低风险、收益最大），以及借 bizopt 视角在 Phase 6+ 考虑 `FlowEngine` 按生命周期再拆细。
