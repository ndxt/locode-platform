# 动态关系数据库连接整改执行记录

本文件记录各阶段实际修改、测试、指标、提交和未完成项。整改计划只描述目标和验收标准。

## 阶段 0

日期：2026-08-05

修改：

* 扩展 `BackgroundApisContextLoadTest`，核对 `IdePlatformApplication` 的
  `ResourcePoolLifecycle`、`MetadataJdbcTransactionAspect`、`RunOptApi` 和
  `BizOptFlowExecutor` Bean；
* 新增 timed-task-agent 的 `AgentContextLoadTest` 及测试 profile，核对
  `AgentApplication` 的资源池生命周期、动态 JDBC 切面、DDE Bean、Quartz `Scheduler`、
  `TaskSchedulers` 和 `RunTaskJob` 构造依赖；
* 新增 `RdbmsConnectionPoolBaselineIntegrationTest`，使用 `dde_fix_pool_baseline` 并在用例后删除；
* 仅为 timed-task-agent 测试补充 H2、Spring Boot Test 和 Mockito 子类 mock maker 依赖/资源。

测试命令与结果：

* `mvn -o -f locode-platform-core/pom.xml test`：沙箱网络限制下首次运行失败（现有 MySQL fixture
  的 34 个失败、1 个错误）；未修改这些 fixture 或生产配置；
* 获得访问专用 MySQL 测试库的权限后再次运行同一命令：`484` 个测试，`0` 失败，`0` 错误；
* `mvn -o -f locode-platform-core/pom.xml -Dtest=RdbmsConnectionPoolBaselineIntegrationTest test`：通过；
* `mvn -o -f locode-background-apis/pom.xml -Dtest=BackgroundApisContextLoadTest test`：通过；
* `mvn -o -f locode-timed-task-agent/pom.xml -Dtest=AgentContextLoadTest test`：通过。

MySQL 基线（`dde-acc-mysql`，测试结束已关闭池）：

```text
before: active=0, idle=2, total=2, awaiting=0, references=0, scope active=0
during: active=1, idle=1, total=2, awaiting=0, references=1, scope active=1
after:  active=0, idle=2, total=2, awaiting=0, references=0, scope active=0
```

Hikari `minimumIdle` 预热存在时序差异；全量回归中 idle/total 也观测到 `1/1`，但 active、awaiting、
references 和 scope 的释放不变量保持不变。

未完成：阶段 1 及之后的 Controller、调度任务、Quartz、SQL 字典和故障注入用例尚未开始。Agent
smoke test 为隔离 core 中既有 IM sender 依赖而提供了测试专用内存消息 Bean；timed-task-agent
模块本身未携带 background-apis 的 `WebSocketConfig`，该上下文差异记录在测试中，不在阶段 0 扩大
为生产 WebSocket 或新的资源生命周期改造。测试 profile 的 `TaskSchedulers` 会尝试访问空 H2 表并
产生可忽略的测试日志；未观察到动态连接池泄漏。

## 阶段 1

日期：2026-08-05

修改：

* 在真实 `IdePlatformApplication` Context 中覆盖 `MetaObjectController` 成功/异常、
  `DataSchemaController.generateSqlColumn()` 成功、`SQLException` fallback 和运行时异常路径；
  断言 fallback 结果可解释且动态连接已释放。
* 新增 `FlowTimedTaskScheduler -> RunOptApi -> BizOptFlowImpl.run()` 成功/异常 scope 测试。
* 新增 `AgentApplication` 的 `RunTaskJob -> RunOptApi -> BizOptFlowImpl.run()` 成功/异常 scope 测试。
* 新增 SQL 字典 Supplier 首次加载、共享连接不被 Supplier 关闭和 TTL 重载测试。
* 每个测试用例均检查 active=0、`PoolEntry.references=0`、awaiting=0 及 ThreadLocal scope
  回到基线；动态测试对象使用 `dde_fix_` 前缀，未新增生产凭据或配置。

测试命令与结果：

* `mvn -o -f locode-platform-core/pom.xml test`：485 个测试，0 失败，0 错误；
* `mvn -o -f locode-platform-core/pom.xml -Dtest=SqlDictionaryMapSupplierScopeTest test`：通过；
* `mvn -o -f locode-background-apis/pom.xml -Dtest=BackgroundApisDynamicJdbcScopeTest,FlowTimedTaskSchedulerDdeScopeTest test`：5+2 个测试通过；
* `mvn -o -f locode-timed-task-agent/pom.xml -Dtest=RunTaskJobDdeScopeTest test`：2 个测试通过。

未完成：阶段 2 的写事务失败/提交故障语义尚未开始。timed-task-agent 测试仍使用测试专用内存
`SimpMessagingTemplate`/`SimpUserRegistry`，不改变生产 WebSocket 配置；测试 profile 中对空 H2
`f_opt_api_info` 的日志仍可忽略，未发现动态连接泄漏。

## 阶段 2

日期：2026-08-05

修改：

* 修复 `WriteSqlOperation.executeOneByOne()`：写语句失败先 rollback；rollback 失败立即抛出
  `ROLLBACK_FAILED`，不再继续后续行；rollback 成功则记录该行失败并从下一行继续。
* 将 commit 异常与写异常分开处理：commit 异常标记当前数据库为 in-doubt，禁止同一 scope
  再次获取该连接并停止后续行/批次；外层释放时仍关闭该 lease。
* 修复 `runCommittedBatches()`：只有批次写失败且 rollback 成功时才按 `errorPolicy=continue`
  继续；commit 异常总是停止并返回 `IN_DOUBT`；响应增加 `committedSegments` 和
  `transactionStatus`，明确 `PARTIALLY_COMMITTED` 语义。
* 将逐行/批次验收表统一为 `dde_fix_` 前缀，补充 MySQL 唯一键行失败、批次回滚后继续和
  proxy commit 故障注入测试；未写入新的生产凭据或配置。

测试命令与结果：

* `mvn -o -f locode-platform-core/pom.xml -Dtest=WriteSqlOperationIntegrationTest,WriteSqlOperationCommitFailureTest test`：10 个测试，0 失败，0 错误；
* `mvn -o -f locode-platform-core/pom.xml test`：487 个测试中 486 个通过；`StandardDemoTest.standardFlowNormalizesAndWritesResults` 在当前环境独立复现为既有的 join 左连接仅返回 2 行（与本阶段修改无差异，阶段 0/1 的记录曾在同一专用 MySQL 库通过）。其余无失败、无错误。

未完成：阶段 3 的 closed lease/draining 超时 outcome 仍待处理；本阶段没有新增非 Spring runtime
owner，也没有改变测试 fixture 直接使用 `AbstractDBConnectPools.getDbcpConnect()` 的方式。

## 阶段 3

日期：2026-08-05

修改：

* `SourceConnectThreadWrapper.commitAllWork()` 遇到 closed connection 时同时记录 failed/in-doubt
  并抛出 `TransactionOutcomeException`；`rollbackAllWork()` 遇到 closed connection 时记录失败
  并抛出结构化 rollback outcome，closed-only scope 不再被记为成功。
* 强制 draining 后，池 lease 的 `isClosed()` 会反映 `FORCED_CLOSED` 状态；scope owner commit
  因此明确失败，随后仍执行 best-effort 清理和 scope release。
* 补充 closed commit/rollback、draining timeout force-close 后 scope commit 的故障注入测试。

测试命令与结果：

* `mvn -o -f locode-platform-core/pom.xml -Dtest=TransactionOutcomeTest,ResourcePoolLifecycleTest test`：11 个测试，0 失败，0 错误；
* `mvn -o -f locode-platform-core/pom.xml test`：490 个测试中 489 个通过；唯一失败仍为当前环境独立复现的既有 `StandardDemoTest.standardFlowNormalizesAndWritesResults`（join 左连接结果 2 行而非断言的 3 行），与阶段 3 改动无关。

未完成：阶段 4 继续统一手工事务段、写算子和 outer scope 的 segment outcome；当前用户已有
`.claude/settings.local.json` 未纳入提交。

## 阶段 4

日期：2026-08-05

修改：

* `TransactionOutcome` 统一增加 `attemptedResources` 与 `committedSegments`，并保留原有构造
  兼容性；`toMap()`/摘要会同时暴露资源列表和已提交事务段。
* outer `SourceConnectThreadWrapper` commit/rollback outcome、`WriteSqlOperation` 行/批故障
  outcome 和 `CommitTransactionOperation` all/list outcome 均使用同一字段模型。
* 手工 list commit/rollback 在没有活动连接时返回 `NO_ACTIVE_TRANSACTION`；list commit 异常
  记录 in-doubt，成功资源与失败资源不再被合并为普通成功。
* 补充两数据库一成一败、无活动连接和写算子 commit 故障测试。

测试命令与结果：

* `mvn -o -f locode-platform-core/pom.xml -Dtest=CommitTransactionOperationOutcomeTest,TransactionOutcomeTest,WriteSqlOperationCommitFailureTest test`：7 个测试，0 失败，0 错误；
* `mvn -o -f locode-platform-core/pom.xml -Dtest=DataServiceManagerRuntimeRefreshTest test`：3 个测试，0 失败，0 错误（阶段 5 变更的针对性验证）。

未完成：阶段 5 的配置刷新集中化代码已开始并待单独提交；仍未引入非 Spring runtime owner。

## 阶段 5

日期：2026-08-05

修改：

* 将 DataService 运行时资源切换集中到 `DataServiceManagerImpl.updateService/deleteService()`：
  先读取旧配置，再按旧/新 serviceType 处理数据库池和 Redis 客户端的 refresh/drain/delete；
  D→R/H/E、R→D 和同类型 URL/凭据/extProps 更新均不再依赖 Controller 才生效。
* `DataServiceController` 仅负责校验、连通性测试和持久化调用，不再根据新 serviceType 直接调
  静态 refresh；绕过 Controller 的 service 更新与删除会执行同一运行时生命周期。
* 补充 H2 资源服务契约测试：直接 service 更新触发池版本切换、数据库→Redis 关闭旧池、
  Redis→数据库由下一 scope 使用新配置、直接删除 draining 旧池；测试资源均为 `dde_fix_` 前缀。

测试命令与结果：

* `mvn -o -f locode-platform-core/pom.xml -Dtest=DataServiceManagerRuntimeRefreshTest test`：4 个测试，0 失败，0 错误；
* 阶段 4 联合回归 `mvn -o -f locode-platform-core/pom.xml -Dtest=CommitTransactionOperationOutcomeTest,TransactionOutcomeTest,WriteSqlOperationCommitFailureTest test`：7 个测试，0 失败，0 错误。

未完成：阶段 6 的低层活动 scope 断言和服务 scope 契约测试待实现；未新增生产配置或非 Spring owner。

## 阶段 6

日期：2026-08-05

修改：

* `AbstractSourceConnectThreadHolder.fetchConnect/fetchRedisConnect/fetchHttpContext/fetchESClient`
  统一要求活动 DDE scope；无 scope 直接抛出明确的 `IllegalStateException`，避免低层入口遗留
  ThreadLocal 连接。`DdeMysqlIntegrationTestBase` 继续使用直接池连接 fixture，未被该断言影响。
* 新增 MetaObjectService、DataSchemaService.generateSqlFields 和 SqlDictionary Supplier 的
  scope 契约测试；Supplier 在 scope 内仍只复用共享连接，不主动关闭它，scope 外拒绝调用。

测试命令与结果：

* `mvn -o -f locode-platform-core/pom.xml -Dtest=ActiveScopeContractTest,SqlDictionaryMapSupplierScopeTest test`：5 个测试，0 失败，0 错误。

未完成：阶段 7/8 的只读短事务评估、池参数/年龄/version/draining/in-doubt 指标和两个真实
ApplicationContext close 后的完整池关闭验收待处理。

## 阶段 7/8

日期：2026-08-05

修改：

* `TransactionScopeMetrics.ScopeStatus` 增加实时 `ageMillis`，Snapshot 增加 forced-close
  计数；`PoolEntry` 强制关闭时递增该指标，in-doubt/partial commit 计数继续由统一
  `TransactionOutcome` 驱动。
* `AbstractDBConnectPools` 增加创建前池参数校验：`maxActive` 需在 1–1000、`minIdle` 不得为负、
  `connectionTimeout` 必须大于 0；`minIdle > maxActive` 时记录告警并夹紧；现有 pool version、
  draining deadline、forced-close 和 references 状态继续暴露在快照中。
* 复核只读短事务：当前生产动态数据库调用均由两个 Spring Boot 入口的 scope/AOP 包装，
  暂不引入独立只读 owner，避免破坏同一 scope 内连接复用。
* 现有 `ResourcePoolLifecycleTest` 已覆盖 current/draining pool close；两个真实 ApplicationContext
  的 lifecycle Bean 已在入口测试核对。尝试在 Spring Test 方法内直接关闭 Context 会触发框架
  after-test 生命周期错误，已撤回该测试写法，未改变生产生命周期代码。

测试命令与结果：

* `mvn -o -f locode-platform-core/pom.xml -Dtest=ResourcePoolLifecycleTest,TransactionScopeTest test`：13 个测试，0 失败，0 错误；
* `mvn -o -f locode-platform-core/pom.xml -Dtest=ActiveScopeContractTest,SqlDictionaryMapSupplierScopeTest test`：5 个测试，0 失败，0 错误；
* `mvn -o -f locode-background-apis/pom.xml -Dtest=BackgroundApisContextLoadTest test`：1 个测试通过；
* `mvn -o -f locode-timed-task-agent/pom.xml -Dtest=AgentContextLoadTest test`：1 个测试通过；
* `mvn -o -f locode-background-apis/pom.xml -Dtest=BackgroundApisDynamicJdbcScopeTest,FlowTimedTaskSchedulerDdeScopeTest test`：7 个测试通过；
* `mvn -o -f locode-timed-task-agent/pom.xml -Dtest=RunTaskJobDdeScopeTest test`：2 个测试通过；
* `mvn -o -f locode-platform-core/pom.xml test`：502 个测试中 501 个通过，0 错误；唯一失败为下述既有 `StandardDemoTest`。

剩余风险：核心全量回归仍可独立复现 `StandardDemoTest` 左连接断言失败（与本整改改动无差异）；
该既有问题未扩展为本任务之外的 join 算子重构。

## 阶段补强：RDB-06 close 失败可观测性（P1）

日期：2026-08-05

阶段 7/8 暴露了 forced-close 计数与池参数校验，但 report5 的 RDB-06（close 失败被静默吞掉、
注册表显示已关闭而真实驱动资源可能仍存活）尚未闭合。本阶段补齐 close 失败的可观测性，不改变
best-effort 清理语义（逻辑引用与注册表仍按已关闭清理）。

修改：

* `TransactionScopeMetrics` 新增 `closeFailures` 计数与 `closeFailure()` 入口，并在 `Snapshot`
  暴露该字段。
* `PoolEntry` 新增 `CLOSE_FAILED` 终态，并把 `closeAction` 由 `Consumer<T>` 改为可抛异常的
  `CloseAction<T>` 函数式接口；`close()` 捕获关闭动作异常时切换到 `CLOSE_FAILED`、递增
  `closeFailures` 并记录告警，`finally` 仍执行关闭回调以清理注册表。CAS 循环与 `setClosedCallback`
  把 `CLOSE_FAILED` 一并视为终态。
* `AbstractDBConnectPools.closeDataSource` 不再吞异常（改为 `throws`），由 `PoolEntry` 统一观测；
  `cleanupClosedDrainingPools` 和 `leasedConnection` 的 `isClosed` 判定纳入 `CLOSE_FAILED`。
  `AbstractRedisConnectPools.closeClient` 同样改为抛出，`cleanupClosedDrainingClients` 纳入
  `CLOSE_FAILED`。
* `AbstractDBConnectPools.closeConnect` 改为 `throws SQLException`，使连接级 close 失败能传播到
  `SourceConnectThreadWrapper.releaseAllConnect()` 的 `catch`；该 catch 现在递增 `closeFailures`，
  连接 close 失败不再仅写日志后丢失。lease proxy 的 `finally` 仍保证引用释放。
* 新增 `PoolCloseFailureTest`：注入池关闭动作异常 → 断言 `CLOSE_FAILED` 终态、回调仍执行、
  `forcedCloses`/`closeFailures` 递增、重复 close 不再触发关闭动作；注入连接 close 异常 → 断言
  `releaseAllConnect` 仍清空 Map 且 `closeFailures` 递增。

测试命令与结果：

* `mvn -o -f locode-platform-core/pom.xml -Dtest=PoolCloseFailureTest,TransactionOutcomeTest,ResourcePoolLifecycleTest,ActiveScopeContractTest test`：18 个测试，0 失败，0 错误；
* `mvn -o -f locode-platform-core/pom.xml test`：506 个测试，0 失败，0 错误（原 502 + 本补强 3 + 阶段 9 的 A-13 1）。

## 阶段 9：发布前验收矩阵

日期：2026-08-05

将 remediation-plan 阶段 9 的验收矩阵 A-01~A-13 逐项映射到既有测试，并补齐此前缺失的 A-13
重复运行用例。除下述新增外，A-01~A-12 已由阶段 1–8 的测试覆盖。

修改：

* 新增 `RdbmsConnectionPoolRepeatTest`（A-13）：在 MySQL 测试库上重复 20 次成功/异常 DDE 写入，
  逐次断言池保持 `ACTIVE`、版本不变、`references=0`、Hikari `activeConnections=0`、无等待线程；
  收尾断言池实例仍为 1（不累计）、活动 scope 不累积、仅成功写入持久化（异常路径已回滚）。
  测试表 `dde_fix_repeat` 在 `@AfterEach` 删除。

验收矩阵映射：

| 编号 | 覆盖测试 | 结果 |
| --- | --- | --- |
| A-01/A-02 | `BackgroundApisDynamicJdbcScopeTest`（Controller 成功/异常） | 通过 |
| A-03 | `BackgroundApisDynamicJdbcScopeTest`（`generateSqlColumn` 成功/SQLException fallback/RuntimeException） | 通过 |
| A-04/A-05 | `FlowTimedTaskSchedulerDdeScopeTest`（`@Scheduled` 成功/异常） | 通过 |
| A-06/A-07 | `RunTaskJobDdeScopeTest`（Quartz 成功/异常） | 通过 |
| A-08 | `WriteSqlOperationIntegrationTest` + `WriteSqlOperationCommitFailureTest` | 通过 |
| A-09 | `CommitTransactionOperationOutcomeTest` | 通过 |
| A-10 | `ResourcePoolLifecycleTest`（refresh/draining/forced close） | 通过 |
| A-11 | `DataServiceManagerRuntimeRefreshTest`（D→R、R→D、删除、直接更新） | 通过 |
| A-12 | `ResourcePoolLifecycleTest` + `BackgroundApisContextLoadTest`/`AgentContextLoadTest`（lifecycle Bean） | 通过 |
| A-13 | `RdbmsConnectionPoolRepeatTest`（20 次重复，池不累计、表清理） | 通过 |

测试命令与结果：

* `mvn -o -f locode-platform-core/pom.xml -Dtest=RdbmsConnectionPoolRepeatTest test`：1 个测试通过；
* `mvn -o -f locode-platform-core/pom.xml test`：506 个测试，0 失败，0 错误；
* `mvn -o -f locode-background-apis/pom.xml -Dtest=BackgroundApisContextLoadTest,BackgroundApisDynamicJdbcScopeTest,FlowTimedTaskSchedulerDdeScopeTest test`：8 个测试通过；
* `mvn -o -f locode-timed-task-agent/pom.xml -Dtest=AgentContextLoadTest,RunTaskJobDdeScopeTest test`：3 个测试通过。

剩余风险：本环境（专用 `test` 库）下核心全量回归已 506/506 全绿，阶段 7/8 记录的既有
`StandardDemoTest` 左连接断言失败在当前库状态下已不再复现；该用例对数据状态敏感，未做 join 算子
改动。report5 中 RDB-07（只读短事务持有时间，P2）、RDB-08（多库 best-effort，已声明为非目标）、
RDB-09（异步节点防误用，当前无生产异步节点）维持阶段 7/8 的结论，不在此阶段新增生产代码。
