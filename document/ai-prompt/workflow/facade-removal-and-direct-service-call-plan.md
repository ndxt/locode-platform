# 工作流 Facade 清理与直接调用具体服务方案

> 编写日期：2026-07-28  
> 适用基线：Phase 3、Phase 4、Phase 5 已记录的当前工作区  
> 状态：**方案待确认，本文只记录分析和实施计划，不直接修改 Java 代码**

## 1. 结论先行

结论是：**在调用方已经完成迁移、并且保留事务与租户守卫的前提下，让 Controller 和 DDE
Operation 直接依赖对应的能力服务是更简洁的结构；但不能把 `FlowEngine`、`FlowInstManager`
整体一次性删除。**

当前 Facade 已经完成了 Phase 3 的“先拆实现、保持入口不变”目标，但继续让所有调用方经过旧
Manager，会产生一层没有业务价值的转发：

```text
Controller/DDE -> FlowInstManager/FlowTaskManager -> Query/Context/Task Service -> DAO
```

这层转发会带来以下实际成本：

- 读代码时要在两个接口和一个实现之间跳转；
- 旧 Manager 的类级 `@Transactional` 可能掩盖真正的事务边界；
- Controller、DDE 和内部 Service 的依赖方向不清晰，容易继续把新能力加回旧 Manager；
- 测试需要额外 mock 一个没有业务逻辑的 Facade；
- 旧接口被所有调用方引用，导致拆出的服务无法真正成为模块边界。

但是，以下两类代码不能按“中转”处理：

1. **仍包含业务规则、事务、状态转换、租户校验或数据组装的代码**，例如
   `FlowInstManagerImpl.stopInstance`、`updateFlowState`、`deleteFlowInstById`、
   `upgradeFlowVersion`、`listFlowInstDetailed`；
2. **外部调用前的执行上下文适配代码**，例如 `FlowEngineImpl.createInstance` 和
   `submitOpt` 中从 `WorkflowExecutionContext` 强制派生 `topUnit`、操作人、Locale 和登录信息，
   并校验流程定义租户的逻辑。

因此本方案的目标不是“把旧类名全部替换成新类名”，而是：

- 先删除确认无业务价值的 Facade 方法和接口；
- 将仍有业务价值的旧方法迁移到明确的能力服务；
- 迁移完成后再删除旧服务类型；
- REST URL、HTTP 方法、请求 DTO、响应 JSON、DDE Operation bean 名称、组件参数和返回结果全部不变。

Controller/DDE 的“接口不变”指外部契约不变，不意味着 Controller/DDE 内部必须继续注入旧 Service。

## 2. 复核范围与当前事实

本方案复核了以下文档和代码：

- `workflow-engine-code-review-and-refactoring-plan.md`；
- `phase2-contract-unification-redo-plan.md`；
- `phase3-4-5-engine-refactor-plan.md`；
- `phase3-6-refactoring-roadmap.md`；
- `phase3-progress.md`、`phase4-progress.md`、`phase5-progress.md`；
- `locode-platform-core/src/main/java/net/locode/platform/workflow/service` 及其 `impl`；
- 工作流 Controller 和 `dde/engine/bizopt/workflow` Operation；
- `FlowScriptRunTimeImpl`、`FlowOptUtils`、`FlowViewServiceImpl` 等仍引用旧 Service 的内部代码。

当前文件规模（以工作区代码为准）大致为：

| 类型 | 当前规模 | 当前性质 |
| --- | ---: | --- |
| `FlowEngineImpl` | 约 1,159 行 | 部分执行 Facade + 节点维护/预判/查询/回退等真实业务 |
| `FlowInstManagerImpl` | 约 1,086 行 | 约 30 个纯委派方法 + 状态/删除/日志/迁移等真实业务 |
| `FlowTaskManagerImpl` | 约 169 行 | 几乎全部是纯委派 |
| `FlowExecutionServiceImpl` | 执行核心 | 已承接创建/提交流转强连通分量 |
| `FlowQuery/Stats/ViewProjectionService` | 查询、统计、流程图投影 | 已具备直接承接调用方的接口 |
| `FlowVariable/Team/Organize/TimerService` | 上下文和计时 | 已具备直接承接调用方的接口 |
| `FlowTaskQuery/Delegation/TransferService` | 任务查询、委托、迁移 | 已具备直接承接调用方的接口 |

### 2.1 `FlowTaskManager`：可以优先删除

`FlowTaskManagerImpl` 的全部方法都是如下形式的转发：

```java
return flowTaskQueryService.listUserAllTask(...);
flowTaskDelegationService.saveRelegate(...);
return flowTaskTransferService.moveUserTaskTo(...);
```

它没有自己的查询规则、租户守卫、事务组合或结果转换。当前调用者包括：

- `FlowTaskController`；
- `TaskListOperation`；
- `TaskManagerOperation`；
- `FlowViewServiceImpl`；
- `FlowScriptRunTimeImpl` 不直接使用 `FlowTaskManager`，无需为它保留该接口。

迁移上述调用者到 `FlowTaskQueryService`、`FlowTaskDelegationService`、
`FlowTaskTransferService` 后，可以删除 `FlowTaskManager` 接口和 `FlowTaskManagerImpl`。

### 2.2 `FlowInstManager`：只删除纯委派部分

当前可以确认是纯委派的能力如下：

| 能力 | 方法数量 | 目标服务 |
| --- | ---: | --- |
| 实例/节点列表 | 2 | `FlowQueryService` |
| 实例/节点统计 | 2 | `FlowStatsService` |
| 流程图投影 | 1 | `FlowViewProjectionService` |
| 流程变量读写删 | 7 | `FlowVariableService` |
| 工作组分配、删除、查看 | 5 | `FlowTeamService` |
| 流程机构分配、删除、查看 | 7 | `FlowOrganizeService` |
| 计时暂停、恢复、暂停列表 | 6 | `FlowTimerService` |
| **合计** | **30** | — |

这些方法在 `FlowInstManagerImpl` 中没有额外逻辑，直接删除不会减少业务能力，只会减少一层转发。

以下方法目前不能删除或简单改成转发：

- `stopInstance`、`suspendInstance`、`activateInstance`、`updateFlowState`、
  `suspendNodeInstance`、`activizeNodeInstance`、`updateNodeState`：状态转换和联动规则；
- `deleteFlowInstById`、`deleteFlowInstByIds`：删除授权、事务和级联清理；
- `upgradeFlowVersion`：版本检查、迁移 SQL 和事务；
- `listFlowInstDetailed`：关联数据查询和结果组装；
- `updateFlowInstModuleInfoAndUser`、`updateFlowInstUnit`、`updateNodeInstUnit`、
  `updateNodeRoleInfo`、各期限修改方法、分支管理和节点任务分配：写入、计时或审计逻辑；
- `listFlowInstNodes`：除 DAO 查询外还补充节点名称和 `optParamsJson`；
- 日志列表方法：目前仍有直接查询和租户参数语义，需先定义日志查询边界。

所以 Phase 5 中“Query/Stats/View Facade 需迁移 Controller/DDE 后再删”的判断是正确的；
本方案把变量、团队、机构和 Timer 也纳入同一清理批次，避免删掉一部分转发后仍通过
`FlowInstManager` 保留另一部分转发。

### 2.3 `FlowEngine`：不是全类 Facade

`FlowEngineImpl` 的 `createInstance`、`submitOpt` 虽然最终调用 `FlowExecutionService`，
但自身仍负责：

- 校验 options/context 是否为空；
- 从可信上下文强制覆盖 `topUnit`；
- 注入操作人、Locale 和登录信息；
- 加载流程定义并校验定义租户；
- 判断重复流程实例；
- 构造变量翻译上下文。

这不是无意义的转发，直接让 Controller/DDE 调用 `createInstanceInside` 或
`submitOptInside` 会绕过边界守卫。正确做法是将这些入口守卫迁入一个公开的
`FlowExecutionService.createInstance(options, context)` / `submitOpt(options, context)`，
再删除 `FlowEngine` 对应方法，而不是让调用方使用 `*Inside` 内部方法。

此外，`FlowEngineImpl` 仍直接实现回退、撤回、强制提交、节点创建、分支关闭、下一节点预判、
流程/节点查询和预警查询。这些都必须先迁移到具体能力服务，不能仅凭“它注入了
`FlowExecutionService`”就删除整个 `FlowEngine`。

## 3. 目标职责划分

### 3.1 目标调用关系

```text
REST Controller / DDE Operation
            │
            ├── FlowExecutionService       创建、提交、回退、撤回等执行命令
            ├── FlowQueryService           实例/节点条件查询
            ├── FlowStatsService            实例/节点统计
            ├── FlowViewProjectionService  流程图状态投影
            ├── FlowStateService            流程/节点状态管理（新增或由现有管理实现迁入）
            ├── FlowMaintenanceService     删除、版本迁移、调试节点、属性维护
            ├── FlowRuntimeQueryService     按 ID 加载实例/节点/阶段及授权所需实体（新增）
            ├── FlowWarningQueryService     预警查询（可作为 RuntimeQuery 的独立服务）
            ├── FlowVariableService         流程/节点变量
            ├── FlowTeamService             工作组
            ├── FlowOrganizeService         流程机构
            ├── FlowTimerService            计时器
            ├── FlowTaskQueryService        待办、已办、操作人
            ├── FlowTaskDelegationService   委托
            └── FlowTaskTransferService     任务迁移
            │
            ▼
        DAO / 外部通知 / DDE API
```

`FlowRuntimeQueryService` 的目的不是再建一个万能 Manager，而是收拢目前散落在
`FlowEngine`、`FlowOptAuthUtil` 和多个 DDE Operation 中的“按 ID 加载并做归属校验前的实体读取”。
它只提供窄接口，例如：

```java
FlowInstance getFlowInstById(String flowInstId);
NodeInstance getNodeInstById(String nodeInstId);
FlowStage getFlowStageByNodeInstId(String nodeInstId);
```

按节点查流程的租户守卫仍由 `WorkflowDdeTenantGuard` 或 Web 授权适配层完成，不把权限判断
复制进每个 Query 方法。

### 3.2 事务和租户边界

直接调用具体服务不能只是替换字段名，必须同步核对：

1. 旧 `FlowInstManagerImpl` 的类级 `@Transactional` 是否曾覆盖调用链；迁移后把事务放到真正的
   命令服务方法上；
2. `FlowTaskManagerImpl` 方法级 `@Transactional` 与目标 Delegation/Transfer 服务的事务是否一致；
3. `topUnit`、`applicationId` 等可信归属字段仍由 Controller 的授权结果或
   `WorkflowExecutionContext`/`DataOptContext` 派生，不能因直接调用而重新信任请求 Map；
4. DDE Operation 仍只做契约适配和业务角色入口，不能复制 Web `FlowOptAuthUtil` 的权限规则；
5. Service/DAO 仍是状态、租户和数据完整性的最后边界。

## 4. 调用方迁移矩阵

以下迁移只改变内部注入和调用对象，外部接口不变。

### 4.1 Controller

| 调用方 | 当前旧服务调用 | 迁移目标 | 备注 |
| --- | --- | --- | --- |
| `FlowEngineController` | `FlowInstManager` 的变量、工作组、机构方法 | `FlowVariableService`、`FlowTeamService`、`FlowOrganizeService` | REST URL、请求体和响应不变；`FlowEngine` 暂留用于执行、实体授权和维护入口 |
| `FlowManagerController` | Query/Projection/Timer 方法 | `FlowQueryService`、`FlowViewProjectionService`、`FlowTimerService` | 状态、删除、详细列表、版本迁移先留在管理服务，待后续迁移 |
| `FlowTaskController` | `FlowTaskManager` 全部方法 | Query/Delegation/Transfer 三个服务 | Controller 的 19 个端点全部保留 |
| `FlowViewController` | `FlowEngine` 仅用于实体授权读取 | `FlowRuntimeQueryService` | `FlowViewService` 继续负责节点视图和统计投影 |
| `FlowOptAuthUtil` | 参数类型为 `FlowEngine` | 改为 `FlowRuntimeQueryService` 或窄的 `FlowEntityReader` | 这是内部辅助方法签名变化，不改变任何 REST 契约 |

`FlowManagerController` 中 `listFlowInstDetailed`、状态、删除、版本迁移等调用不能在本批次
机械替换为 Query Service，因为它们仍包含命令逻辑；这些方法应在 `FlowMaintenanceService`
和 `FlowStateService` 完成后再迁移。

### 4.2 DDE Operation

| Operation | 当前调用 | 迁移目标 |
| --- | --- | --- |
| `CreateFlowOperation` | `FlowEngine.createInstance` | `FlowExecutionService.createInstance(options, context)` |
| `SubmitFlowOperation` | `FlowEngine` 加载实体、提交 | `FlowRuntimeQueryService` + `FlowExecutionService.submitOpt(options, context)` |
| `FlowQueryOperation` | `FlowInstManager.listFlowInstance/listFlowNodeInstances` | `FlowQueryService` |
| `FlowStatsOperation` | `FlowInstManager.statFlowInstances/statFlowNodeInstances` | `FlowStatsService` |
| `ViewFlowOperation` | `FlowEngine` 加载实例；`FlowInstManager.listFlowInstNodes` | `FlowRuntimeQueryService` + 后续 `FlowView/RuntimeQueryService`（节点列表有数据补全逻辑） |
| `TaskListOperation` | `FlowTaskManager` 任务查询；`FlowEngine` 加载实体 | `FlowTaskQueryService` + `FlowRuntimeQueryService` |
| `TaskManagerOperation` | Manager 查询实例、委托和任务迁移 | `FlowQueryService` + `FlowTaskDelegationService` + `FlowTaskTransferService` |
| `FlowRuntimeOperation` | Manager 变量、工作组、机构；Engine 加载实例 | `FlowVariableService` + `FlowTeamService` + `FlowOrganizeService` + `FlowRuntimeQueryService` |
| `FlowStatusOperation` | Manager 状态/删除；Engine 加载实体 | 先迁 `FlowRuntimeQueryService`，状态和删除待 `FlowState/MaintenanceService` |
| `FlowDispatchOperation` | Engine 执行/调试；Manager 指定任务 | 执行/维护服务 + `FlowRuntimeQueryService` + `FlowTask` 能力服务 |
| `FlowScriptOperation` | Engine 加载实体；Manager 脚本上下文能力 | `FlowRuntimeQueryService`，脚本能力直接注入 Context Service |

DDE Operation 的类名、注册基类、Operation 类型、参数名、结果结构和业务角色权限机制均不改。

### 4.3 内部代码

必须同步迁移以下非 Controller/DDE 调用，否则旧接口无法删除：

- `FlowExecutionServiceImpl`：直接注入 `FlowVariableService`、`FlowTeamService`、
  `FlowOrganizeService`，不再通过 `FlowInstManager` 写入运行时上下文；
- `FlowEngineImpl` 的变量删除调用：改用 `FlowVariableService`；
- `FlowScriptRunTimeImpl`：直接注入变量、工作组、机构服务；
- `FlowViewServiceImpl`：直接注入 `FlowTaskQueryService`；
- `FlowOptUtils.createVariableTranslate`：不能继续接收 `FlowInstManager`。改为接收
  `FlowOrganizeService` 和 `FlowTeamService`，或定义一个仅包含
  `viewFlowOrganize/viewFlowWorkTeam` 的窄 `FlowContextReader`，禁止重新定义万能 Facade；
- `FlowTimedTaskImpl`：继续使用公开的执行服务入口，并保持显式 system `WorkflowExecutionContext`。

## 5. 分阶段实施步骤

每一阶段都先迁移调用方，再删除旧接口/实现；不采用“先删除再让编译器逐个提示”的方式。

### 阶段 A：建立清理基线和行为保护

1. 记录当前 REST 路由、DDE Operation 注册名、参数/结果 fixture；不修改 Controller 方法签名。
2. 完成 Java、`locode-www`、DDE fixture、脚本、配置、Spring bean 名和反射引用搜索。
3. 为每个迁移组补最小测试：
   - Task Query/Delegation/Transfer 的委托、租户和迁移计数；
   - Query/Stats/View 的租户、分页和空结果；
   - Variable/Team/Organize/Timer 的成功和异常路径；
   - `FlowExecutionService` 创建/提交上下文租户守卫。
4. 保存当前全量编译和工作流集成测试基线。

验收：没有未解释的外部引用；测试可以区分“调用方适配错误”和“目标服务业务错误”。

### 阶段 B：删除 `FlowTaskManager`

1. `FlowTaskController` 分别注入三类 Task Service；保留全部 19 个 REST 端点。
2. `TaskListOperation` 使用 `FlowTaskQueryService`；`TaskManagerOperation` 按查询、委托、迁移拆开注入。
3. `FlowViewServiceImpl` 改注入 `FlowTaskQueryService`。
4. 删除 `FlowTaskManager` 接口、`FlowTaskManagerImpl` 和仅为该 Facade 存在的 imports。
5. 检查事务：迁移和委托仍由目标 Service 的事务方法承载。

验收：全仓 Java 代码不再引用 `FlowTaskManager`；DDE 合同测试、Controller 编译、工作流回归测试通过。

### 阶段 C：删除 `FlowInstManager` 的纯委派方法

1. `FlowManagerController` 的实例列表、流程图投影和计时入口切换到目标服务。
2. `FlowEngineController` 的变量、工作组、机构入口切换到目标服务。
3. `FlowQueryOperation`、`FlowStatsOperation`、`ViewFlowOperation`、`FlowRuntimeOperation`、
   `TaskManagerOperation`、`FlowScriptOperation` 按矩阵切换。
4. 先改 `FlowExecutionServiceImpl`、`FlowScriptRunTimeImpl`、`FlowOptUtils` 的内部依赖，
   消除对 `FlowInstManager` 的隐式依赖和循环依赖。
5. 从 `FlowInstManager` 接口和实现中删除 30 个纯委派方法；删除对应字段和 imports。

验收：`FlowInstManager` 不再包含 Query/Stats/View/Variable/Team/Organize/Timer 的转发方法；
仍保留的方法每一个都有业务实现或明确的管理边界。

### 阶段 D：把 `FlowInstManager` 的剩余能力归位

按风险从低到高拆分：

1. 新建或扩展 `FlowRuntimeQueryService`：实体按 ID 读取、阶段读取、节点列表基础读取；
2. 新建 `FlowStateService`：流程/节点状态转换和状态联动；
3. 新建 `FlowMaintenanceService`：删除级联、详细列表、版本迁移、属性维护、节点任务指定；
4. 保持 `FlowInstanceCleanupService` 作为删除策略实现，禁止把级联删除重新塞回 Manager；
5. Controller/DDE 按新服务迁移；
6. 当 `FlowInstManager` 只剩已迁移方法或零调用时，删除接口和实现。

特别注意：`listFlowInstDetailed` 不是纯查询转发，必须先把 50 行数据组装逻辑迁移并保留
按 `flowInstId` 分组的线性组装；状态方法不能用 `updateFlowState` 机械替代受控的
`suspend/activate/stop`，两者语义不同。

### 阶段 E：把 `FlowEngine` 的执行入口和查询/维护能力归位

1. 将 `FlowEngineImpl.createInstance/submitOpt` 的 context 派生、租户覆盖和定义归属校验
   迁入 `FlowExecutionService` 的公开方法。
2. `CreateFlowOperation`、`SubmitFlowOperation`、`FlowEngineController`、定时任务切换到
   `FlowExecutionService` 公开入口；禁止调用 `createInstanceInside/submitOptInside`。
3. 新建/扩展 `FlowRuntimeQueryService`，迁移 `getFlowInstById`、`getNodeInstById`、
   `getFlowStageByNodeInstId` 等授权和 DDE 高频读取方法。
4. 新建 `FlowPreviewService`，迁移 `viewNextNode/viewNextNodeOperator`。
5. 新建 `FlowNodeMaintenanceService` 或并入 `FlowMaintenanceService`，迁移游离节点、前置节点、
   多实例复制、分支关闭、锁定任务、父子流程属性等维护命令。
6. 新建/扩展 `FlowWarningQueryService`，迁移预警列表方法。
7. 迁移 `FlowOptAuthUtil` 到 `FlowRuntimeQueryService`，保留 Web 授权和操作日志行为。

验收：`FlowEngine` 中不再存在纯委派或只为旧入口存在的方法；剩余方法必须属于明确的
Execution/Preview/Maintenance/Runtime Query 边界。

### 阶段 F：删除旧服务类型和收尾

1. 全仓确认 `FlowEngine`、`FlowInstManager`、`FlowTaskManager` 在 Java、前端、DDE fixture、
   配置、反射和文档生成入口中无运行时引用。
2. 删除旧接口、实现、测试中的旧 mock；更新包内注释和文档中的“Facade”描述。
3. 清理重复的 `@Transactional`、旧 imports、旧方法注释和废弃 DTO 引用。
4. 执行 core 编译/安装、工作流单元测试、background-apis 集成测试和 DDE 合同测试。
5. 仅提交文档、代码和测试已经一致的阶段性变更，不保留无调用的兼容适配器。

## 6. 删除判定清单

某个旧方法或旧类型只有同时满足以下条件才能删除：

- Java 全仓无调用（包括测试、工具类、定时任务）；
- `locode-www` 现代前端、DDE fixture/contract、脚本和配置无引用；
- 无 Spring bean 名称、反射、`@Lookup` 或序列化注册引用；
- 替代服务的参数、返回值、异常和空值语义已覆盖；
- 租户覆盖、实体归属校验和状态不变式仍在 Service 边界；
- 原方法的事务边界已迁移到真正执行写入的服务；
- Controller/DDE 外部契约快照无变化；
- core 编译、工作流单测、background-apis 集成和 DDE 合同测试全部通过。

不能仅以 `rg` 查不到调用就删除：公开 REST URL、DDE Operation、Spring bean、前端未开发完成
但已声明的接口仍必须保留，直到调用方迁移和产品契约确认完成。

## 7. 风险、回滚与不做事项

### 7.1 主要风险

- 直接替换后丢失旧 Manager 类级事务；
- `FlowOptUtils`、`FlowExecutionServiceImpl` 的隐式循环依赖未拆干净；
- DDE 的实体归属校验被误当作 Web 权限而删除；
- `listFlowInstDetailed`、节点列表补全和委托查询的结果字段发生细微变化；
- 旧方法重载被误判为重复，实际对应不同的状态转换或迁移语义。

这些是 Facade 清理过程中的阻断式风险，不表示当前代码已经发生了对应故障。每项的处理方式如下。

#### 7.1.1 事务边界丢失

当前 `FlowInstManagerImpl` 有类级 `@Transactional`，`FlowTaskManagerImpl` 的委托和迁移入口也有
方法级事务。调用方改为直接注入新 Service 后，如果只改字段类型而没有迁移事务，可能出现：

- 删除流程时依赖表删了一部分，后续异常导致数据不完整；
- 任务迁移更新了部分节点后中途失败；
- 状态和节点状态没有在同一事务中提交；
- 委托保存成功但关联更新失败。

解决步骤：

1. 迁移前列出旧方法的类级/方法级 `@Transactional`、调用的 DAO 和外部副作用；
2. 将事务放到真正执行写操作的目标 Service 方法上，例如 `FlowStateService`、
   `FlowMaintenanceService`、`FlowTaskTransferService`、`FlowTaskDelegationService`；
3. Controller 和 DDE 不负责补事务；
4. 为删除、状态变更、任务迁移、委托和版本迁移增加“抛异常后全部回滚”的测试；
5. 检查 Service 内部自调用，必要时拆成可被 Spring 代理的公开事务方法，避免自调用绕过代理。

#### 7.1.2 隐式循环依赖

当前执行核心仍有如下旧依赖：

```text
FlowExecutionServiceImpl -> FlowInstManager
FlowOptUtils.createVariableTranslate(...) -> FlowInstManager
FlowEngineImpl -> FlowInstManager（变量删除等少量调用）
```

如果 Controller 改成直接调用新 Service，却保留这些内部依赖，可能得到新的循环依赖，或者
旧 Manager 看似删除了，实际仍被核心执行代码间接需要。

解决步骤：

1. `FlowExecutionServiceImpl` 直接注入 `FlowVariableService`、`FlowTeamService`、
   `FlowOrganizeService`；
2. `FlowEngineImpl` 的变量删除改为调用 `FlowVariableService`；
3. `FlowScriptRunTimeImpl` 直接注入变量、工作组和机构服务；
4. `FlowOptUtils.createVariableTranslate` 改为接收两个窄服务接口，或者接收只包含
   `viewFlowOrganize`/`viewFlowWorkTeam` 的 `FlowContextReader`；不能重新创建万能 Manager；
5. 编译后执行 Spring 容器启动检查，确认无循环依赖、无缺失 Bean。

#### 7.1.3 DDE 租户校验被误删

DDE 不使用 Web 的 `FlowOptAuthUtil`，但这不代表 DDE 可以不做租户隔离。DDE 的业务角色权限
只解决“谁可以调用 API”，不解决“API 是否访问了其他租户的数据”。直接替换 Service 时，
不能把 `WorkflowDdeTenantGuard` 一并删掉。

正确链路应保持为：

```text
DataOptContext.topUnit
        -> WorkflowExecutionContext / WorkflowDdeTenantGuard
        -> 加载 Flow、FlowInstance、NodeInstance
        -> 校验实体 topUnit/applicationId 一致
        -> 调用具体命令或查询 Service
```

解决步骤：

1. `CreateFlowOperation`、`SubmitFlowOperation` 等命令继续从 `DataOptContext` 获取可信租户；
2. 所有按 ID 的 DDE 命令先加载实体，再执行 `assertFlow`/`assertNode` 等归属校验；
3. Service 不接受调用方任意填写的 `topUnit` 作为可信来源，必要时无条件覆盖；
4. 保留 DDE 的业务角色权限机制，不在 Operation 中复制 Web 管理员权限判断；
5. 增加跨租户测试：使用租户 A 的 API 上下文访问租户 B 的流程、节点、变量和任务，必须被拒绝。

#### 7.1.4 查询结果或字段发生变化

有些旧方法虽然位于 Manager 中，但并不是简单转发。例如：

- `listFlowInstDetailed` 会查询并组装工作组、机构等关联字段；
- `listFlowInstNodes` 会补充 `nodeName` 和 `optParamsJson`；
- 委托待办的 `USER_CODE`、`AUTH_DESC`、`GRANTOR` 与静态/动态待办不同；
- 分页、空集合和总数回写也属于外部可观察行为。

解决步骤：

1. 先区分“纯委派方法”和“查询 + 数据组装方法”；
2. 将组装逻辑整体迁入目标 Query/Projection Service，不只迁移 DAO 查询；
3. 用现有 H2/集成数据建立迁移前后的字段快照或断言；
4. 重点校验字段别名、空结果、分页总数、排序、租户过滤和委托字段；
5. 未完成结果等价性测试前，不删除旧方法，只迁移调用方或保留旧实现作为临时回归基线。

#### 7.1.5 重载方法语义被错误合并

同名方法不一定只是参数形式不同。例如：

- `suspend/activate/stop` 是受控状态转换，`updateFlowState` 是强制设置入口；
- 任务迁移可能分别表示按应用、按过滤条件和按指定节点迁移；
- 工作组/机构的单条接口与批量接口可能分别表示“追加”和“差量同步”；
- 委托查询的静态、动态、被委托任务字段语义不同。

解决步骤：

1. 为每组重载建立“输入、状态前置条件、更新范围、返回值、异常”的语义矩阵；
2. 只有语义完全一致的重载才能合并为批量接口或命令对象；
3. 语义不同的入口迁移到同一领域 Service 的不同命名方法，不强行合并；
4. 为状态转换和任务迁移分别增加成功、非法状态、空筛选和计数准确性测试；
5. 删除旧重载前完成 Java、前端、DDE、脚本和反射引用审计。

#### 7.1.6 风险处理原则

以上任一项未通过时，只完成调用方迁移和测试补充，不删除旧接口或旧实现。只有事务、依赖、
租户、结果和重载语义全部有保护后，才进入对应 Facade 方法的删除提交。

### 7.2 回滚方式

- 每个阶段只处理一个能力组，独立提交；
- 保留迁移前的测试和调用矩阵；
- 阶段内若失败，恢复调用方注入和旧方法，不回退无关的 Phase 0/1/4 修复；
- 不使用 `git reset --hard` 或批量清理工作区来回滚用户已有改动。

### 7.3 本方案明确不做

- 不修改 REST URL、HTTP 方法、Controller 方法签名、请求/响应 DTO；
- 不修改 DDE Operation 名称、组件类型、参数名、返回数据结构和业务角色权限机制；
- 不把具体实现类作为依赖注入目标，仍使用能力服务接口；
- 不为了“少一个类”新建万能 `FlowManager` 或把所有能力合并到一个新服务；
- 不在本轮引入与 Facade 清理无关的定时任务锁、outbox、重试或跨数据库性能改造；
- 不直接删除仍有真实业务实现的 `FlowEngine`/`FlowInstManager` 方法。

## 8. 最终验收标准

完成阶段 F 后，理想依赖图为：

```text
Controller / DDE
       │
       ├── Execution / State / Maintenance / RuntimeQuery
       ├── Query / Stats / Projection
       ├── Variable / Team / Organize / Timer
       └── TaskQuery / Delegation / Transfer
       │
       ▼
     DAO 和外部副作用
```

并同时满足：

1. `FlowTaskManager` 不再存在；
2. `FlowInstManager` 不再存在，或已被拆成有明确业务边界的服务且不存在纯转发方法；
3. `FlowEngine` 不再作为所有工作流能力的统一入口；若仍有残留，必须是明确的执行/维护实现，
   而不是把新 Service 原样转发出去；
4. Controller 和 DDE 对外接口完全不变；
5. 同租户、不变式、事务回滚、结果字段、分页和空值语义均有自动化回归保护。

本方案确认后，建议从阶段 A 开始，先提交调用矩阵和测试基线，再进入阶段 B 的
`FlowTaskManager` 删除；不建议在确认前直接改动 Controller/DDE 注入或删除接口。
