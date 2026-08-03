# Phase 5 进展日志（调用审计和删除冗余）

> 路线图见 [`phase3-6-refactoring-roadmap.md`](./phase3-6-refactoring-roadmap.md) §5；候选矩阵见 [`workflow-engine-code-review-and-refactoring-plan.md`](./workflow-engine-code-review-and-refactoring-plan.md) §8。
>
> 统一约定：每个候选先做 Java backend + 前端 locode-www + DDE 全仓调用审计 → 确认无引用（或迁移调用方）→ 删除 → install core + core 单测 + background-apis 集成回归 → commit。顺序：先删内部重复 → 再删 Service Facade → 最后 REST/DDE 公共入口。

## 候选可删除性分层（全仓调用审计结论）

| 层 | 候选 | 结论 |
| --- | --- | --- |
| **P0** | 纯死代码（零 REST/前端/DDE 调用） | 可直接删 |
| **P1** | 前端零调用，但 REST 端点可能对外 | 需产品确认是否对外开放 API 后再删 |
| **P2** | 需先迁移调用方（Controller/DDE 改用新 Service） | 迁移后删 Facade |
| 不可删 | 有外部调用或语义不同 | 保留 |

详见 §8 矩阵 11 候选；审计反射/`@Lookup`/Spring bean 名字符串/脚本引用全仓零命中（DDE BizOperation bean 名仅文档，optType/taskType 字符串是低代码编排器合约枚举，不动）。

## P0 已删除 ✅

7 个零外部调用的死代码方法，跨 9 文件（接口签名 + Impl + 子 Service）：

1. `FlowInstanceDao.countFlowInstances` —— 无租户、被 `statFlowInstances`(带 topUnit+groupBy) 完全覆盖。
2. `assignFlowWorkTeam` 3-arg（无 runToken）—— FlowInstManager + FlowTeamService + 各 Impl（4-arg 带 runToken 版保留）。
3. `assignFlowWorkTeamByNode` —— 同上链。
4. `updateFlowInstanceTeamAndVar` —— FlowInstManager + Impl。
5. `updateFlowWorkTeam(FlowWorkTeam)` —— FlowInstManager + FlowTeamService + 各 Impl。
6. `assignFlowOrganize` 4-arg 单+desc —— FlowInstManager + FlowOrganizeService + 各 Impl（批+desc 版保留，FlowScriptRunTime 用）。
7. `moveUserTaskTo(topUnit,…)` —— FlowTaskManager + FlowTaskTransferService + 各 Impl（Map 版/TaskMove 版保留，DDE/前端用）。

### 顺手修：FlowInstManagerImplTest（Phase 4 项3 测试债）

项3 把 cleanup 抽到 `FlowInstanceCleanupService` 时删了 FlowInstManagerImpl 的 `flowEventDao/flowWarningDao` 字段，但 `FlowInstManagerImplTest.setUp` 未更新，自 a6e994ce 起该测试即坏（core 单测验证流程未覆盖，此前未发现）。本次重写为 Facade 委派验证（参数校验 + cleanupFlowInstance 委派 + 批量逐项委派）。

### 验证

core workflow 单测 33/33（含修复后的 FlowInstManagerImplTest 4/4）+ background-apis 集成 17/17（无回归）。

## P1 本次不做（Controller/REST 端点保留）

- 四个 `list*ForMap` 全链（FE 包装方法 + REST + Facade + Impl + 接口签名）
- `ViewFlowManager.statNodeInstance` 全链（REST `/flow/view/nodeStats` + Facade + Impl）
- `/moveUserTaskTo`、`/moveUserTaskToByApp` 端点 + `moveUserTaskToByApp` Facade/Transfer
- 4 个委托查询 REST 端点（`/flow/task/grantorTasks` 等，service 方法 DDE 仍用、保留）
- 6 个 organize REST 端点（service 方法 DDE/脚本仍用、保留）

→ **本次一律保留**：用户明确前端未全部开发完成，Controller 中的接口即使前端没调用也保留，Controller 代码删除后面单独进行。因此被 Controller 调用的 Facade/Service 方法也全部保留（含上述 REST 端点 + 其 Facade）。

## P2 本次不做（涉及改 Controller 注入，推迟）

Query/Stats/View Facade 的删除需先把 Controller/DDE Operation 改为注入新 Service——涉及**改 Controller**，按"Controller 本次不动"原则推迟。

- FlowInstManager 5 个 Query/Stats/View Facade（`listFlowInstance`/`listFlowNodeInstances`/`statFlowInstances`/`statFlowNodeInstances`/`viewFlowInstance`）：Controller（FlowManagerController）和 5 个 DDE BizOperation（FlowQuery/Stats/TaskManager/ViewFlow Operation）仍走 Facade，需改为直接注入 FlowQueryService/FlowStatsService/FlowViewProjectionService。
- `listFlowInstDetailed`：Impl 仍有 50 行业务拼装逻辑（非纯委派），需先把逻辑搬到 FlowQueryService 或新 service 再删 Facade。

## 不可删（已核实）

- 候选6 委托查询 service 方法（DDE BizOperation 仍用，taskType=grantor/staticGrantor/relegate 是编排器合约）
- 候选8 状态方法对（suspend/activate/stop vs updateFlowState；suspendNode/activizeNode vs updateNodeState）：前端 + DDE optType 仍用，且受控转换 vs 强制设置 guard 语义不同，Phase 6 文档说明差异

## Facade 直接调用迁移（2026-07-28）

根据 `facade-removal-and-direct-service-call-plan.md` 开始执行阶段 B/C，在保持 REST 与 DDE
外部契约不变的前提下，先删除无业务逻辑的转发层。

### 阶段 B：`FlowTaskManager` ✅

- `FlowTaskController` 改为直接注入 `FlowTaskQueryService`、`FlowTaskDelegationService`、
  `FlowTaskTransferService`；所有 `/flow/task` URL 和响应保持不变。
- `TaskListOperation` 改用 `FlowTaskQueryService`。
- `TaskManagerOperation` 按查询、委托、迁移分别注入目标服务。
- `FlowViewServiceImpl` 改用 `FlowTaskQueryService`。
- 删除 `FlowTaskManager` 与 `FlowTaskManagerImpl`；全仓运行时代码不再引用该类型。

### 阶段 C：`FlowInstManager` 纯委派方法 ✅

- 删除实例/节点 Query、Stats、ViewProjection 的 5 个转发方法。
- 删除 Variable、Team、Organize、Timer 的 25 个转发方法。
- Controller/DDE 直接注入对应能力服务，外部接口不变。
- `FlowExecutionServiceImpl`、`FlowScriptRunTimeImpl`、`FlowEngineImpl`、`FlowOptUtils` 不再通过
  `FlowInstManager` 访问上下文服务；`FlowOptUtils.createVariableTranslate` 改接收组织和工作组服务。
- 为直接调用的 Variable/Organize/Timer 服务补回原 Manager 类级事务边界；Query/Stats/ViewProjection
  使用只读事务。

### 验证

- `mvn -o -pl locode-platform-core test`：258/258 通过；
- `mvn -o -f locode-background-apis/pom.xml test`：17/17 通过（需本机 Redis，已在沙箱外运行）；
- 阶段 C 后剩余 `FlowInstManager` 调用均属于状态、删除、日志、版本迁移、节点数据组装或任务指定
  等真实业务，未按纯转发删除。

### 阶段 D（第一批）：Runtime Query / State ✅

- 新建 `FlowRuntimeQueryService`，承接按 ID 读取流程/节点/阶段、节点创建候选、节点列表字段补全、
  活动节点和阶段列表；原 `FlowEngine`/`FlowInstManager` 对应方法不再保留。
- `FlowOptAuthUtil` 改为依赖 `FlowRuntimeQueryService`，Web 授权行为保持不变。
- Controller 与 DDE Operation 的实体读取改为直接使用 Runtime Query Service。
- 新建 `FlowStateService`，迁移流程/节点暂停、恢复、终止和强制状态修改；Controller/DDE 的外部接口不变。
- 为 Runtime Query 和 State 增加单元测试；阶段 D 第一批后 core 工作流测试 264/264 通过。

### 阶段 D（第二批）：节点维护、日志与实例查询 ✅

- 新建 `FlowNodeMaintenanceService`，承接节点/阶段期限、机构和角色属性、并行分支游离及任务指定；
  `FlowManagerController`、`FlowDispatchOperation` 改为直接注入该服务。
- 新建 `FlowLogQueryService`，承接节点、流程和用户操作日志查询；日志过滤条件、分页回写和空结果行为保持不变。
- 扩展 `FlowQueryService`，承接 `listFlowInstDetailed` 的机构/工作组字段补全以及节点实例分页查询；
  原有 `flowInstIds` 拆分、字典转换和重复角色值拼接逻辑保持不变。
- 扩展 `FlowInstanceMaintenanceService`，承接流程业务信息、所属机构和期限维护；新增
  `FlowVersionMigrationService` 承接在办流程版本迁移及节点映射校验。
- Controller 和 DDE 的 URL、方法签名、操作名、租户守卫及返回结构未改变；`FlowInstManager` 已无运行时调用，
  接口和实现删除。

### 最新验证

- `mvn -o -f locode-platform-core/pom.xml test`：264/264 通过。
- core 重新编译成功；background-apis 测试可启动 Spring 上下文，完整集成执行仍依赖本机 Redis。

### 阶段 E（入口瘦身第一批） ✅

- 将 `updateNodeInstanceParam`、`lockNodeTask`、`updateFlowInstParentNode` 从 `FlowEngine` 移到节点/实例维护服务，
  `FlowEngineController` 的 URL、请求字段和响应保持不变。
- 这些入口不再经过 Engine 的 DAO 中转；`disableOtherBranchNodes`、回退/回收、前置节点创建等仍保留在
  `FlowEngine`，因为包含分支状态、节点生成或流转规则，不能按纯 Facade 删除。
- `FlowEngine.createInstance/submitOpt` 仍保留上下文租户强制派生和执行前置校验，未改为直接调用内部方法。
- 迁移后 core 264/264 测试继续通过。
