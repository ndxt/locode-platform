# 工作流引擎代码结构与质量评审及重构计划

> 评审日期：2026-07-23
>
> 代码基线：`5dc47fee`
>
> 评审范围：`locode-platform-core/src/main/java/net/locode/platform/workflow`、
> `locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/workflow`
>
> 说明：本文是代码评审结论和实施计划，不代表文中重构已经完成。

## 1. 评审目标与原则

本次评审以现有六类控制器职责为基线：

1. `FlowModuleController`：流程和模块数据交换定义；
2. `FlowDefineController`：流程定义；
3. `FlowEngineController`：流程执行引擎；
4. `FlowManagerController`：流程管理；
5. `FlowTaskController`：流程任务管理；
6. `FlowViewController`：流程状态查看和统计。仓库当前实际类名是
   `ViewFlowController`，下文按实际类名引用。

评审遵循以下原则：

- 保留现有 REST URL 和 DDE 类型，先重构内部委派，再安排兼容性废弃；
- 租户隔离、状态一致性和数据完整性优先于包结构调整；
- 先建立测试保护网，再拆分 `FlowEngineImpl`、`FlowInstManagerImpl` 等核心类；
- “静态搜索没有仓库内调用”不能直接证明代码可删除，还必须检查前端、DDE
  fixture、Spring/反射调用以及外部调用方；
- 不为了减少类数量引入“万能 Manager”或“万能 CRUD”，服务应按业务能力和事务边界拆分；
- DDE Operation 只负责契约适配；DDE 生成 API 的业务角色权限由 API 权限机制负责，
  不在 Operation 中重复 Web 管理员/用户权限校验。核心业务规则、租户隔离和状态校验仍必须在服务边界保证。

## 2. 现状盘点

### 2.1 规模

- `workflow` 包共有 69 个 Java 文件；
- 六个 Controller 共暴露 133 个 REST 端点；
- `service/impl` 共约 5,987 行；
- `FlowEngineImpl` 2,190 行，`FlowInstManagerImpl` 1,504 行；
- `FlowInstManager` 592 行，约 65 个接口方法；
- `UserTaskListDao` 481 行，包含多组高度相似的待办 SQL；
- DDE 工作流目录有 11 个 Operation 和 1 个注册基类，其中包括新增的
  `flowQuery`、`flowStats`。

这组数据说明当前问题不是 Controller 数量过多，而是少数核心 Service/DAO 聚合了过多
业务能力，导致修改影响面难以控制。

### 2.2 当前调用方向

```text
流程设计、维护、管理、调试页面
              │
              ▼
六类 REST Controller ── FlowOptAuthUtil（Web 会话授权）
              │
              ├────────────────────────────┐
              ▼                            │
业务运行 API / DDE Workflow Operation      │
              │                            │
              └──────────┬─────────────────┘
                         ▼
        FlowEngine / FlowInstManager / FlowTaskManager / ...
                         │
                         ▼
              workflow DAO / PO / 外部通知与 DDE API
```

REST Controller 已经集中使用 `FlowOptAuthUtil`，这是 Web 管理和调试接口的授权入口。
DDE 生成 API 使用另一套业务角色权限机制，DDE Operation 不需要、也不应复用
`FlowOptAuthUtil`。但是业务角色权限不能替代租户隔离：DDE 上下文中的 `topUnit` 仍必须进入
查询/命令的服务边界，防止同一业务角色通过参数访问其他租户数据。

## 3. 六类控制器边界评审

| 控制器 | 端点数 | 当前主要职责 | 评审结论 | 建议 |
| --- | ---: | --- | --- | --- |
| `FlowModuleController` | 20 | 角色、变量、阶段、机构定义 | 分类合理，但四组 CRUD 和“本模块+通用模块”列表重复；分页为全量查询后手工写总数 | 保持 URL，提取模块公共定义合并策略，统一空集合语义；数据量扩大前实现真分页 |
| `FlowDefineController` | 25 | 草稿、版本、发布、启停、回收、复制及设计器元数据 | 主边界合理；写入归属字段和批量授权存在风险；设计器参考数据与定义命令混合 | 内部拆为定义命令、定义查询、发布器、设计器元数据服务，Controller 仍保持兼容 |
| `FlowEngineController` | 35 | 创建、提交、预判、回退、撤回、调试节点、变量、工作组、流程机构 | 职责过宽；核心执行、调试运维、运行时上下文三类能力混合 | 仅在内部将变量/团队/机构下沉到 Context Service，将游离节点等归入 Maintenance Service；暂不改 URL |
| `FlowManagerController` | 30 | 实例查询、状态、日志、预警、删除、计时器、任务分配、版本迁移 | 是当前最明显的聚合控制器，但管理入口本身有保留价值 | 内部按 Query、State、Timer、Maintenance 分派；先修状态规则和迁移 SQL，再讨论拆 Controller |
| `FlowTaskController` | 19 | 待办/已办、委托、任务迁移 | 分类清楚，但底层委托和迁移实现存在确定性缺陷 | 拆为 TaskQuery、TaskDelegation、TaskTransfer 三个服务，保留现有入口作为适配器 |
| `ViewFlowController` | 4 | 实例流程图、空白流程图、节点状态/统计 | 边界基本合理，但命名与约定不一致，且与 Manager 查询及 DDE 查询统计有底层能力重复 | 明确 View 只负责可视化投影/统计；统一底层 Query/Stats Service，不直接合并外部入口 |

### 3.1 推荐的边界定义

- Controller 用于开发、维护、管理和调试，并负责 Web 会话到可信执行上下文的转换；
- DDE Operation 是业务运行时入口，负责节点参数到命令/查询对象的转换；其业务角色权限由生成 API 的
  DDE 权限机制在入口处处理，不在 Operation 中重复判断；
- Controller 的 Web 权限和 DDE 的业务角色权限是两套机制，Service 仍必须是租户隔离和状态不变式的边界；
- Service 负责租户、应用归属、状态转换、事务和业务不变式；
- DAO 负责参数化查询、分页和数据库方言，不承担跨聚合业务规则；
- View/Query/Stats 是只读投影，不能复用可写实体后再在内存中过滤租户。

## 4. 总体结论

现有六类 Controller 的产品功能划分总体可用，不建议为了“看起来整齐”立即重命名 URL
或大规模拆 Controller。真正影响正确性和维护性的核心问题是：

1. 租户约束在 Controller、DDE、Service 之间不一致（这不是 DDE 业务角色权限缺失，而是数据隔离约束未统一）；
2. 流程和节点状态变更散落，没有唯一状态转换规则；
3. 委托、任务迁移、流程发布和版本迁移存在可由代码直接确认的缺陷；
4. 两个超大 Service 同时承担命令、查询、上下文、定时和维护职责；
5. DAO 查询契约和 PO 字段已经发生漂移；
6. 缺少工作流领域的自动化测试，使“删除冗余”和拆核心流程风险过高；
7. 新增 `flowQuery`/`flowStats` 的租户覆盖和 SQL 白名单方向正确，但暴露了公共列表参数
   解析缺陷，并继续扩大了 `FlowInstManager` 的职责。

因此实施顺序必须是：**修安全和确定性缺陷 → 建立契约与测试 → 拆 Service → 优化 DAO
和性能 → 废弃并删除冗余**。

## 5. 问题清单

### 5.1 P0：租户隔离可被请求参数覆盖

多个查询接口先根据 `applicationId` 对可信应用做授权，再调用：

```java
searchColumn.putIfAbsent("topUnit", applicationInfo.getTopUnit());
```

调用者如果预先传入另一个 `topUnit`，授权针对应用所属租户，DAO 条件却保留调用者租户。
确认位置包括：

- `FlowManagerController.java:67,325,340`；
- `FlowTaskController.java:75,90,105,120,135,150,223,240,255`；
- `ViewFlowController.java:88,94,100`；
- `TaskManagerOperation.java:232`。

应改为无条件覆盖 `put("topUnit", trustedTopUnit)`，并在 Query Service/DAO 入口拒绝空租户。
Controller 修复只是第一层，不能代替 Service 层守卫。

同一风险还存在于写请求：

- `FlowDefineController.java:132-135` 只在客户端未传 `topUnit` 时回填可信租户；
- `FlowDefineController.java:157-162` 只在客户端未传时回填草稿的 `applicationId/topUnit`；
- `FlowEngineController.java:59-61,79-81` 只在 options 未传时回填实例租户。

可信归属字段必须由已加载的 Application/Module/Flow/FlowInstance 强制覆盖，不允许客户端修改。

### 5.2 P0：DDE 运行命令缺少统一租户/实体归属校验

DDE 生成 API 已有独立的业务角色权限机制，本问题不要求 Operation 再做 Web 管理员/用户权限判断。
问题在于 11 个工作流 Operation 中只有 `FlowQueryOperation`、`FlowStatsOperation`、`TaskListOperation`、
`TaskManagerOperation` 以及部分 `FlowScriptOperation` 主动读取 `fetchTopUnit()`。创建、提交、状态、
运行时调度和查看组件主要按 `flowCode`、`flowInstId`、`nodeInstId` 直接调用 Service，缺少统一的
“当前 DDE API 租户与实体租户一致”校验。

典型问题：

- `CreateFlowOperation.java:107-116` 没有把 `DataOptContext` 的租户写入
  `CreateFlowOptions`；
- `SubmitFlowOperation.java:109-119` 没有断言节点所属流程与当前 API 租户一致；
- `FlowStatusOperation`、`FlowRuntimeOperation`、`ViewFlowOperation` 可按实例/节点 ID 直接执行；
- `CreateFlowOperation.java:134-146` 对可选 `workTeam`、`flowOrganize` 直接调用
  `entrySet()`，参数缺失时可能 NPE。

修复方案不是在 11 个 Operation 中复制不同版本的校验，而是引入只表达执行上下文和租户隔离的
`WorkflowExecutionContext` 与 `WorkflowTenantGuard`；它们不承载或替代 DDE 业务角色授权：

- REST 调用从 Web 会话创建上下文，DDE 调用只从 `DataOptContext` 创建上下文；
- 所有命令入口加载 Flow/FlowInstance/NodeInstance 后断言 `topUnit` 与 `applicationId`；
- Service 方法不接受调用方可任意填写的归属字段；
- 定时任务使用显式 `system` 上下文，并仍以实体租户执行。

### 5.3 P0：`RoleRelegate` PO、DAO 和 Service 字段漂移

`RoleRelegate.java` 当前字段是：

- `relegateId` / `RELEGATE_ID`；
- `relegateStatus` / `RELEGATE_STATUS`；
- `lastUpdator` / `LAST_UPDATOR`；
- `lastUpdateTime` / `LAST_UPDATE_TIME`。

但以下代码仍使用旧字段：

- `RoleRelegateDao.java:31` 默认排序 `recordDate`；
- `RoleRelegateDao.java:44-56` 查询 `RELEGATE_NO`、`IS_VALID`、`RECORDER`、
  `RECORD_DATE`；
- `FlowTaskManagerImpl.java:220-221,267-270` 更新 `isValid`、`recordDate`；
- `FlowTaskManagerImpl.java:209-212` 调用 `saveNewObject`，而 PO 没有 ID 生成注解，Manager
  也未使用 DAO 中生成 UUID 的 `saveObject`。

待办委托 SQL `UserTaskListDao.java:146-149` 还存在两个完整性问题：没有过滤
`RELEGATE_STATUS='T'`，也没有显式约束 `g.TOP_UNIT=a.TOP_UNIT`。禁用委托可能仍生效，错误
租户的委托记录也可能参与匹配。

处理前应先以实际数据库 DDL 为准确定唯一字段契约，然后一次性同步 PO、DAO、Service、
Controller DTO 和迁移脚本，不能只改其中一层。

### 5.4 P0：任务迁移存在确定性错误和越权风险

`FlowTaskManagerImpl` 中可直接确认的问题：

- `moveUserTaskToByOs` 在执行迁移后固定 `return 0`（`334-343`）；
- `moveUserTaskTo(Map...)` 用 Java `assert` 检查 `topUnit`（`324-330`），生产环境通常关闭
  断言；
- 更新字段使用不存在的 `lastUpdateUser`，实体字段是 `lastUpdator`
  （`349,415`）；
- 通过节点 ID 列表加载后没有逐项断言租户/应用归属（`383-392,397-430`）；
- 返回的是加载数量，不是实际满足静态任务和来源用户条件后的更新数量；
- `/moveUserTaskTo` 和 `/moveSelectedUserTaskTo` 最终都依赖 `TaskMove.nodeInstIds`，前者名称
  暗示全部迁移，但无列表时返回 0；
- `TaskMove.formUser` 是拼写错误，应新增兼容别名 `fromUser`，不能直接破坏旧 JSON。

应建立单一 `TaskTransferService.transfer(TaskTransferCommand)`，在事务内完成：命令校验、
批量加载、租户断言、状态/属主检查、更新、审计日志和准确计数。

### 5.5 P0：公共列表参数解析会重复数据

`OptNodeParamUtil.getStringListParam` 在 `156-173`：

1. `JSONArray` 分支添加一次；
2. 同一对象又匹配 `Collection`，再添加一次；
3. 最后无条件把整个对象转为字符串再添加一次。

这会让数组得到重复项和一个数组整体字符串。当前直接影响
`FlowStatsOperation.groupBy`，也可能影响其他 DDE 组件。应改为互斥的
`if / else if / else`，并增加 JSONArray、普通 Collection、标量、null 四组单元测试。

### 5.6 P0：流程定义创建、发布和复制存在字段错误

`FlowDefineImpl` 中存在以下确认性问题：

- `createFlowDefByJSON` 的 `flow.setModuleId(flow.getModuleId())` 和
  `flow.setApplicationId(flow.getApplicationId())` 是无效自赋值（`89,92`）；
- 发布时 `newFlowDef.setExpireCallApi(newFlowDef.getExpireCallApi())`、
  `setWarningParam(newFlowDef.getWarningParam())` 从新对象自身复制，发布版会丢字段
  （`241-242`）；
- `getFlowInfo` 捕获所有异常并返回 null（`293-298`），会把数据库/映射异常伪装为“不存在”；
- 版本号使用 `getLastVersion()+1`（`226`），并发发布缺少锁或唯一冲突重试；
- 复制流程设置新 `flowCode` 后再记录 `sourceId` 的调用顺序需要修正，否则来源追踪失真。

发布是定义生命周期的核心路径，应优先增加“字段完整复制”和“并发发布”测试，再修代码。

### 5.7 P0：流程版本迁移仍使用遗留表名和列名

`FlowInstManagerImpl.java:1431-1492` 使用：

- `WF_NODE_INSTANCE`；
- `WF_NODE`；
- `WF_FLOW_INSTANCE`；
- `VERSION`。

当前实体和 DAO 使用 `f_flow_node_instance`、`f_flow_node_info`、`f_flow_instance`、
`FLOW_VERSION`。该管理接口很可能无法在当前 schema 执行。在完成各支持数据库的集成验证前，
应暂时禁止生产调用或使用特性开关关闭，而不是带着未知 SQL 继续开放。

### 5.8 P1：状态变更没有单一状态机

状态逻辑分散在：

- `FlowEngineImpl` 的创建、提交、回退、撤回、强制节点；
- `FlowInstManagerImpl.updateInstanceState/stopInstance/updateFlowState/updateNodeInstState`；
- `FlowTimedTaskImpl` 的超时终止/自动提交；
- `FlowScriptRunTimeImpl` 的强制关闭节点。

问题表现：

- `FlowInstManagerImpl.java:1333-1350` 的 `updateFlowState` 接受任意 `instState`；
- 同类操作混用常量和裸字符串 `"N"/"C"/"F"/"P"`；
- 暂停流程状态和暂停计时没有统一规则；
- 返回值同时存在 `-1/0/1`、`boolean`、`null` 和 `void`，Controller 多数不解释结果；
- 节点状态和流程状态是否联动由不同方法各自决定。

应引入显式转换规则，而不是只把状态码替换为 enum：

```text
当前状态 + 命令 + 可信执行上下文
            │
            ▼
WorkflowStateTransitionPolicy
            │
            ├── 校验允许的转换
            ├── 计算流程/节点/计时联动
            ├── 持久化（含并发版本）
            └── 审计与领域事件
```

### 5.9 P1：删除流程实例的依赖清理不完整

`FlowInstManagerImpl.java:1292-1309,1419-1428` 只删除流程实例和节点实例，未看到对以下
关联数据的统一清理：

- `FlowVariable`；
- `FlowOrganize`；
- `FlowWorkTeam`；
- `FlowStage`；
- `FlowWarning`；
- `FlowEventInfo`；
- 以及可能的日志、子流程引用。

是否由数据库外键级联不能靠代码猜测。应先形成 DDL 依赖清单和保留策略，再实现事务化
`FlowInstanceCleanupService`。对于审计日志，应明确归档/匿名化，而非默认物理删除。

### 5.10 P1：定时任务事务和外部副作用边界过大

`FlowTimedTaskImpl.doFlowTimerJob`（`399-411`）在一个事务调用事件消费、同步节点、三类预警、
三类超时处理。内部还同步调用通知中心、DDE API 和 `flowEngine.submitOpt`。

风险包括：

- 某个外部通知/API 变慢会长时间占用数据库事务；
- 后段异常可能回滚数据库状态，但外部消息已经发送；
- 多实例调度缺少明确的抢占/幂等标识，可能重复发送或重复提交；
- `runEventTask` 仅捕获 `ObjectException`，其他异常可能中断整批；
- 单次批次中的一个实体失败会影响后续实体。

建议拆成“扫描/抢占 → 单项事务处理 → outbox 通知/API → 重试与死信”，每项带幂等键和
可观测结果。

### 5.11 P1：核心 Service 职责过载

`FlowEngineImpl` 同时承担实例创建、路由、节点生成、人员机构解析、子流程、回退撤回、
调试节点和预警查询；`FlowInstManagerImpl` 同时承担实例查询、状态、变量、团队、机构、阶段、
计时、日志、删除和版本迁移。

这种结构导致：

- 任一改动都容易依赖大量 DAO；
- 事务边界跟着大类走，而不是跟着业务用例走；
- 单元测试需要构造过多依赖；
- 查询能力（包括新 `flowQuery/flowStats`）继续增加 Manager 的方法数量。

应先抽取纯策略和查询服务，再迁移写命令。不要一次重写流程引擎。

### 5.12 P1：DAO 查询契约不统一

`UserTaskListDao` 的多套 SQL 重复大段 select/join/filter，并存在参数名漂移：

- `modelId` 与 `moduleId` 同时表示不同层级模块；
- `nodeName_in` 分支中有 `:nodeNames_in` 拼写不一致（`171`）；
- 数组参数混用 `nodeCodes`、`nodeCode_in`、`nodeNames`、`nodeName_in`；
- 委托、静态、动态任务对同一过滤条件的支持不完全一致；
- 若未在上层强制写入 `topUnit`，部分查询会退化为无租户过滤。

建议使用共享列投影、共享基础 join 和经过白名单的过滤模型生成 SQL；不要引入可接收任意
SQL 片段的通用构造器。

### 5.13 P1：查询、统计和查看能力重叠

当前只读能力分布在：

- `FlowManagerController`：实例、节点、详细列表；
- `ViewFlowController/ViewFlowManager`：图形投影和节点状态统计；
- `FlowQueryOperation/FlowStatsOperation`：运行时列表和分组统计；
- `FlowInstManager`：以上多个入口的底层方法。

这些外部入口服务不同用户场景，不应直接删除。应统一到底层 `FlowQueryService`、
`FlowStatsService`、`FlowViewProjectionService`，使租户、字段语义、时间区间和状态名称一致。

`flowQuery/flowStats` 当前值得保留的做法是：从 `DataOptContext` 取租户并无条件覆盖、排序和
分组字段使用白名单、节点查询通过流程实例关联租户。需要补齐的事项是：

- 修复 `getStringListParam` 后再验证 `groupBy`；
- 校验 `pageNo/pageSize` 下界和最大页大小；
- 统一 flow/node 查询和统计的时间字段命名；
- 将 Query/Stats 从 `FlowInstManager` 拆到只读服务；
- 补多数据库时间分组和同租户隔离集成测试。

### 5.14 P1：空值、分页和复杂度契约不一致

- `FlowModuleManagerImpl` 四个 `list*ForMap` 在模块不存在时返回 null，并重复“查模块、查本模块、
  查通用模块、合并”的代码；
- `FlowModuleController` 接收 `PageDesc`，实际取全量列表后只设置 `totalRows`，不是真分页；
- `FlowInstManagerImpl.listFlowInstDetailed` 空结果返回 null（`1373-1377`）；
- 详细列表已批量查团队/机构，但组装使用双层循环（`1391-1413`），数据量增大后为
  `O(流程数 × 关联数)`。

集合查询应统一返回空集合/空数组。详细列表可先按 `flowInstId` 分组为 Map，再线性组装。

### 5.15 P1：脚本运行时错误语义不清

`FlowScriptRunTimeImpl` 通过一个约 300 行的 switch 分派脚本函数，语法不匹配、参数缺失、
未知函数和部分业务对象不存在时大量返回 null。调用方无法区分“函数无返回值”和“脚本错误”。

建议：

- 建立 `WorkflowScriptFunction` 注册表，每个函数声明名称、参数数量、是否有副作用；
- 解析阶段产生带脚本位置的语法错误；
- 执行阶段只通过受限 `WorkflowScriptContext` 修改变量/团队/机构/节点；
- 未知函数和参数错误必须失败，不能静默跳过；
- 保持现有函数名兼容，逐个迁移，不更换脚本语言。

### 5.16 P2：编码规范和命名一致性

- 实际类名 `ViewFlowController` 与约定的 `FlowViewController`、其他 `Flow*Controller` 风格不一致；
- `TaskMove.formUser` 是对外 DTO 拼写错误；
- `FlowTaskManagerImpl` 使用 Lombok `@Slf4j`，与本模块手动 SLF4J 风格不一致；
- 多处以 `JSONObject/JSONArray` 直接作为写命令，字段只能在运行期发现错误；
- `FlowInfo.isDeleted()` 自定义 getter 与 Lombok 布尔属性规则叠加，序列化语义需要测试固定；
- 注释中仍混有旧表名、旧状态说明和 TODO，容易误导维护者。

命名修复应优先采用兼容别名和弃用周期，不能直接改外部 JSON 字段或 URL。

## 6. 值得保留的设计

重构不应把现有有效设计一并推翻：

- 六类 Controller 对产品场景的一级划分是合理的；
- `FlowOptAuthUtil` 已经统一大部分 REST 实体授权和操作日志；
- PO 中已有流程/节点状态常量，后续状态机可以复用其稳定编码；
- DDE Operation 与 Service/DAO 分层方向正确；
- 新 `flowQuery/flowStats` 使用可信租户覆盖、排序/分组白名单和命名参数，方向正确；
- DAO 已使用 `QueryUtils`、`DatabaseOptUtils` 处理参数查询和数据库差异；
- 代码已存在 JUnit/Mockito 测试基础设施，只是工作流领域尚无专门测试。

## 7. 目标结构

不建议立即拆新的 Maven 模块。先在现有 `workflow` 包内按能力形成以下边界：

```text
controller / dde operation（兼容适配层）
                    │
                    ▼
        WorkflowExecutionContext + TenantGuard
                    │
        ┌───────────┼──────────────────────────────┐
        ▼           ▼              ▼               ▼
 definition      runtime          task          management
 - command       - execution      - query       - state
 - query         - routing        - delegation  - timer
 - validator     - node factory   - transfer    - maintenance
 - publisher     - assignee
        │           │              │               │
        └───────────┴──────┬───────┴───────────────┘
                           ▼
                         context
                 - variable / team / organize
                           │
                           ▼
                          view
              - query / stats / projection
                           │
                           ▼
                      DAO / outbox
```

### 7.1 建议接口

| 领域 | 建议服务 | 从现有代码迁移的能力 |
| --- | --- | --- |
| definition | `FlowDefinitionCommandService` | 保存、更新、回收、启停、复制 |
| definition | `FlowDefinitionQueryService` | 草稿、版本、定义详情、设计器元数据 |
| definition | `FlowDefinitionPublisher` | 校验、版本分配、完整复制、发布 |
| runtime | `FlowExecutionService` | 创建、提交、回退、撤回 |
| runtime | `FlowRoutingService` | 条件计算、下一节点、并行/汇聚 |
| runtime | `FlowNodeFactory` | 普通、游离、加签、子流程节点创建 |
| runtime | `FlowAssigneeResolver` | 静态、动态、委托、组织角色解析 |
| task | `FlowTaskQueryService` | 待办、已办、节点操作人 |
| task | `FlowTaskDelegationService` | 委托 CRUD 和生效规则 |
| task | `FlowTaskTransferService` | 全部/筛选/指定节点迁移 |
| management | `FlowStateService` | 状态转换和强制管理 |
| management | `FlowTimerService` | 流程、阶段、节点计时和超时策略 |
| management | `FlowMaintenanceService` | 调试节点、删除、版本迁移 |
| context | `FlowVariableService` | 流程变量和节点变量 |
| context | `FlowTeamService` | 工作组 |
| context | `FlowOrganizeService` | 流程机构 |
| view | `FlowQueryService` | 实例/节点列表和分页 |
| view | `FlowStatsService` | 实例/节点聚合统计 |
| view | `FlowViewProjectionService` | 流程图、节点图、状态投影 |

现有 `FlowEngine`、`FlowInstManager`、`FlowTaskManager` 在迁移期作为 Facade，委派到新服务；
Controller 和 DDE 无需同时切换，降低发布风险。

## 8. 冗余代码和 API 清理矩阵

以下是候选项，不是立即删除清单：

| 候选 | 重复/问题 | 目标替代 | 删除前置条件 |
| --- | --- | --- | --- |
| `FlowModuleManagerImpl` 四组 `list*ForMap` | 算法完全相同 | 私有通用合并策略或明确的四个薄方法 | 补空模块、无通用模块、结果顺序测试 |
| `FlowInstManager` 中 Query/Stats 方法 | 与实例命令混在同一接口 | `FlowQueryService`、`FlowStatsService` | Controller 与 DDE 均切换，Facade 经过一版弃用 |
| `ViewFlowManager.statNodeInstance` 与新统计 DAO | 统计规则分叉 | `FlowStatsService` | 对齐现有 `queryType` 响应和新 groupBy 契约 |
| 通用 `instance/state` 与 suspend/activate/stop | 状态入口重叠 | 明确的命令接口 | 搜索前端/外部调用，标记 `@Deprecated` 并保留兼容期 |
| 工作组/机构 single 与 batch 重载 | 内部实现重复 | 单一批量命令，单项转一元素列表 | 固定现有 REST JSON 兼容 |
| 三个委托查询入口 | 查询实现重复 | 一个 DelegationQuery + 不同 Controller 适配 | 保持 URL，先只删除 Service/DAO 重复 |
| 多个 `moveUserTaskTo` 重载 | 规则和返回值不一致 | `TaskTransferCommand` | 新实现覆盖全部、筛选、指定节点语义并通过租户测试 |
| `UserTaskListDao` 重复 select/join/filter | 多份 SQL 漂移 | 共享投影和过滤模型 | 各数据库快照/集成测试通过 |
| `countFlowInstances` 与 `statFlowInstances` | 旧方法不带租户且能力被覆盖 | `FlowStatsService` | 全仓及外部调用确认，替代接口强制 topUnit |
| 版本迁移旧 SQL | schema 明显不匹配 | 新迁移服务或正式移除 | 确认是否有客户库兼容视图、完成数据迁移方案 |
| `ViewFlowController` 类名 | 命名不一致 | `FlowViewController` | Spring bean、路由、反射和扫描无影响；收益较低，可不改 |

禁止仅依据 `deprecatedFunctions.md` 的方法名静态搜索直接删除代码；该方式无法识别重载、
反射、Spring bean、脚本和外部 API 调用。

## 9. 分阶段实施计划

### 9.0 问题优先级与实施阶段的关系

第 5 节的 `P0/P1/P2` 和本节的 `Phase 0/1/2...` 是两个不同维度，不能按编号直接对应：

| 维度 | 含义 | 判断标准 |
| --- | --- | --- |
| `P0/P1/P2` | 问题严重程度和修复优先级 | P0 是安全隔离、数据正确性或确定性故障；P1 是高风险结构、逻辑完整性或性能问题；P2 是规范、命名和低风险维护问题 |
| `Phase 0/1/2...` | 实施顺序和可回滚的交付批次 | 按前置依赖、测试保护、发布风险和迁移成本安排，不代表问题等级 |

两者的主要映射关系如下：

| 问题等级 | 首次处理阶段 | 后续阶段 | 说明 |
| --- | --- | --- | --- |
| P0 租户隔离、DDE 实体归属、委托字段、任务迁移、发布字段、遗留迁移 SQL | Phase 0 | Phase 1～3 持续收敛 | Phase 0 先止血和建立测试；统一契约、Service 下沉和 DAO/schema 修复可能跨多个阶段 |
| P1 状态机、删除清理、定时任务、Service 过载、DAO 重复、查询统计重叠、脚本错误语义 | Phase 0 先补保护测试 | Phase 1～3 | P1 不全部推迟到某一个阶段；先固定不变式，再按契约、服务、DAO 顺序拆解 |
| P2 命名、日志风格、DTO 可读性、过时注释 | Phase 4～5 | — | 不阻塞 P0/P1；只有在调用审计和兼容窗口完成后才清理公共 API 或改名 |

几个容易混淆的例子：

- “P0 DDE 租户隔离”首先在 Phase 0 增加租户测试和守卫，Phase 1 再把 `topUnit` 从可写参数
  改为上下文派生字段，Phase 2 才把守卫下沉到拆分后的 Service；
- “P1 状态变更”在 Phase 0 先固定状态不变式和回归测试，Phase 1 统一命令契约，Phase 2 才抽出
  `FlowStateService`，所以它不是“等到 Phase 1 才开始”；
- “P1 定时任务”在 Phase 0 先覆盖异常和重复执行场景，Phase 3 才实现抢占、outbox 和重试；
- “P2 删除冗余 API”主要发生在 Phase 4，但如果某个重复实现阻碍 P0 修复，可以先在内部抽取
  公共方法，而不立即删除对外入口。

因此，进入下一阶段的门槛不是“该阶段编号等于问题等级”，而是上一阶段的验收标准已经满足：
Phase 0 未通过租户和确定性缺陷验收，不进入大规模 Service 拆分；Phase 1 未统一命令/查询契约，
不进行公共 API 删除。

### Phase 0：保护网和 P0 修复

目标：先把已知安全漏洞和确定性错误关闭，不调整外部 API。

任务顺序：

1. 为工作流补 JUnit/Mockito 测试包，建立 H2 或容器数据库集成测试基线；
2. 增加两个租户 A/B 的 REST、DDE、Service 测试，覆盖列表、统计、创建、提交、状态、迁移；
3. 把所有可信租户写入从 `putIfAbsent` 改为强制覆盖；
4. 增加 `WorkflowTenantGuard`，按 flow/node ID 的命令逐项校验实体归属；
5. 修复 `OptNodeParamUtil.getStringListParam` 并验证 `flowStats.groupBy`；
6. 以 DDL 为准修复 RoleRelegate 全链路和委托生效条件；
7. 重写任务迁移的校验、字段、计数和端点语义；
8. 修复流程发布字段复制、自赋值、异常吞噬和来源 ID；
9. 用特性开关关闭旧版本迁移，完成数据库验证后再启用新实现；
10. 修复 `CreateFlowOperation` 可选 Map 的 NPE，并写入可信 topUnit。

验收标准：

- 任意调用方传入租户 B 都不能在租户 A 上下文读取或修改 B 数据；
- 被禁用、过期、异租户的委托不参与待办；
- 任务迁移返回实际更新数，异租户节点导致整条命令失败并回滚；
- 发布版完整保留草稿的 warning/expire 配置；
- `flowStats` 的多字段分组不会重复或出现数组整体字符串；
- 旧 REST URL 和 DDE type 均不变化。

### Phase 1：统一命令和查询契约

目标：消除字符串 Map/JSONObject 带来的隐式协议。

任务：

1. 定义 `WorkflowExecutionContext`，字段至少包含 topUnit、applicationId、operator、locale、
   loginInfo、system 标识；
2. 为创建、提交、状态变更、任务迁移、委托、版本迁移建立 Command DTO；
3. 把 `topUnit/applicationId` 从可写业务字段改为上下文派生字段；
4. 定义流程/节点状态转换表和统一 `CommandResult`；
5. 查询统一返回空集合，统一 `beginTime/endTime`、state、moduleId 字段语义；
6. 为旧 JSON 字段提供反序列化别名，例如兼容 `formUser`，新契约使用 `fromUser`；
7. 对 PageDesc 增加 pageNo/pageSize 范围和最大页大小限制。

验收标准：核心写命令没有直接接收任意 `JSONObject`；非法状态转换有稳定错误码；旧请求契约
继续通过兼容测试。

### Phase 2：拆分 Service，保持 Controller 和 DDE 不变

目标：让业务能力和事务边界一致。

迁移顺序：

1. 从 `FlowInstManagerImpl` 先拆无状态查询：Query、Stats、View Projection；
2. 再拆变量、团队、机构和 Timer；
3. 从 `FlowTaskManagerImpl` 拆 Query、Delegation、Transfer；
4. 从 `FlowEngineImpl` 抽取纯策略：Routing、AssigneeResolver、NodeFactory；
5. 最后迁移 Execution 命令，原接口作为 Facade；
6. `FlowScriptRunTimeImpl` 改用函数注册表和受限 Context；
7. 每迁移一个服务，先让一个调用入口切换并观察，再切另一个入口。

验收标准：

- `FlowInstManagerImpl` 不再包含变量/团队/机构/统计/计时实现；
- `FlowEngineImpl` 只编排执行，不直接实现人员机构查询和所有节点构造细节；
- 新 Service 的 DAO 依赖与职责匹配；
- Facade 行为回归测试与旧实现一致。

### Phase 3：DAO、定时任务、数据完整性和性能

目标：统一查询语义并解决可扩展性问题。

任务：

1. 抽取 UserTask 的共享字段投影、join 和过滤模型，修正所有参数名；
2. 为 MySQL、PostgreSQL、Oracle/达梦、SQL Server/H2 的统计时间表达式建立集成测试；
3. 将详细列表组装改为按 flowInstId 预分组，移除双层全扫描；
4. 建立流程实例依赖清单和 `FlowInstanceCleanupService`；
5. 定时任务增加抢占状态、幂等键、单项事务、重试/死信和 outbox；
6. 评审索引：`TOP_UNIT + CREATE_TIME`、`TOP_UNIT + APPLICATION_ID + STATE`、
   `FLOW_INST_ID + NODE_STATE`、委托有效期与租户组合索引；
7. 发布和提交引入乐观锁或唯一约束冲突重试；
8. 对高频列表和统计做 explain/基准测试，禁止先全量查询后 Java 过滤。

验收标准：跨数据库结果语义一致；定时任务可重试且不重复产生副作用；删除后无未定义孤儿数据；
关键查询达到约定性能基线。

### Phase 4：兼容性废弃和删除冗余

目标：在有证据和迁移窗口的前提下减少公共面。

每个候选必须经过：

1. Java 全仓调用搜索；
2. 现代前端、DDE fixture/contract、脚本和配置搜索；
3. 外部 API 使用清单或访问日志确认；
4. 标记 `@Deprecated`，给出替代入口和迁移说明；
5. 至少一个发布周期的告警观测；
6. 删除后编译、契约、集成和回归测试全部通过。

优先删除内部重复实现，再删除 Service Facade 方法，最后才考虑 REST/DDE 公共入口。这样可以先
获得维护收益，又不把外部兼容风险提前。

### Phase 5：命名、文档和可观测性收尾

任务：

- 根据收益决定是否将 `ViewFlowController` 兼容迁移为 `FlowViewController`；
- 更新状态码、计时器、委托和脚本函数文档；
- 为创建、提交、状态转换、定时任务、迁移增加统一 traceId、flowInstId、nodeInstId、topUnit
  结构化日志；
- 清理过时注释、旧表名、已完成 TODO 和不再成立的优化文档结论；
- 将 `document/dde/组件开发规范.md` 中的租户和验证要求纳入代码评审检查表。

## 10. 测试计划

当前 `locode-platform-core` 已有 `spring-boot-starter-test` 和 JUnit/Mockito 测试，但没有
工作流领域测试。建议新增以下测试层次：

| 层次 | 重点用例 |
| --- | --- |
| 纯单元测试 | 状态转换表、路由条件、`getStringListParam`、时间分组表达式、脚本函数参数 |
| Service 测试 | 发布字段复制、任务迁移计数/回滚、委托有效性、删除依赖清单 |
| DAO 集成测试 | 两租户隔离、待办 union、委托 join、Query/Stats 过滤与分页、多数据库方言 |
| Controller 测试 | 客户端伪造 topUnit/applicationId、批量 ID 逐项授权、旧 DTO 别名 |
| DDE 契约测试 | 11 个 Operation 的必填参数、可信租户、结果数据集、错误码；不重复测试 Web 管理员/用户权限 |
| 并发测试 | 同一节点重复提交、并发发布、定时任务多实例抢占、重复事件 |

必须优先固定的核心不变式：

1. 一个执行上下文只能访问同一 `topUnit`；
2. 节点所属流程、流程所属应用和定义所属租户必须一致；
3. 完成/终止流程不能再次提交普通节点；
4. 同一节点的有效提交只成功一次；
5. 委托必须处于启用状态、有效期内并属于同一租户；
6. 删除、迁移、发布要么完整成功，要么完整回滚；
7. 查询与统计在相同过滤条件下总量一致。

## 11. 发布、回滚和风险控制

- 安全修复先小批发布，增加跨租户拒绝计数和错误日志，但日志不得记录敏感参数；
- 新旧 Service 在 Facade 后可短期并存，使用配置选择实现，禁止双写无幂等数据；
- 状态机切换前做线上状态分布扫描，发现未知状态先治理数据；
- 委托字段修复必须配套 schema 检查/迁移脚本和回滚脚本；
- 定时任务改造先以 shadow scan 对比扫描结果，再启用新消费者；
- 删除 API 前保留访问监控；一旦发现外部调用，恢复适配器而不是恢复重复业务实现；
- 数据删除改造默认保守：无法确认归档策略的数据先保留并告警。

## 12. 建议的首批变更集

为了让每个提交可审阅、可回滚，建议按以下独立变更集执行：

1. `test(workflow): 建立租户和状态机测试基线`；
2. `fix(workflow): 强制覆盖可信租户并增加服务层租户守卫`；
3. `fix(dde): 修复字符串列表参数解析和可选工作流参数 NPE`；
4. `fix(workflow): 对齐任务委托实体与数据库契约`；
5. `fix(workflow): 重写任务迁移校验和准确计数`；
6. `fix(workflow): 修复流程发布字段复制和并发版本分配`；
7. `refactor(workflow): 提取 FlowQueryService 和 FlowStatsService`；
8. `refactor(workflow): 提取状态、计时和运行时上下文服务`；
9. `refactor(workflow): 拆分路由、节点构造和人员解析`；
10. `refactor(workflow): 废弃并清理已验证无调用的重复接口`。

首批不应包含 Controller 路径重命名、全量包移动或一次性重写 `FlowEngineImpl`。这些变化难以和
安全/逻辑修复同时验证，也会显著增加回滚成本。

## 13. 完成定义

本轮工作流优化只有同时满足以下条件才算完成：

- 六类 Controller 和 11 个 DDE Operation 均通过统一可信上下文进入 Service；
- Controller 使用 Web 权限、DDE 使用业务角色权限，租户隔离在 Controller、DDE、Service、DAO 四层都有明确约束；
- 流程/节点状态变更只通过统一状态策略；
- 委托、迁移、发布、版本迁移没有已知字段/schema 漂移；
- Query/Stats/View 底层规则统一，外部入口保持各自场景；
- 核心 Service 已按定义、执行、任务、管理、上下文、查看拆分；
- 冗余只在完成调用审计和兼容期后删除；
- 工作流领域核心不变式、并发和跨租户场景有自动化测试；
- 文档、DDE 契约和实际代码字段保持一致。
