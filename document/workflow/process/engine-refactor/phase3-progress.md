# Phase 3 拆分 Service 进展日志

> 本文档记录工作流 Phase 3（拆分 Service，让业务能力与事务边界一致）的逐步进展。
> 每完成一步追加一段。路线图见 [`phase3-6-refactoring-roadmap.md`](./phase3-6-refactoring-roadmap.md)。
>
> 统一约定：Facade 模式（旧 Manager/Engine 委派到新 Service，Controller/DDE 入口不变）；每步编译 + 29 个回归测试全过才提交。

---

## 3.0 测试保护网 ✅（commit `aebd0f4e`）

为 Phase 3 拆分建立回归保护网，29 个 Mockito 单元测试：

| 测试类 | 数量 | 覆盖 |
| --- | --- | --- |
| `WorkflowQueryConditionTest` / `WorkflowStatsConditionTest` / `WorkflowExecutionContextTest` | 7 | 不变式 1：topUnit 不可注入、查询字段映射、分组白名单 |
| `FlowTaskManagerImplTest` | 4 | 不变式 6：任务迁移计数/越权拒绝/空列表 |
| `FlowInstManagerImplTest` | 4 | 不变式 6：删除依赖清理（6 关联表） |
| `FlowDefineImplTest` | 8 | 不变式 6：发布字段完整复制、copy sourceId |
| （submitOpt 相关不变式 2/3/4） | — | Mockito 成本过高，留集成测试 |

**环境发现**：测试必须用**标准 JDK 17**（`/Library/Java/JavaVirtualMachines/jdk-17.0.8.jdk`），GraalVM 缺 `libinstrument` 会导致 Mockito byte-buddy-agent 初始化失败。已记入记忆 `test-requires-standard-jdk`，并把 `~/.zshrc` 默认 JAVA_HOME 设为标准 jdk17。

---

## 3.1 拆 FlowQueryService / FlowStatsService ✅（commit `46dac43d`）

从 `FlowInstManagerImpl` 拆出无状态查询/统计服务（Phase 2 已类型化的 4 个方法）：

- **新增**：`FlowQueryService` + `FlowStatsService`（接口 + 实现）
- **迁移方法**：`listFlowInstance` / `listFlowNodeInstances` → FlowQueryService；`statFlowInstances` / `statFlowNodeInstances` → FlowStatsService
- `FlowInstManagerImpl` 对应方法改 Facade 委派；删除未用的 `WorkflowQueryType` import
- **测试迁移**：查询/统计测试移到 `FlowQueryServiceImplTest` / `FlowStatsServiceImplTest`，`FlowInstManagerImplTest` 瘦身为删除测试
- **ViewProjection（`viewFlowInstance` 等流程图投影）**：实现较重（70+ 行密集状态计算），评估后**留到 3.4/3.5** 引擎拆分时一并处理

---

## 3.2 拆上下文服务（Variable/Team/Organize/Timer）✅（commit `9e7f1e2c`）

从 `FlowInstManagerImpl` 拆出 4 个上下文服务，共 29 个方法：

| 服务 | 方法数 | 说明 |
| --- | --- | --- |
| `FlowVariableService` | 7 | 流程/节点变量读写删 |
| `FlowTeamService` | 8 | 工作组分配/删除/查看 |
| `FlowOrganizeService` | 8 | 流程机构分配/删除/查看（4 个 assign 重载） |
| `FlowTimerService` | 6 | 流程/节点计时暂停/恢复 + 暂停列表 |

- `FlowInstManagerImpl` 注入 4 个 Service，29 方法改 Facade 委派
- 删除不再使用的 `StringBaseOpt` import
- **实现方式**：Variable 手工拆（建立模式）；Team/Organize/Timer 用 agent 读原文准确迁移方法体（避免手工臆造错误），Facade 委派统一改造
- **保留**：`flowWorkTeamDao`/`flowOrganizeDao` 仍由 `cleanupFlowInstance`/`listFlowInstDetailed` 直接使用（非本次目标方法）
- **Facade 行为**：`updateFlowInstanceTeamAndVar` 等内部方法调用 `assignFlowWorkTeam`/`saveFlowNodeVariable` 现在走 Facade（转发到新 Service），签名不变、行为等价

---

## 3.3 拆任务服务（Query/Delegation/Transfer）✅（commit `d49f571f`）

从 `FlowTaskManagerImpl` 拆出 3 个任务服务，21 个方法：

| 服务 | 方法数 | 说明 |
| --- | --- | --- |
| `FlowTaskQueryService` | 9 | 待办/已办/节点操作人查询（listUserXxxTask、listNodeOperators 等） |
| `FlowTaskDelegationService` | 8 | 委托 CRUD（save/update/delete/changeRelegate/batchByModule 等） |
| `FlowTaskTransferService` | 4 | 任务迁移（moveUserTaskTo 3 重载 + moveUserTaskToByApp） |

- `FlowTaskManagerImpl` 21 方法改 Facade 委派，**瘦身到约 200 行（纯 Facade）**
- 删除迁移走的私有 helper（`innerMoveUserTaskTo`/`pretreatment`/`assertRelegateTenant`）和不再使用的 4 个 DAO 字段，清理 import
- **测试迁移**：`FlowTaskManagerImplTest` 的迁移测试移到 `FlowTaskTransferServiceImplTest`（git 识别为 rename），删空壳
- 注意：`listRoleRelegates` 签名为两参 `(Map, PageDesc)`，Facade 委派保持两参

**Manager 层拆分阶段性总结**：经过 3.1/3.2/3.3，`FlowInstManagerImpl`（原 1504 行）和 `FlowTaskManagerImpl`（原 494 行）的查询/统计/上下文/任务能力均已拆出到独立 Service，两个 Manager 瘦身为 Facade。Controller/DDE 入口全程未变。

---

## 集成测试调研（core 受阻）+ 写命令守卫测试 ✅

用户提供了 H2 依赖 + `createTables.sql`（75 表 MySQL 建表）+ `initData.sql`，要求补 submitOpt 集成测试。

**尝试**：在 core 模块搭 H2 集成测试（centit framework + H2 + Spring）。
**障碍**：`FlowEngineImpl`（submitOpt/createInstance）依赖链横跨模块——`FlowDefineImpl → roleFormulaDao`（resource）、`FlowEngineImpl → NotificationCenter/FlowEventManager/CallDdeApi`（foundation/外部）。在 core library 搭完整上下文需扫全 `net.locode.platform` + mock Redis/ES/外部服务，等同复刻主应用级上下文，极复杂不稳定。
**结论**：submitOpt 完整 DB 集成测试在 core 模块不现实（跨模块依赖链深）。

**主应用模块（locode-background-apis）尝试**：该模块有完整 Spring 上下文 + h2 依赖，看似是集成测试的正确位置。但发现：
- background-apis **不在根 pom 的 reactor**（根 pom modules 只有 adaptor + core），是独立构建（需 `cd locode-background-apis && mvn`，且依赖 core 需先 `mvn install`）。
- H2 兼容障碍：`createTables.sql` 全部 75 表用 `COLLATE=utf8mb4_0900_ai_ci` + 列级 `CHARACTER SET utf8mb4`，H2 不支持，需预处理生成 H2 版建表脚本。
- centit framework 强依赖 Redis（cache-redis/session-redis）/ES，测试环境需禁用或 mock。
- 外部服务（NotificationCenter/FlowEventManager/CallDdeApi）需 mock。

**集成测试总评估**：是个多障碍的独立大工程（独立构建 + H2 SQL 兼容 + Redis/ES/外部 mock + 数据构造），需专门投入，非一蹴而就。本次未强行推进，已清理失败尝试。

**若继续攻克集成测试（background-apis 模块），明确步骤**：
1. `locode-background-apis/pom.xml` 加 `spring-boot-starter-test`（test scope）——当前为 0。
2. 预处理 `createTables.sql` 生成 H2 版：去掉 `COLLATE=utf8mb4_0900_ai_ci`、`DEFAULT CHARSET=utf8mb4 COLLATE=...`、列级 `CHARACTER SET utf8mb4 COLLATE ...`（75 表全有）。
3. `application-test.yaml`（H2 MODE=MySQL + 禁用 Redis/ES/Mail autoconfigure + centit framework.jdbc 指向 H2）。
4. `@SpringBootTest` context 启动验证（centit framework 能否在 H2 + 禁用外部下启动——这是最大不确定点）。
5. 通过后：建表 + initData + 手工构造一个最小流程定义（开始→业务→结束 + transition）+ mock 外部服务（NotificationCenter/FlowEventManager/CallDdeApi）。
6. 写 submitOpt/createInstance 集成测试（不变式 3/4）。

**注**：`locode-platform-core` 已 `mvn install` 到本地仓库（含 Phase 3 全部改动），background-apis 可依赖。

## ✅ 集成测试基础设施突破（commits 6ae43a55 / 8850283f / df480ba4）

按上述方案逐步攻克，**已打通**：
- background-apis pom 加 `spring-boot-starter-test`
- `schema.sql`：H2 兼容建表（去 COLLATE/CHARSET/ENGINE，75 表）
- `application-test.yaml`：H2 MODE=MySQL + 禁用 Redis/ES/Mail autoconfigure + centit framework.jdbc 指向 H2 + sql.init 加载 schema
- `BackgroundApisContextLoadTest`：context 启动通过（centit framework + H2 + 禁用外部，7.5s）
- `FlowInstanceDaoIntegrationTest`：centit DAO save/get FlowInstance 通过

**集成测试基础设施完全可用**（context 启动 + H2 建表 + centit DAO 端到端）。

## ✅ createInstance/submitOpt 集成测试完成（commits 4b04b2b3 / 4df2f669）

构造最小流程定义（开始 A → 业务 C → 结束 F + 2 transitions；业务节点 `optType=DYNAMIC`/`roleType=GW`/`noticeType=null` 绕开所有外部服务依赖），H2 端到端集成测试全部通过：
- `CreateFlowInstanceIntegrationTest`（commit 4b04b2b3）：createInstance 创建实例 + 首节点入库
- `SubmitOptIntegrationTest`（commit 4df2f669）：4 测试——
  - submitOpt(A) → 创建 C 实例；submitOpt(C) → 流程完成（A/C/F 全完成）
  - **不变式 3**：流程完成态(C/F)再 submitOpt → 抛 IncorrectNodeState(654)
  - **不变式 4**：同节点重复 submitOpt → 抛 IncorrectNodeState(654)

**Phase 3.4/3.5 安全前提完全具备**：createInstance + submitOpt 核心路径 + 不变式 1/2/3/4/6/7 均有测试覆盖（core 的 Mockito 守卫 + background-apis 的 H2 集成）。3.4/3.5 可以谨慎开始。

参考资源：`document/ai-prompt/template/workflowExample.json`（真实流程定义）、`workflowSpecification.json`（流程引擎规范）。

**已补**（commit `cdb70db3`）：`FlowEngineImplTest` 5 个守卫测试——createInstance/submitOpt 的入口校验（参数缺失、上下文缺失、topUnit 与流程定义租户一致性 = 不变式 2 入口）。工作流测试总数 **34**。

**未补**：submitOpt 核心执行逻辑（路由/人员/节点/状态转换，不变式 3/4）的测试——core 模块搭 DB 集成测试受阻。

## 3.4 / 3.5 / 3.6 评估（高风险，需完整集成测试）

3.4/3.5 动 `FlowEngineImpl`（2190 行）核心执行逻辑，当前只有入口守卫测试，**核心逻辑无测试保护**，盲目重构风险极高。

| 步骤 | 内容 | 风险 |
| --- | --- | --- |
| **3.4** | 抽 Routing / AssigneeResolver / NodeFactory | **高**（核心逻辑无测试） |
| **3.5** | 迁移 Execution，FlowEngine 作 Facade | **高**（createInstance/submitOpt 核心） |
| **3.6** | FlowScriptRunTime 注册表 + 5.15 | 中（脚本行为改动） |
| ViewProjection | viewFlowInstance 流程图 | 中高 |

**建议**（待用户决策测试策略）：
- **方案 A（推荐）**：在主应用模块 `locode-background-apis` 搭 H2/Testcontainers 集成测试（那里有完整 Spring 上下文），测 submitOpt/createInstance 核心逻辑（不变式 3/4），再做 3.4/3.5。
- **方案 B**：接受风险，谨慎做 3.4/3.5（核心无测试，不推荐）。
- 3.6（脚本）相对独立，可单独做。

**本次停在守卫测试**：Manager 层拆分（3.1/3.2/3.3）圆满完成；Engine 层（3.4/3.5）核心逻辑需完整集成测试保护，core 模块受阻，建议转主应用模块。


---

## 3.4 引擎纯策略拆分（进行中）

按方案 [`phase3-4-5-engine-refactor-plan.md`](./phase3-4-5-engine-refactor-plan.md) §3 渐进式推进：路由 → 人员 → 节点 → Execution，每步跑集成测试（createInstance/submitOpt + 不变式 3/4）验证行为不变。安全前提已具备（core Mockito 守卫 + background-apis H2 集成测试 6/6）。

### 3.4-1 FlowRoutingService（纯路由出口选择）✅

抽 `selectNextNodeByNodeId` + `selectOptNodeTransition` 两个零跨域依赖的纯方法到 `FlowRoutingService`。

- **新建**：`FlowRoutingService` + `FlowRoutingServiceImpl`（注入 flowTransitionDao/nodeInfoDao/messageSource；selectOptNodeTransition 的 i18n 用自带私有 getI18nMessage）
- **FlowEngineImpl**：注入 flowRoutingService，删 2 private 方法，5 处调用点改委派（selectOptNodeTransition ×4：submitToNextRouterNode 内 3 处 + submitOptInside 1 处；selectNextNodeByNodeId ×1：viewNextNodeOperator）
- **关键决策（方案1）**：`selectTransitions` 因依赖人员上下文 `createCalcUserUnitContext`（路由↔人员耦合点），留到 3.4-2 AssigneeResolver 抽出后补进 FlowRoutingService，避免引入回调过渡形态
- **getI18nMessage**：仍被 FlowEngineImpl 19 处使用，保留原类不删；FlowRoutingServiceImpl 自带一份（messageSource 一行包装）
- **验证**：core install BUILD SUCCESS + background-apis `*IntegrationTest` 6/6 通过

### 3.4-2 FlowAssigneeResolver + 补 selectTransitions ✅

抽人员/机构解析到 `FlowAssigneeResolver`，并把 `selectTransitions` 补入 `FlowRoutingService`（收口 3.4-1 留下的路由↔人员耦合点）。

- **新建**：`FlowAssigneeResolver` + `FlowAssigneeResolverImpl`（注入 roleFormulaDao/roleRelegateDao/flowInstanceDao；迁入 createCalcUserUnitContext + calcNodeUnitAndOperator 2 重载 + checkTaskGrantor）
- **FlowRoutingService**：补入 `selectTransitions`（分支/并行条件计算），注入 flowAssigneeResolver 调 createCalcUserUnitContext（原 extendFuncMap 回调改指向 resolver，不再依赖 FlowEngineImpl）
- **FlowEngineImpl**：注入 flowAssigneeResolver，删 5 个 private 方法（createCalcUserUnitContext / calcNodeUnitAndOperator ×2 / checkTaskGrantor / selectTransitions），7 处调用点改委派（selectTransitions×2→flowRoutingService；calcNodeUnitAndOperator×3 + createCalcUserUnitContext×1 + checkTaskGrantor×1→flowAssigneeResolver）
- **验证**：core install OK + 集成测试 6/6 通过（行为不变）

**3.4 阶段性完成**：Routing（selectNextNodeByNodeId/selectOptNodeTransition/selectTransitions）+ AssigneeResolver（人员上下文/节点操作人计算/任务授权）两个纯策略已全部抽出，无副作用、无循环依赖。原计划 NodeFactory（submitToNextNode/submitToNextOptNode/submitToNextRouterNode）经分析与 Execution（submitOptInside/createInstanceInside）双向递归调用形成强连通分量，已并入 3.5 一并迁移（避免循环依赖/回调 hack）。

---

## 3.5 Execution 拆分（进行中）

目标：把 FlowEngineImpl 的流转执行核心迁到 `FlowExecutionService`，FlowEngine 作 Facade。强连通分量（submitOptInside / createInstanceInside / submitToNextNode 系列）必须一并迁移；closeNodeInstanceInside + endFlowInstance 独立可先迁。

### 3.5-1 FlowExecutionService（close+end 独立关闭）✅

先迁独立、无副作用外溢的节点/流程关闭逻辑，建立 FlowExecutionService 框架。

- **新建**：`FlowExecutionService` + `FlowExecutionServiceImpl`（注入 flowInstanceDao/nodeInstanceDao/workCalendarManager；迁入 closeNodeInstanceInside + endFlowInstance）
- **FlowEngineImpl**：注入 flowExecutionService，删 2 private 方法，3 处调用点改委派（closeNodeInstanceInside×2：submitToNextRouterNode/submitToNextOptNode 内；endFlowInstance×1：submitToNextNode 内）
- **验证**：core install OK + 集成测试 6/6 通过

### 3.5-2 流转核心迁入 FlowExecutionService ✅

把提交流转强连通分量（submitOptInside / createInstanceInside / submitToNextNode / submitToNextRouterNode / submitToNextOptNode + saveValueAndRoleInOptions helper）一并迁入 FlowExecutionService——它们递归互调，同 Service 内调用无循环依赖。FlowEngineImpl 的 createInstance / submitOpt 改 Facade 委派。

- **FlowExecutionService**：接口扩展 6 方法 + Impl 迁入方法体（路由委托 flowRoutingService、人员委托 flowAssigneeResolver、关闭用本类 close+end）
- **FlowEngineImpl**：删 7 private 方法，2 处 public 入口（createInstance/submitOpt）改委派；清理 11 unused import + 7 unused field（roleRelegateDao/roleFormulaDao/flowStageDefineDao/notificationCenter/flowEventManager/flowScriptRunTime/callDdeApi）
- **瘦身**：FlowEngineImpl 2249 → 1177 行（净减 1072 行），现为 Facade（保留流程运维类 public 方法：rollBackNode / forceCommit / reStartFlow / resetFlowToThisNode / reclaimNode / createPrepNodeInst 等 + 查询入口，均未调已迁核心，独立）
- **验证**：core install OK + 集成测试 6/6 通过（createInstance/submitOpt + 不变式 3/4 行为不变）

**3.5 阶段完成**：FlowEngineImpl 流转执行核心已全部迁入 FlowExecutionService。Engine 层拆分（3.4 Routing+AssigneeResolver 纯策略、3.5 Execution 核心）完成。FlowEngine 接口 + Controller/DDE 入口全程未变。

### 3.1-viewFlowInstance 拆 FlowViewProjectionService ✅

补 3.1 推迟的 viewFlowInstance（195 行无状态只读流程图投影：节点/流转线状态计算）到 FlowViewProjectionService。

- **新建**：`FlowViewProjectionService` + `FlowViewProjectionServiceImpl`（注入 flowInstanceDao/flowInfoDao）
- **FlowInstManagerImpl**：注入 flowViewProjectionService，viewFlowInstance 改 Facade 委派，删 195 行实现（1352 → 1161 行）
- **验证**：core install OK + 集成测试 6/6 通过

### 3.6 FlowScriptRunTime 函数注册表 —— 重新评估，暂缓

经重新评估，3.6 不是 Phase 3 的必做项：

- FlowScriptRunTime 的 10 个脚本函数是**编译期固定**的（switch 分派），不像 DDE 组件那样动态扩展，注册表的核心价值（可扩展性）不适用。
- 5.15 错误语义（null→异常）是行为变化，且集成测试刻意绕开脚本路径（optType=DYNAMIC/roleType=GW），**无测试保护**。
- 结论：3.6 作为独立阶段后续单独重构，届时先补脚本函数测试网再决定是否上注册表 + 严格错误语义。

**Phase 3 完成（除 3.6）**：3.0 测试网 + 3.1（Query/Stats/ViewProjection）+ 3.2（上下文）+ 3.3（任务）+ 3.4（Routing/AssigneeResolver）+ 3.5（Execution）。FlowEngineImpl 2249→1177 行、FlowInstManagerImpl 1504→1161 行，均瘦身为 Facade。Controller/DDE 入口全程未变。3.6 脚本引擎重构暂缓（独立阶段）。

---

## Phase 3 后续概览（路线图）

- **3.4** 抽引擎纯策略：Routing / AssigneeResolver / NodeFactory（高风险，需测试兜底）
- **3.5** 迁移 Execution 命令，`FlowEngine` 作 Facade
- **3.6** FlowScriptRunTime 函数注册表 + 5.15 脚本错误语义收尾
- ViewProjection（`viewFlowInstance`）随 3.4/3.5 一并拆
