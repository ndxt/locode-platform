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

- 已确认项目尚未正式上线：保留未涉及本轮问题的 REST URL 和 DDE 类型，但对已确认的错误契约直接修改，
  不增加兼容别名、适配器或兼容窗口；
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
| `FlowDefineController` | 25 | 草稿、版本、发布、启停、回收、复制及设计器元数据 | 主边界合理；写入归属字段和批量授权存在风险；设计器参考数据与定义命令混合 | 内部拆为定义命令、定义查询、发布器、设计器元数据服务；未涉及问题的 URL 暂保留 |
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
- `TaskMove.formUser` 是拼写错误，直接改为 `fromUser`；前后端契约同步修改，不保留旧字段。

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
- 保持现有函数名和脚本语言的业务含义；错误字段和未知函数直接失败，不增加旧字段兼容适配。

### 5.16 P2：编码规范和命名一致性

- 实际类名 `ViewFlowController` 与约定的 `FlowViewController`、其他 `Flow*Controller` 风格不一致；
- `TaskMove.formUser` 是对外 DTO 拼写错误；
- `FlowTaskManagerImpl` 使用 Lombok `@Slf4j`，与本模块手动 SLF4J 风格不一致；
- 多处以 `JSONObject/JSONArray` 直接作为写命令，字段只能在运行期发现错误；
- `FlowInfo.isDeleted()` 自定义 getter 与 Lombok 布尔属性规则叠加，序列化语义需要测试固定；
- 注释中仍混有旧表名、旧状态说明和 TODO，容易误导维护者。

项目尚未上线，命名错误直接修复并同步全仓引用；删除或改名之前仍需完成全仓、前端、fixture、脚本和反射引用搜索，
但不设置上线兼容窗口，也不保留旧 JSON 字段。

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
controller / dde operation（契约适配层）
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

现有 `FlowEngine`、`FlowInstManager`、`FlowTaskManager` 在重构期间作为 Facade，委派到新服务；
对于同一错误契约，Controller、DDE 和前端必须在同一变更集中直接切换。

## 8. 冗余代码和 API 清理矩阵

以下是候选项，不是立即删除清单：

| 候选 | 重复/问题 | 目标替代 | 删除前置条件 |
| --- | --- | --- | --- |
| `FlowModuleManagerImpl` 四组 `list*ForMap` | 算法完全相同 | 私有通用合并策略或明确的四个薄方法 | 补空模块、无通用模块、结果顺序测试 |
| `FlowInstManager` 中 Query/Stats 方法 | 与实例命令混在同一接口 | `FlowQueryService`、`FlowStatsService` | Controller 与 DDE 均切换，全仓确认无引用后直接删除 Facade 方法 |
| `ViewFlowManager.statNodeInstance` 与新统计 DAO | 统计规则分叉 | `FlowStatsService` | 对齐现有 `queryType` 响应和新 groupBy 契约 |
| 通用 `instance/state` 与 suspend/activate/stop | 状态入口重叠 | 明确的命令接口 | 搜索前端、fixture、脚本和反射调用，确认无引用后直接删除 |
| 工作组/机构 single 与 batch 重载 | 内部实现重复 | 单一批量命令，单项转一元素列表 | 同一变更集中同步调用方并删除重复入口 |
| 三个委托查询入口 | 查询实现重复 | 一个 DelegationQuery + 不同 Controller 适配 | 保持 URL，先只删除 Service/DAO 重复 |
| 多个 `moveUserTaskTo` 重载 | 规则和返回值不一致 | `TaskTransferCommand` | 新实现覆盖全部、筛选、指定节点语义并通过租户测试 |
| `UserTaskListDao` 重复 select/join/filter | 多份 SQL 漂移 | 共享投影和过滤模型 | 各数据库快照/集成测试通过 |
| `countFlowInstances` 与 `statFlowInstances` | 旧方法不带租户且能力被覆盖 | `FlowStatsService` | 全仓及外部调用确认，替代接口强制 topUnit |
| 版本迁移旧 SQL | schema 明显不匹配 | 当前 schema 的迁移实现或正式移除 | 以当前 DDL 为准完成集成验证；项目未上线，不考虑客户库兼容视图 |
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
| P0 明确缺陷 | Phase 0 | Phase 2～4 只做结构收敛 | Phase 0 必须完成实际修复和回归测试，不能仅用特性开关或后续重构代替关闭问题 |
| P1 中可独立验证的行为/数据缺陷 | Phase 1 | Phase 2～4 只做结构收敛 | 先修状态校验、删除完整性、SQL 参数、空值分页和脚本错误语义，再开始架构重构 |
| P1 中本身属于结构问题的项目 | Phase 2～4 | — | 5.10、5.11、5.13 等不能靠局部补丁真正解决，进入明确缺陷关闭后的重构阶段 |
| P2 命名、日志风格、DTO 可读性、过时注释 | Phase 5～6 | — | 不阻塞 P0/P1；完成全仓引用审计后直接清理公共 API 或改名，不设置兼容窗口 |

原计划的覆盖评估如下：

- 原 Phase 0 可以直接覆盖 5.1～5.5，但 5.6 的并发发布没有进入验收标准，5.7 只有关闭入口，
  没有要求完成“修复或正式废弃”的决策闭环；
- 原 Phase 1 部分覆盖 5.1、5.2、5.4、5.8、5.12、5.14、5.16，但主要工作已经是 Command DTO、
  ExecutionContext 等契约重构；
- 原 Phase 1 没有直接处理 5.9 的删除完整性、5.12 中已确认的 SQL 参数拼写错误，以及 5.14 的
  假分页和组装复杂度；
- 因此原顺序会出现“P0/P1 明确问题尚未关闭，已经开始改契约和拆服务”的情况。

调整后的原则是：Phase 0 和 Phase 1 都属于“缺陷修复阶段”；Phase 2 才是重构起点。
Phase 0 的 5.1～5.7 未全部关闭，不进入 Phase 1；Phase 1 中可独立验证的 P1 行为/数据问题未关闭，
不进入命令契约和 Service 拆分。

### 9.1 第 5 节问题覆盖矩阵

| 问题 | Phase 0 | Phase 1 | 重构阶段 | 处理结论 |
| --- | --- | --- | --- | --- |
| 5.1 租户条件可被覆盖 | 主修复 | — | Phase 2 将租户改为上下文派生 | Phase 0 必须关闭 |
| 5.2 DDE 租户/实体归属 | 主修复 | — | Phase 2～3 下沉到新 Service | Phase 0 必须关闭；不涉及重复业务角色授权 |
| 5.3 RoleRelegate 字段漂移 | 全量修复 | — | — | Phase 0 必须完成 DDL、PO、DAO、Service、SQL 一致性 |
| 5.4 任务迁移错误 | 全量修复，直接统一为 `fromUser` | — | Phase 3 再抽 Transfer Service | Phase 0 必须关闭 |
| 5.5 列表参数重复解析 | 全量修复 | — | — | Phase 0 必须关闭 |
| 5.6 定义创建/发布/复制错误 | 全量修复，含并发版本分配 | — | — | Phase 0 必须关闭 |
| 5.7 遗留版本迁移 SQL | 修复并测试，或正式废弃并返回明确错误 | — | — | 不能只临时关闭后继续保留未知状态 |
| 5.8 状态变更规则 | — | 修复非法状态、联动和返回语义 | Phase 2～3 抽统一状态服务 | Phase 1 先关闭可观察行为错误 |
| 5.9 删除依赖不完整 | — | 按 DDL 清单补完整事务删除/保留策略 | Phase 4 再抽 Cleanup Service | Phase 1 必须关闭数据完整性问题 |
| 5.10 定时任务事务/副作用 | 只补失败与重复执行测试 | 只做必要止损 | Phase 4 完成抢占、outbox、重试 | 本身是结构问题，不能宣称 Phase 1 已完全解决 |
| 5.11 核心 Service 过载 | — | — | Phase 3 | 纯结构问题，明确缺陷关闭后处理 |
| 5.12 DAO 查询契约不统一 | — | 修拼写、必填租户并直接统一参数名 | Phase 4 再抽公共 SQL 模型 | Phase 1 先关闭已确认查询错误 |
| 5.13 Query/Stats/View 重叠 | — | — | Phase 2～3 | 纯结构问题，外部入口不提前删除 |
| 5.14 空值、分页、复杂度 | — | 修空集合、真分页和 Map 分组组装 | Phase 2 统一查询 DTO | Phase 1 关闭可验证行为/性能问题 |
| 5.15 脚本错误语义 | — | 明确未知函数/参数错误并直接启用严格语义 | Phase 3 再改函数注册表 | Phase 1 先让错误可观察、可测试 |
| 5.16 编码规范和命名 | — | 仅随缺陷修复处理触及代码 | Phase 5～6 | 不为改名提前破坏外部契约 |

### Phase 0：保护网和 P0 明确缺陷修复

目标：完整关闭 5.1～5.7，不调整外部 REST URL 和 DDE type，不把问题留给后续重构。

任务顺序：

1. 针对 5.1～5.7 建立单元、DAO/Service 集成和两租户 A/B 回归测试；
2. 修复 5.1：所有可信租户改为无条件覆盖，写请求中的 topUnit/applicationId 以数据库归属为准；
3. 修复 5.2：DDE 从 `DataOptContext` 写入可信 topUnit，按 flow/node ID 校验实体租户，并修复
   `CreateFlowOperation` 可选 Map NPE；不在 Operation 中重复业务角色授权；
4. 修复 5.3：以实际 DDL 为准统一 RoleRelegate 的 ID、状态、更新人、更新时间、排序、保存方法和
   委托 SQL，启用状态和租户必须参与待办匹配；
5. 修复 5.4：统一任务迁移语义、字段、租户/应用逐项校验、实际更新计数和事务回滚，直接使用
   `fromUser`，同步修改前端和后端契约；
6. 修复 5.5：把 `getStringListParam` 改为互斥分支，覆盖 JSONArray、Collection、标量和 null；
7. 修复 5.6：修正自赋值、发布字段复制、异常吞噬、sourceId，并通过唯一约束、锁或冲突重试解决
   并发版本分配；
8. 修复 5.7：按当前表/列重写并通过集成测试；若功能已废弃则直接删除入口或返回明确“不支持”错误，
   不能继续执行遗留 SQL；
9. 执行 5.1～5.7 的回归测试，并逐项记录“问题、修改、测试”。

验收标准：

- 5.1、5.2：租户 A 上下文不能读取或修改租户 B 数据，DDE 不重复 Web/业务角色权限判断；
- 5.3：PO、DAO、Service 与 DDL 字段一致，被禁用、过期、异租户委托不参与待办；
- 5.4：任务迁移返回实际更新数，任一越界或非法节点导致整条命令失败并回滚；
- 5.5：`flowStats` 多字段分组无重复项和数组整体字符串；
- 5.6：发布版完整保留配置，并发发布不会生成相同版本或覆盖数据；
- 5.7：线上不存在仍会执行遗留表名 SQL 的有效入口；
- 未涉及本轮问题的 REST URL 和 DDE type 暂保持不变；`fromUser` 等错误字段不保留旧别名；5.1～5.7 都有对应自动化测试。

### Phase 1：P1 明确行为和数据完整性修复

目标：先修复 P1 中可以独立验证的行为、数据和查询错误；不拆 Service，不删除公共 API。

任务：

1. 为 5.8、5.9、5.12、5.14、5.15 建立行为回归测试，并为 5.10 建立批次失败和重复执行测试；
2. 修复 5.8 的直接行为问题：限制合法状态值和转换路径，统一流程/节点/计时联动规则、返回语义和
   错误码；暂时可在现有 Facade 内实现，不在本阶段拆 `FlowStateService`；
3. 修复 5.9：根据 DDL 和保留策略列出所有依赖，在同一事务中完整清理或明确保留，覆盖单条和批量
   删除以及子流程引用；
4. 修复 5.12 的确定性查询错误：`nodeName_in/nodeNames_in` 等拼写不一致、缺少必填 topUnit、
   同义参数漂移；直接统一参数名称并同步所有仓库调用方，不保留旧参数别名；
5. 修复 5.14：集合查询统一返回空集合，模块定义列表实现真实分页，详细列表使用按 flowInstId 分组的
   Map 线性组装，并限制 pageNo/pageSize 范围；
6. 修复 5.15 的可观察行为：未知函数、括号/参数错误不再与“无返回值”共用 null；直接启用严格错误语义，
   函数注册表重构留到 Phase 3；
7. 对 5.10 只做必要止损：单项失败不能中断整批、记录可重试状态、增加重复执行保护；完整的事务拆分、
   outbox、重试/死信属于 Phase 4；
8. 执行 Phase 0 全量回归和本阶段新增测试，确认直接修复没有改变已有有效流程语义。

验收标准：

- 任意状态字符串不能直接写入，非法转换有稳定错误，合法暂停/恢复/终止联动一致；
- 删除流程实例后不存在未定义的孤儿数据，明确要求保留的数据有文档和测试；
- 已确认的待办 SQL 参数错误全部修复，所有入口强制租户条件；
- 空查询不返回 null，分页结果与 totalRows 一致，详细列表不再做双层全扫描；
- 脚本语法/函数错误可区分、可定位、可测试；
- 定时任务单项失败不影响整批，重复执行不会重复完成同一业务动作；
- Phase 0 和 Phase 1 的明确缺陷全部关闭后，才允许进入架构重构。

### Phase 2：统一命令和查询契约（重构起点）

目标：在行为已经由测试固定后，消除字符串 Map/JSONObject 带来的隐式协议。

任务：

1. 定义 `WorkflowExecutionContext`，字段至少包含 topUnit、applicationId、operator、locale、
   loginInfo、system 标识；
2. 为创建、提交、状态变更、任务迁移、委托、版本迁移建立 Command DTO；
3. 把 `topUnit/applicationId` 从可写业务字段改为上下文派生字段；
4. 将 Phase 1 已验证的状态规则映射为类型化命令和统一 `CommandResult`；
5. 为查询建立类型化条件，统一 `beginTime/endTime`、state、moduleId 字段语义；
6. 旧 JSONObject、Map 和错误 JSON 字段不再保留兼容适配器；直接切换到新的类型化契约，不再承载业务规则。

验收标准：核心写命令不再直接接收任意 `JSONObject`；所有仓库内调用方使用新契约并通过契约、集成和回归测试。

### Phase 3：拆分 Service，保持 Controller 和 DDE 不变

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

### Phase 4：DAO、定时任务、数据完整性和性能重构

目标：在已修复查询错误和删除完整性的基础上，消除重复实现并解决可扩展性问题。

任务：

1. 在 Phase 1 参数行为不变的前提下，抽取 UserTask 的共享字段投影、join 和过滤模型；
2. 为 MySQL、PostgreSQL、Oracle/达梦、SQL Server/H2 的统计时间表达式建立集成测试；
3. 将 Phase 1 已验证的删除策略抽取为 `FlowInstanceCleanupService`；
4. 定时任务增加抢占状态、幂等键、单项事务、重试/死信和 outbox；
5. 评审索引：`TOP_UNIT + CREATE_TIME`、`TOP_UNIT + APPLICATION_ID + STATE`、
   `FLOW_INST_ID + NODE_STATE`、委托有效期与租户组合索引；
6. 为提交等并发写路径引入乐观锁或唯一约束冲突重试；
7. 对高频列表和统计做 explain/基准测试，禁止先全量查询后 Java 过滤。

验收标准：跨数据库结果语义一致；定时任务可重试且不重复产生外部副作用；重构后的删除策略与
Phase 1 行为一致；关键查询达到约定性能基线。

### Phase 5：调用审计和删除冗余

目标：在完成全仓调用审计后直接减少公共面。项目尚未上线，不设置发布周期、弃用窗口或兼容适配器。

每个候选必须经过：

1. Java 全仓调用搜索；
2. 现代前端、DDE fixture/contract、脚本和配置搜索；
3. 外部 API 使用清单或访问日志确认；
4. 对仍有调用的接口先完成调用方迁移，给出替代入口和迁移说明；
5. 删除后编译、契约、集成和回归测试全部通过。

优先删除内部重复实现，再删除 Service Facade 方法，最后才考虑 REST/DDE 公共入口。这样可以先
获得维护收益，并以全仓调用审计和自动化测试控制变更风险。

### Phase 6：命名、文档和可观测性收尾

任务：

- 根据收益决定是否将 `ViewFlowController` 直接重命名为 `FlowViewController`，并同步 Spring bean、路由、反射和前端引用；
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

## 12. 建议的变更集顺序

### 12.1 Phase 0：P0 缺陷修复变更集

1. `test(workflow): 建立 P0 租户与数据正确性测试基线`；
2. `fix(workflow): 修复 5.1 可信租户覆盖问题`；
3. `fix(workflow): 修复 5.2 DDE 租户与实体归属校验`；
4. `fix(dde): 修复 5.5 字符串列表解析和工作流可选参数 NPE`；
5. `fix(workflow): 修复 5.3 任务委托字段和生效规则`；
6. `fix(workflow): 修复 5.4 任务迁移校验与准确计数`；
7. `fix(workflow): 修复 5.6 定义发布复制与并发版本分配`；
8. `fix(workflow): 关闭 5.7 遗留版本迁移 SQL 问题`；
9. `test(workflow): 完成 5.1 至 5.7 回归验收`。

### 12.2 Phase 1：P1 明确问题修复变更集

1. `test(workflow): 建立状态删除查询与脚本行为基线`；
2. `fix(workflow): 修复 5.8 非法状态和联动规则`；
3. `fix(workflow): 修复 5.9 流程实例删除完整性`；
4. `fix(workflow): 修复 5.12 待办 SQL 参数与租户条件`；
5. `fix(workflow): 修复 5.14 空值分页和列表组装复杂度`；
6. `fix(workflow): 修复 5.15 脚本错误不可观察问题`；
7. `fix(workflow): 对 5.10 定时任务批次失败和重复执行进行止损`；
8. `test(workflow): 完成 Phase 0 和 Phase 1 全量回归验收`。

### 12.3 缺陷关闭后的重构变更集

1. `refactor(workflow): 统一执行上下文和命令查询契约`；
2. `refactor(workflow): 提取 FlowQueryService 和 FlowStatsService`；
3. `refactor(workflow): 提取状态任务计时和运行时上下文服务`；
4. `refactor(workflow): 拆分路由节点构造和人员解析`；
5. `refactor(workflow): 重构待办 SQL 和定时任务副作用边界`；
6. `refactor(workflow): 废弃并清理已验证无调用的重复接口`。

Phase 0 和 Phase 1 不包含 Controller 路径重命名、全量包移动或一次性重写 `FlowEngineImpl`。
这些结构变化只有在明确缺陷的验收测试全部通过后才开始。

## 13. 完成定义

本轮工作流优化只有同时满足以下条件才算完成：

- 5.1～5.7 在 Phase 0 实际关闭，5.8、5.9、5.12、5.14、5.15 的直接问题在 Phase 1 实际关闭；
- 六类 Controller 和 11 个 DDE Operation 均通过统一可信上下文进入 Service；
- Controller 使用 Web 权限、DDE 使用业务角色权限，租户隔离在 Controller、DDE、Service、DAO 四层都有明确约束；
- 流程/节点状态变更只通过统一状态策略；
- 委托、迁移、发布、版本迁移没有已知字段/schema 漂移；
- Query/Stats/View 底层规则统一，外部入口保持各自场景；
- 核心 Service 已按定义、执行、任务、管理、上下文、查看拆分；
- 冗余只在完成调用审计后删除，不保留兼容期或兼容适配器；
- 工作流领域核心不变式、并发和跨租户场景有自动化测试；
- 文档、DDE 契约和实际代码字段保持一致。
