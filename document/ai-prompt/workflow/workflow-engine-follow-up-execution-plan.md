# 工作流引擎后续三项任务执行计划

> 制定日期：2026-07-28
>
> 前置提交：`d9769f21 refactor(workflow): remove legacy manager facades`
>
> 关联复盘：[workflow-engine-refactoring-review-summary.md](./workflow-engine-refactoring-review-summary.md)

## 1. 计划目标与执行顺序

本计划以以下三项主任务为骨架，并将复盘中发现的 8 项未闭环问题纳入对应阶段的修复工作：

1. 补齐 `FlowTaskQueryService` 的租户强制入口，并统一流程状态批量联动规则；
2. 统一 `FlowTaskTransferService` 的 Command、计数和事务语义；
3. 在前两项稳定后，再决定是否拆分 `FlowDefineImpl`、修正旧拼写并抽取模块定义公共 CRUD 策略。

纳入的 8 项问题为：状态机治理、任务迁移契约、委托查询安全、流程定义发布并发、脚本运行时错误语义、
定时任务可靠性、定义服务进一步细分、命名债务。它们不是额外的并行大改，而是分别挂接到任务一、任务二和任务三的
验收门中，避免重复改动同一条调用链。

执行顺序固定为 **任务查询/状态 → 任务迁移 → 定义发布/脚本/定时可靠性 → 定义/命名/CRUD 决策**。第三项不能提前做，避免在任务和状态契约尚未稳定时
继续扩大 Controller、DDE 和 Service 的变更面。

### 1.1 不变约束

- 不修改现有 REST URL、HTTP 方法、Controller 方法签名、DDE Operation 名称、optType/taskType 和响应 JSON。
- DDE 仍使用 `DataOptContext` 的业务角色权限；不把 Web 管理员权限复制到 DDE Operation。
- `topUnit`、`applicationId` 等归属字段只能来自可信 Application/Flow/FlowInstance 或执行上下文，不能由请求 Map 覆盖。
- 迁移期间不直接删除仍有外部调用的接口；先完成调用方迁移、全仓搜索和回归测试，再删除旧重载。
- 每个子阶段独立提交；失败时只回滚当前子阶段，不回退已完成的 Facade 清理。

## 2. 任务一：任务查询租户入口与状态批量联动

### 2.1 当前问题

`FlowTaskQueryServiceImpl` 的任务查询方法仍接收 `Map<String,Object>`：

- `listUserStaticTask`、`listUserGrantorTask`、`listUserStaticAndGrantorTask`、`listUserCompleteTasks`、
  `listUnitTask` 可以在 Service 层缺少 `topUnit` 时直接进入 DAO；
- `listUserDynamicTask`、`listUserAllTask` 虽使用租户构造用户机构上下文，但没有统一的空租户拒绝；
- `UserTaskListDao` SQL 的租户条件是可选片段 `[ :topUnit| ...]`，缺少参数时可能退化为跨租户查询；
- `FlowStateServiceImpl.updateFlowState` 调用 `NodeInstanceDao.updateNodeStateById`，DAO 只更新
  `NODE_STATE='N'` 的节点，与受控暂停/恢复/终止方法的节点联动集合不一致。

### 2.2 1A：建立查询条件和可信租户入口

新增内部类型 `FlowTaskQueryCondition`（名称可在实现时调整），至少包含：

- 必填 `topUnit`；
- `applicationId`、`moduleId`/模块集合、`flowInstId`/实例集合；
- `userCode`、`creatorCode`、`grantor`、`unitCode`、`roleCode`；
- `flowCode`、`nodeCode`/节点集合、阶段、节点名、任务分配类型；
- `beginTime`、`endTime`、排序白名单和查询类型（dynamic/static/grantor/all/completed/unit）；
- 分页对象只作为分页参数，不允许从 Map 注入排序 SQL 或租户字段。

条件对象提供 `requireTopUnit()` 和 `toFilterMap()`，后者只能由 Service 内部调用。`topUnit` 为空、空白或被调用方二次覆盖时
直接抛 `DATA_VALIDATE_ERROR`。

Controller/DDE 适配方式：

1. Controller 从 `ApplicationInfo` 或已授权实体创建条件，强制覆盖 `topUnit`；
2. DDE 从 `DataOptContext` 创建条件，使用 `WorkflowDdeTenantGuard` 校验实例/节点归属；
3. `TaskManagerOperation` 的流程实例批量筛选先通过 `FlowQueryService` 获取同租户实例 ID，再创建任务条件；
4. 迁移完成前可保留 Map 适配方法，但适配方法只能负责解析，不能绕过 `FlowTaskQueryCondition`。

### 2.3 1B：改造 Service 和 DAO 的租户守卫

按以下顺序改造，避免只修 Controller：

1. `listUserDynamicTask`、`listUserAllTask`：先 `requireTopUnit()`，再构造 `SystemUserUnitFilterCalcContext`；
2. `listUserStaticTask`、`listUserGrantorTask`、`listUserStaticAndGrantorTask`、`listUnitTask`、
   `listUserCompleteTasks`：统一从条件对象生成过滤参数；
3. `listNodeOperators`、`listFlowActiveNodeOperators`：从节点/流程实体派生租户，实体不存在或租户为空时返回空结果或抛明确异常；
4. `UserTaskListDao` 的 static/grantor/dynamic/unit/completed SQL 全部改为必需租户参数，去掉可选租户片段，或在 DAO 入口显式拒绝缺失参数；
5. 所有 `applicationId`、`moduleId`、`flowInstId` 组合查询补充同一流程实例租户约束，防止只按应用或节点字段查询。

不在本阶段改变任务查询字段、排序默认值、分页回写、委托时效和空集合语义；这些行为先用快照测试固定。

### 2.4 1C：统一状态批量联动规则

先写状态矩阵，再改代码。建议矩阵如下：

| 流程当前状态 | 命令/目标状态 | 流程结果 | 允许联动的节点状态 |
| --- | --- | --- | --- |
| `N` | `P` | 流程变为暂停 | `N → P` |
| `P` | `N` | 流程恢复 | `P → N` |
| `N/P` | `F`（终止） | 流程强制结束 | `N/P/S → F` |
| `C/F` | 任意写状态 | 拒绝 | 不更新 |
| 节点 `N` | `P` | 节点暂停 | 仅该节点 |
| 节点 `P/S` | `N` | 节点恢复 | 仅该节点 |
| 节点 `C/F` | 任意写状态 | 拒绝 | 不更新 |

实现步骤：

1. 提取 `WorkflowStateTransitionPolicy`（或等价私有策略），统一校验流程/节点合法状态和前置状态；
2. 将 `stopInstance`、`suspendInstance`、`activateInstance`、`updateFlowState` 都映射到策略；
3. 将 `NodeInstanceDao.updateNodeStateById` 改为显式状态集合参数，例如 `N/P/S`，禁止只写死 `NODE_STATE='N'`；
4. DAO 更新返回影响行数，Service 记录流程和节点实际更新数，避免“流程更新成功但节点未联动”无法发现；
5. 保持“受控转换”和“管理员强制设置”两个公开入口的语义差异，但共享合法状态、终态和节点联动规则；
6. 对完成/强制结束流程保持幂等拒绝，不允许普通提交入口重新激活终态流程。

### 2.5 1D：测试与验收

新增/补充测试：

- 每个任务查询方法缺少 `topUnit` 时失败；租户 A 条件不能返回租户 B 任务；
- application、flowInst、nodeInst 交叉组合时归属不一致必须失败；
- dynamic/static/grantor/unit/completed 查询的字段、排序、空数组和 `totalRows` 快照不变；
- `N→P`、`P→N`、`N/P→F` 的流程和节点联动矩阵；
- `updateFlowState` 与 `stopInstance` 的联动结果一致；
- 终态流程/节点、非法状态、未知实例的异常和返回值稳定；
- DAO 更新影响行数与 Service 审计日志一致。

验收标准：

- 所有任务查询 Service 入口都要求可信租户；
- 全仓不再存在能绕过 Service 直接调用任务 DAO 的工作流运行时路径；
- 状态批量更新不再只更新 `NODE_STATE='N'`，并有状态矩阵测试；
- core 和 background-apis 回归全部通过后，才能进入任务二。

## 3. 任务二：统一任务迁移 Command、计数和事务语义

### 3.1 当前入口与兼容要求

当前存在三种 Service 入口：

- `moveUserTaskToByApp(applicationId, fromUser, toUser, managerUser, moveDesc)`；
- `moveUserTaskTo(Map<String,Object>, fromUser, toUser, managerUser, moveDesc)`，DDE 使用；
- `moveUserTaskTo(TaskMove, managerUser)`，Controller 的 `/moveUserTaskTo` 和 `/moveSelectedUserTaskTo` 使用。

外部入口继续保留：

- `/flow/task/moveUserTaskTo`；
- `/flow/task/moveUserTaskToByApp`；
- `/flow/task/moveSelectedUserTaskTo`；
- DDE `TaskManagerOperation` 的操作名、参数名和响应结构。

内部实现统一为一个 Command，不让 Controller/DDE 直接拼接迁移 Map。

### 3.2 2A：设计 `TaskTransferCommand`

Command 至少包含：

- `topUnit`（可信上下文派生，不接受请求覆盖）；
- `applicationId`；
- `selectionMode`：`BY_APPLICATION`、`BY_FILTER`、`BY_NODE_IDS`；
- `nodeInstIds`（指定节点模式必填）；
- `fromUser`、`toUser`、`managerUser`、`moveDesc`；
- `taskAssigned`、`unitCode`、`roleType`、`roleCode` 等目标任务属性；
- 明确的状态范围和是否允许动态任务属性覆盖。

Command 提供统一校验：来源用户与目标用户不能相同、用户不能为空、应用和租户不能为空、指定节点列表不能包含空 ID，
目标属性只能出现在允许的任务分配模式中。

### 3.3 2B：保留入口、切换适配器

新增 `transfer(TaskTransferCommand command)` 作为唯一核心实现。三个旧入口只做适配：

1. `moveUserTaskToByApp`：从应用查询可信租户，构造 `BY_APPLICATION`；
2. Map 入口：只允许白名单字段转换为 `BY_FILTER`，禁止将任意 key 直接传给 DAO；
3. `TaskMove` 入口：转换为 `BY_NODE_IDS` 或明确的筛选模式；
4. Controller/DDE 继续使用原接口，待全仓迁移和回归完成后再删除 Service 层旧重载；
5. `TaskMove` 的 `fromUser` 字段保持现有 JSON 契约，不重新引入旧拼写别名。

### 3.4 2C：统一加载、校验、更新、计数

在一个事务中执行：

1. 解析/校验 Command；
2. 按 `topUnit + applicationId` 加载候选节点；
3. 指定节点模式逐项确认节点存在、流程存在、应用和租户一致；缺失或越权节点采用 fail-fast，整批不更新；
4. 校验节点状态、当前属主和任务分配类型；
5. 只对真正满足来源用户/状态条件的节点更新；
6. 每次更新统一写 `userCode`、`lastUpdateTime`、`lastUpdator`，动态任务属性覆盖按 Command 模式决定；
7. `movedCount` 只统计实际更新成功的节点，不统计加载数；
8. 审计日志和数据库更新位于同一事务；任一节点更新或日志失败，整批回滚；
9. 返回统一 `TaskTransferResult`（内部使用），Controller/DDE 仍只返回原来的整数计数。

### 3.5 2D：测试、性能和回滚点

测试必须覆盖：

- 应用内全部迁移、筛选迁移、指定节点迁移三种模式；
- 空节点列表、不存在节点、跨租户节点、跨应用节点；
- 来源用户不匹配、动态/静态任务状态不匹配、来源与目标相同；
- 实际更新 0/1/N 时计数准确；
- 第二个节点更新失败时第一个节点和日志均回滚；
- 同一批次重复执行不会虚增计数；
- DDE 和三个 REST 入口的响应 JSON 不变。

验收标准：

- Service 内只保留一个核心迁移算法；
- 不再使用 Java `assert` 作为租户或参数校验；
- 不再把任意 Map 直接交给任务 DAO；
- 所有多节点迁移入口明确标注事务并通过回滚测试；
- 旧重载只有在全仓 `rg`、前端、DDE fixture、脚本和反射检查完成后才可删除。

## 4. 任务三：FlowDefineImpl、旧拼写和公共 CRUD 的决策与实施

这项任务必须以任务一、任务二的测试通过为前置条件。它包含三个可独立回滚的子项，不要求一次全部实施。

### 4.1 3A：拆分决策门（先评估，后改代码）

先对 `FlowDefineImpl` 的 21 个公开方法分类并形成调用矩阵：

| 目标服务 | 方法组 |
| --- | --- |
| `FlowDefinitionQueryService` | `listFlowInfos`、`listFlowForSelectedByModule`、`listFlowsByCode`、`getFlowInfo`、`getLastVersionFlowInfo`、`getFlowDefJson` |
| `FlowDefinitionCommandService` | `saveNewFlowDefine`、`updateFlowDefine`、`disableFlow`、`enableFlow`、`moveToRecycleBin`、`recoverFromRecycleBin`、`deleteFromRecycleBin`、`copyWorkFlow` |
| `FlowDefinitionPublisher` | `publishFlowDef` 及发布校验、版本分配、完整字段复制 |
| `FlowDefinitionMetadataService` | `listAllOptType`、`listAllNoteType`、`listRoleType`、`listAllRole`、`listRoleByType`、`listInsideUnitExp` |

只有同时满足以下条件才继续拆分：

- Controller/DDE/授权工具的调用矩阵完整；
- 发布、复制、回收、启停已有字段和租户测试；
- 新服务不会重新形成一个万能 `FlowDefinitionManager`；
- `FlowDefine` 旧接口可以作为短期适配层，且每个方法都有明确迁移目标。

如果调用量很小、拆分只会增加适配层而不能改善事务边界，则保留 `FlowDefineImpl`，只抽发布并发策略和公共查询帮助类，
并把“不拆分”的理由记录在进度文档中。

### 4.2 3B：按能力拆分（若决策门通过）

实施顺序：

1. 先迁移只读 Query 和 Metadata，使用只读事务；
2. 再迁移回收、启停、保存、更新和复制命令，保持写事务；
3. 最后迁移发布器，把版本号分配、字段完整复制、唯一约束冲突重试集中起来；
4. Controller/DDE 改为直接注入目标接口，REST/DDE 对外契约不动；
5. 运行全仓调用审计后删除 `FlowDefine` 中已经没有调用的方法；
6. 如果仍需保留 `FlowDefine`，只保留明确的外部适配入口，不允许新增业务逻辑。

发布器验收重点：

- 发布版本的 `expireCallApi`、`warningParam`、节点/阶段/角色等字段完整复制；
- 并发发布依赖数据库唯一约束（`FLOW_CODE + FLOW_VERSION`）和冲突重试，而不是只依赖单机锁；
- 跨租户流程定义不能被复制、发布或回收；
- 数据库异常不能被 `getFlowInfo` 等查询方法吞掉并伪装成“不存在”。

### 4.3 3C：旧拼写重命名

先做 Java、Controller、DDE、前端、脚本、Spring bean 名和反射字符串全仓审计，再决定是否直接改名。

候选名称：

| 旧名称 | 建议名称 | 处理方式 |
| --- | --- | --- |
| `resetNodeTimelimt` | `resetNodeTimeLimit` | 当前无外部运行时引用时直接改接口、实现和测试；否则先在内部迁移调用方。 |
| `forceDissociateRuning` | `forceDissociateRunning` | 同上；确认没有 DDE/脚本字符串后再改。 |
| `FlowScriptRunTime` / `FlowScriptRunTimeImpl` | `FlowScriptRuntime` / `FlowScriptRuntimeImpl` | 检查 Spring 默认 bean 名和配置引用；必要时显式保留原 bean 名，但不保留旧 Java 类型兼容入口。 |
| `listAllNoteType` | `listAllNodeType` | 先核实 `Note` 是否已经成为外部 JSON/脚本契约；若是公共契约，单独评估，不与普通拼写清理混做。 |

每次重命名只处理一个命名组，并执行编译、单测、Spring 上下文和全仓字符串搜索。

### 4.4 3D：模块定义公共 CRUD 策略

`FlowModuleManagerImpl` 的角色、变量、阶段、机构四组 CRUD 可以抽取公共“模块+通用模块合并”算法，但不应创建
接收任意实体和任意字段的万能 CRUD Manager。

建议：

1. 先抽一个只负责列表合并的内部策略（例如 `ModuleDefinitionMergePolicy`），输入明确的类型化列表和模块 ID；
2. 保留四组类型安全的 public 方法和各自 DAO，分别处理角色/变量/阶段/机构字段校验；
3. 统一空模块、无通用模块、重复主键、结果顺序和空集合语义；
4. 真正需要分页时由 DAO 分页，不在 Service 全量读取后伪造 `totalRows`；
5. 对 `list*ForMap` 的重复实现只做机械抽取，不改变 Controller 的 URL 和结果字段；
6. 若抽取后只减少少量代码、却增加泛型和调试复杂度，则停止抽取，保留四个明确方法。

### 4.5 3E：任务三验收与退出条件

- FlowDefine 的每个方法都有明确归属，或有记录充分的“不拆分”决定；
- 旧拼写在代码、测试、配置、脚本、反射和文档中的引用已清零或有明确 bean 兼容策略；
- 模块定义列表的合并顺序、去重、空集合和分页测试通过；
- Controller/DDE 外部接口快照不变；
- 没有新建万能 `FlowManager`、`DefinitionManager` 或反射式通用 CRUD 入口；
- core、background-apis 和工作流关键集成测试通过后，才可删除旧接口或提交重命名。

### 4.6 复盘八项问题的修复闭环矩阵

下面的矩阵把复盘中的问题逐项落到本计划的实施阶段。每项都必须有代码变更、自动化测试和退出证据，
不能只在文档中标记“已处理”。

| 问题 | 挂接阶段 | 主要修复工作 | 必须补的验证 | 退出条件 |
| --- | --- | --- | --- | --- |
| 1. 状态机治理 | 任务一 1C | 以状态矩阵为唯一规则；统一受控暂停/恢复/终止与强制更新的合法状态、终态拒绝、节点联动和影响行数；DAO 不再只更新 `NODE_STATE='N'`。 | 流程/节点状态转换矩阵、终态拒绝、批量联动、重复操作、并发提交。 | 所有状态入口通过同一策略；流程和节点更新结果可审计，非法转换错误一致。 |
| 2. 任务迁移契约 | 任务二 2A～2D | 引入 `TaskTransferCommand` 和统一 `transfer`；Map、应用、节点列表入口只做适配；统一来源属主、状态、租户/应用校验、实际计数和事务回滚。 | 全部/筛选/指定节点迁移、跨租户、来源不匹配、0/1/N 计数、中途异常回滚、重复执行。 | 核心迁移算法唯一；返回数等于实际更新数；任一节点失败整批回滚。 |
| 3. 委托查询安全 | 任务一 1A～1B | `FlowTaskQueryCondition` 强制 `topUnit`；static/grantor/dynamic/unit/completed 查询统一 Service 守卫；DAO SQL 的租户条件改为必需。 | 空租户拒绝、租户 A 不能读取 B、委托有效期/状态/租户组合查询、DDE 实体归属。 | 所有任务查询入口不再依赖调用方自觉写 Map 租户；DAO 无租户参数不能执行。 |
| 4. 流程定义发布并发 | 任务三 3A～3B 前置专项 | 以实际 DDL 为准增加 `FLOW_CODE + FLOW_VERSION` 唯一约束/索引；发布版本分配采用事务锁或冲突重试；处理唯一冲突并保持字段完整复制。 | 并发发布同一流程、不同流程并发发布、唯一冲突重试、发布异常回滚、跨租户发布拒绝。 | 集群环境不会生成重复版本；发布失败不留下半成品；`synchronized` 不再是唯一保护。 |
| 5. 脚本运行时错误语义 | 任务三 3A 后独立子阶段 | 先补函数/参数/业务对象错误分类；未知函数、缺参、对象不存在使用明确 `ObjectException` 或脚本错误结果；区分“无返回值”和“执行失败”；再决定是否引入函数注册表。 | 未知函数、括号/参数数量错误、变量不存在、节点/流程不存在、合法无返回值、脚本副作用失败。 | 调用方能区分脚本错误和 null 返回；既有合法脚本行为有快照保护；注册表是否实施有书面决策。 |
| 6. 定时任务可靠性 | 任务三之后的可靠性专项 | 拆分扫描/抢占、单项事务处理和外部副作用；增加抢占状态或租约、幂等键、重复执行保护、失败重试/死信；通知/DDE API 迁移到 outbox 或等价可靠投递。 | 多实例并发扫描、单项失败不影响批次、重复执行不重复提交/通知、重试退避、死信恢复、事务与外部消息顺序。 | 批次可重试且不重复产生副作用；单项事务边界清晰；失败记录可观测、可恢复。 |
| 7. `FlowDefineImpl` 进一步细分 | 任务三 3A～3B | 按 Query、Command、Publisher、Metadata 分类；先迁移只读，再迁移写命令，最后迁移发布器；保留短期适配层但不新增万能 Facade。 | 方法调用矩阵、发布/复制/回收/启停字段快照、Controller/DDE 契约快照、跨租户定义操作。 | 每个方法有唯一能力归属；拆分收益大于适配复杂度；否则记录“不拆分”决策。 |
| 8. 命名债务 | 任务三 3C | 审计后重命名 `resetNodeTimelimt`→`resetNodeTimeLimit`、`forceDissociateRuning`→`forceDissociateRunning`、`FlowScriptRunTime`→`FlowScriptRuntime` 等；检查 Spring bean、反射、脚本和文档。 | 全仓字符串搜索、Java 编译、Spring 上下文、DDE/脚本运行、序列化和 bean 名验证。 | 旧 Java 类型/方法引用清零，或明确保留 bean 名策略；REST/DDE JSON 契约不变。 |

#### 4.6.1 依赖和禁止并行项

- 问题 1、3 必须先于任务二：迁移候选集和状态判断依赖可信租户与稳定状态语义。
- 问题 2 必须先于任务三的 Controller/DDE 大规模注入调整：否则任务迁移入口仍会产生旧 Map 依赖。
- 问题 4 依赖流程定义发布字段测试，但可以在任务二完成后与任务三的 Query/Command 分类并行设计，不能提前改公共入口。
- 问题 5、6 属于运行时行为和可靠性专项，必须单独提交；不能与纯命名或 CRUD 机械重构混在一个提交中。
- 问题 7、8 只有在 1～6 的回归稳定后才允许删除旧接口或修改公共类型名。

#### 4.6.2 统一验收证据

每项问题的进度记录至少包含：问题编号、影响入口、修改文件、事务/租户影响、测试类和测试结果、是否改变外部契约、
回滚提交。没有测试结果或调用审计的项目只能标记为“进行中”，不能标记为“完成”。

## 5. 里程碑、提交和回滚

建议拆为至少九个小提交：

1. `workflow: add task query tenant condition and tests`；
2. `workflow: unify state batch transition policy`；
3. `workflow: introduce task transfer command`；
4. `workflow: enforce task transfer count and rollback semantics`；
5. `workflow: split flow definition services`（仅在 3A 决策通过时）；
6. `workflow: harden flow definition publish concurrency`；
7. `workflow: clarify workflow script error semantics`；
8. `workflow: add timer task claim and retry reliability`；
9. `workflow: normalize workflow service names and module merge policy`（可继续拆成多个命名提交）。

其中 6～8 是行为/可靠性提交，必须分别完成测试和回滚验证；不能为了减少提交数量合并到命名或公共 CRUD 提交中。

每个提交都必须执行：

```bash
mvn -o -f locode-platform-core/pom.xml test
mvn -o -f locode-platform-core/pom.xml install -DskipTests
mvn -o -f locode-background-apis/pom.xml test
git diff --check
```

回滚策略：

- 任务一失败：恢复查询 Service/DAO 的条件适配，但保留已经通过的旧 Facade 删除；状态策略单独回滚，不回退租户修复。
- 任务二失败：恢复三个旧入口适配器，保留 `TaskTransferCommand` 测试和租户校验；不恢复 Controller/DDE 旧接口之外的代码。
- 任务三拆分失败：保留 `FlowDefineImpl`，撤回新 Service 注入和命名修改；公共 CRUD 策略可以单独回滚。
- 禁止使用 `git reset --hard`、`git clean` 或批量删除工作区文件回滚。

## 6. 最终完成标准

三项任务全部完成后，应能证明：

1. 所有任务查询入口在 Service/DAO 边界强制租户，不依赖调用方自觉写入 Map；
2. 流程和节点状态批量联动遵循同一状态矩阵，终态和非法转换行为一致；
3. 任务迁移只有一个核心 Command 算法，计数是实际更新数，跨租户/异常能完整回滚；
4. FlowDefine 是否拆分有证据化决策，若拆分则每个方法只有一个明确能力归属；
5. 旧拼写和模块 CRUD 抽取不改变 REST/DDE 契约，也不产生新的万能 Facade；
6. 所有阶段的测试和集成回归均通过，并在进度文档记录结果和未完成事项。
7. 发布并发、脚本错误语义和定时任务可靠性三个专项都有独立的验收证据，不能以单元编译通过替代。
8. `FlowDefineImpl` 的拆分与否、旧拼写的重命名与否、模块 CRUD 抽取与否均有基于调用矩阵和测试结果的明确决策。
