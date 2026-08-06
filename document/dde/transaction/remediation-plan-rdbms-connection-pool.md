# 动态关系数据库连接管理整改计划

版本：2026-08-05
适用代码：`locode-platform-core`、`locode-background-apis`、`locode-timed-task-agent`
配套分析：[report5-rdbms-connection-pool-review.md](report5-rdbms-connection-pool-review.md)

## 1. 事实边界和目标

### 1.1 事实边界

项目生产运行入口只有：

1. `locode-background-apis` 的
   `net.locode.platform.config.IdePlatformApplication`；
2. `locode-timed-task-agent` 的
   `net.locode.platform.agent.AgentApplication`。

两者都是 Spring Boot 应用，均扫描 `net.locode.platform`，并注册
`net.locode.platform.resource.transaction.ResourcePoolLifecycle`。因此本计划：

* 只验证这两个应用中的 HTTP Controller、DDE、`@Scheduled` 和 Quartz 任务；
* 不创建“core 被嵌入非 Spring 生产进程”的整改分支；
* 不把不存在于生产的独立容器或手工 new 生产对象列为生产缺陷；
* 明确区分现有非 Spring 测试 fixture（例如 `DdeMysqlIntegrationTestBase`）与生产生命周期，保留
  这些 fixture 所需的 scope/连接池契约测试。

### 1.2 总目标

在两个真实应用中达到以下状态：

* 每次动态数据源借用都有明确的 DDE/AOP scope owner；
* Controller、Quartz、`@Scheduled` 成功、异常、取消和超时后，连接归还池，ThreadLocal scope 清除；
* 逐行/批次/手工 commit 的失败结果不会被伪装成整体成功或整体回滚；
* draining 和池刷新不会把 closed connection 当作 committed/rolled back；
* DataService 配置更新、类型切换和删除不会遗留旧 DB 池；
* 两个应用 Context 关闭时 current/draining 池均关闭并可观测；
* MySQL 集成测试在专用 `test` 库中完成，所有测试表使用 `dde_fix_` 前缀并清理。

### 1.3 不在本计划内

* XA/JTA 的实现；
* Redis/HTTP/ES/FTP 的远端副作用补偿；
* 改造 Spring 默认数据源事务管理器；
* 没有当前生产调用证据的非 Spring runtime owner。

## 2. 当前实现基线

### 2.1 入口和生命周期

```text
IdePlatformApplication (@SpringBootApplication, @EnableScheduling)
              │
              ├─ HTTP Controller
              └─ @Scheduled FlowTimedTaskScheduler
                         │
                         ▼
                    RunOptApi

AgentApplication (@SpringBootConfiguration, @EnableScheduling)
              │
              └─ Quartz TaskSchedulers -> RunTaskJob -> RunOptApi

两个 ApplicationContext 都包含 ResourcePoolLifecycle.@PreDestroy
```

### 2.2 动态 DB 连接路径

```text
DataService.serviceId
  -> AbstractDBConnectPools
  -> PoolEntry<HikariDataSource>
  -> leased Connection proxy
  -> SourceConnectThreadWrapper.connectPools
  -> TransactionScope owner
  -> commit/rollback + releaseAllConnect
```

### 2.3 已有可复用测试设施

`locode-platform-core/src/test/java/net/locode/platform/dde/engine/bizopt/data/DdeMysqlIntegrationTestBase.java`
已经提供：

* MySQL `DataService` 和 Hikari 配置；
* `dde_acc_` 测试表命名和 `@AfterEach` 清理；
* `beginScope -> runOpt -> commit/rollback -> close` 包装；
* `AbstractDBConnectPools.closeAllDataSources()` 清理。

整改测试可以沿用其结构，但新用例统一使用 `dde_fix_` 前缀，避免与已有测试并行时互相影响。

## 3. 执行规则

### 3.1 分支和提交

每个阶段单独提交，建议提交顺序：

```text
fix(transaction): add production boundary tests
fix(transaction): repair row and batch commit failure handling
fix(transaction): reject closed leases in scope outcome
fix(transaction): unify transaction segment outcome
fix(resource): centralize datasource refresh and type transition
fix(transaction): add scope assertions and observability
test(integration): verify both Spring Boot entrypoints with MySQL
docs(transaction): record remediation results
```

不要把用户工作区中与本任务无关的修改加入提交。

### 3.2 每阶段验收门槛

每个阶段结束必须：

1. 运行对应单元/集成测试；
2. 记录 Hikari `active/idle/total/awaiting`、PoolEntry `references` 和
   `TransactionScopeMetrics` 基线；
3. 确认测试结束后 `AbstractDBConnectPools.snapshotPoolStatus()` 无异常增长；
4. 执行 `git diff --check`；
5. 在本文件末尾记录实际结果和未完成项。

## 4. 阶段 0：建立真实应用和 MySQL 基线

目标：先证明当前两个真实入口和已知安全调用链的状态，再修改生产代码。

### 步骤 0.1：准备测试参数

使用用户提供的无价值测试库：

```text
URL: jdbc:mysql://192.168.137.63:30308/test?characterEncoding=UTF-8&useSSL=false&useUnicode=true&serverTimezone=UTC
user: root
password: iIl1o0O
```

不要把凭据新增写入应用配置、日志、提交或新生产代码。测试表统一使用 `dde_fix_` 前缀，
每个测试 `@AfterEach` 删除自己创建的表/数据。

### 步骤 0.2：运行现有核心测试

```bash
mvn -o -f locode-platform-core/pom.xml test
```

重点确认：

* `ResourcePoolLifecycleTest` 的刷新、draining、池耗尽和 Context close；
* `TransactionScopeTest` 的 owner/depth/rollback-only；
* `TransactionOutcomeTest` 的多连接提交/回滚结果；
* `QuerySqlOperationIntegrationTest`、`WriteSqlOperationIntegrationTest`。

### 步骤 0.3：补两个应用 Context smoke test

新增或扩展测试：

* `BackgroundApisContextLoadTest`：确认 `IdePlatformApplication` 中存在
  `ResourcePoolLifecycle`、`MetadataJdbcTransactionAspect` 和 `BizOptFlowExecutor`；
* `AgentContextLoadTest`：确认 `AgentApplication` 中存在
  `ResourcePoolLifecycle`、`RunTaskJob` 所需的 `RunOptApi` 和 Quartz 相关 Bean。

测试 profile 继续使用 H2/禁用外部 Redis 的轻量配置；不把 MySQL 凭据写进 Context smoke test。

### 步骤 0.4：记录基线

记录以下指标的初始值和测试结束值：

```text
TransactionScopeMetrics.snapshot().active
TransactionScopeMetrics.snapshot().dirtyEntryRejected
AbstractDBConnectPools.snapshotPoolStatus()
Hikari active/idle/total/awaiting
```

当前代码若测试全部通过，只能说明正常路径；不能据此跳过后续故障注入。

## 5. 阶段 1：验证两个真实生产入口的连接边界

目标：把 report5 中的调用链结论转化为可重复测试，确认没有把不存在的非 Spring 场景混入判断。

### 步骤 1.1：API Controller 动态数据测试

在 `IdePlatformApplication` 的 Spring 测试上下文中：

1. 配置一个 `DataService` 指向 MySQL 测试库和一张 `dde_fix_` 表；
2. 调用 `MetaObjectController` 的列表、对象、SQL 查询和 refData 入口；
3. 调用 `DataSchemaController.generateSqlColumn()`，覆盖真实的
   `DataSchemaServiceImpl.generateSqlFields()` 元数据查询路径；
4. 验证成功返回后 Hikari active=0、scope active 回到基线；
5. 注入 `RuntimeException`、checked exception 和 `Error`，验证 rollback/release；
6. 调用 SQL 字典首次加载和 TTL 重载，确认 Supplier 运行时仍处于 AOP scope；对
   `generateSqlFields()` 的数据库 `SQLException` 记录“fallback 结果 + 连接已释放”两项断言。

### 步骤 1.2：background-apis `@Scheduled` DDE 测试

不要等待真实 cron。直接在 Spring context 中调用 `FlowTimedTaskScheduler.runFlowTimedTask()`
或注入其 `FlowTimedTask` mock，使其执行一次真实 `RunOptApi`：

* 成功流程：确认 commit + release；
* 节点异常/取消/超时：确认 rollback + release；
* `FlowTimedTaskScheduler` 自己捕获 RuntimeException 不应掩盖 scope 已完成的事实。

### 步骤 1.3：timed-task-agent Quartz 测试

在 `AgentApplication` Spring context 中调用 `RunTaskJob.execute()`，使用测试 `JobDataMap`：

1. 正常 DDE API；
2. DDE API 抛出 RuntimeException；
3. 重复任务 ID 的运行锁路径；
4. `finally runningTask.remove()` 后检查动态连接和 scope 均已清理。

不需要启动真实 Quartz 调度线程即可验证 `RunTaskJob -> RunOptApi -> BizOptFlow.run` 连接边界。

### 阶段 1 验收

两个入口的每个场景都满足：

```text
请求/任务结束
  -> active connections = 0
  -> PoolEntry.references = 0
  -> active scopes = baseline
  -> 没有 dirtyEntryRejected 增长
```

## 6. 阶段 2：修复逐行和批次事务失败处理（P0）

目标：先修复确定会影响实际 DDE 写入结果的连接复用错误。

### 步骤 2.1：拆分写异常和 commit 异常

修改 `WriteSqlOperation.executeOneByOne()`：

```text
try rowWriter.write
catch SQLException
    rollback 当前行事务
    rollback 成功 -> 记录该行失败并允许下一行
    rollback 失败 -> 立即停止，返回 rollback failed

try conn.commit
catch SQLException
    标记 commit in-doubt
    禁止复用当前 connection
    停止后续行
```

不要继续使用一个 commit 结果未知的 connection。

### 步骤 2.2：明确外层错误策略

对 `saveAsWhole=false`、`transactionMode=batch`、`errorPolicy=continue` 的组合：

* 成功提交的行/批次必须在响应中体现为 committed segments；
* 失败后续不能返回“整体 rollback”含义；
* `exitWhenError=true` 触发的外层 rollback 只能回滚尚未提交的部分。

在 `DataOptResult`/`ResponseData`/日志中携带可序列化的 segment 摘要。

### 步骤 2.3：MySQL 验收用例

在 `WriteSqlOperationIntegrationTest` 增加 `dde_fix_write`：

1. 第一行成功、第二行唯一键冲突、第三行成功；验证第二行 rollback，第三行可继续；
2. 在 statement 或 proxy connection 注入 `commit()` 异常；验证停止继续写并有 in-doubt；
3. `batch+continue` 失败批 rollback、已提交批保留，响应明确 partial commit；
4. `flow+continue` 继续拒绝；
5. 测试结束删除表并关闭池。

## 7. 阶段 3：修复 closed lease 和 draining 超时结果（P1）

目标：防止刷新/强制关闭后的 scope 被错误记录为成功。

### 步骤 3.1：修正 `commitAllWork()` / `rollbackAllWork()`

当前 closed connection 只进入 `failedResources`，但没有进入 `failures`。修改为：

* commit closed：加入 failed + in-doubt，并抛出 `TransactionOutcomeException`；
* rollback closed：加入 failed，并抛出 `TransactionOutcomeException`；
* closed-only 场景不能调用 `scopeCommitted/scopeRolledBack`；
* 所有 outcome 仍必须在 finally 中 release connection 和清理 scope。

### 步骤 3.2：处理强制 draining

保持两个实际应用现有的 draining 配置，但让 forced close 后的 lease 能被 scope 识别为失效。
不要在本阶段引入非 Spring ResourcePoolManager。

### 步骤 3.3：故障注入测试

扩展 `ResourcePoolLifecycleTest` 和 `TransactionOutcomeTest`：

* proxy `isClosed()` 返回 true 时 commit 必须抛 outcome；
* draining timeout force close 后执行 scope commit，不能返回成功；
* rollback closed 的 failedResources 正确；
* Context close 后 active scope 得到清晰告警，池状态为空。

## 8. 阶段 4：统一手工事务段 outcome（P1）

目标：使 `CommitTransactionOperation`、`WriteSqlOperation` 和外层 scope 使用同一事务结果模型。

### 步骤 4.1：定义 segment 状态

最少包含：

```text
NO_ACTIVE_TRANSACTION
COMMITTED
ROLLED_BACK
PARTIALLY_COMMITTED
PARTIALLY_ROLLED_BACK
COMMIT_FAILED
ROLLBACK_FAILED
IN_DOUBT
```

每个状态带 `attempted/committed/rolledBack/failed/inDoubt` 数据源列表和 segment ID。

### 步骤 4.2：修改 `CommitTransactionOperation`

1. list commit 失败的资源必须进入 in-doubt，不能固定使用空列表；
2. `commit(DataService)` 没有活动连接时返回 `NO_ACTIVE_TRANSACTION`，不能计为成功；
3. 手工 commit 成功后更新 scope 的 `committedSegments`；
4. 手工 rollback/commit 失败传播结构化 outcome，保留原始异常和 suppressed cleanup 异常；
5. 后续外层 rollback 明确列出已提交 segment，不再伪装成整体回滚。

### 步骤 4.3：测试

* 单数据库 all/list 成功、无连接、commit 失败；
* 两数据库一成一败；
* 手工 commit 后后续节点失败；
* 写算子显式 batch commit 与外层 scope commit 的组合。

## 9. 阶段 5：集中 DataService 配置刷新和类型切换（P1）

目标：在两个应用共用的资源服务中保证运行时池和持久化配置一致。

### 步骤 5.1：确定 serviceType 策略

优先选择：serviceType 创建后不可修改。若产品必须允许修改，则实现：

```text
old = load(serviceId)
validate(new)
test new DB connection（仅 DB 类型）
replace/drain old pool according to old.serviceType
persist new DataService
initialize/refresh new resource type
```

不能只根据新类型调用 `refreshDataSource` 或 `refreshRedisClient`。

### 步骤 5.2：下沉到资源服务

在 `DataServiceManager` 或新的资源注册服务中提供统一方法，Controller 只调用该方法。覆盖：

* URL/用户名/密码/extProps 修改；
* D→R、D→H、D→E；
* R→D；
* 删除当前资源；
* 直接调用 Service 更新而不是 Controller 更新。

### 步骤 5.3：测试

使用 H2 做快速池替换测试，使用 MySQL 做真实连接刷新测试：

1. 旧 DB scope 持有连接时更新配置；旧版本 draining，新 scope 使用新版本；
2. D→R 后旧 DB 池最终关闭；
3. 删除类型已变化的资源时所有旧池均关闭；
4. 更新持久化失败/新池创建失败时旧池仍可用或明确进入失败状态。

## 10. 阶段 6：强化实际 Service/缓存 scope 契约（P1）

目标：不假设存在非 Spring 生产进程，但防止未来在两个应用内新增 Bean 时漏掉 scope。

### 步骤 6.1：低层入口断言

在 `AbstractSourceConnectThreadHolder.fetchConnect()` 等资源借用入口：

* 活动 scope 存在时正常工作；
* 无活动 scope 时在借连接前抛出明确异常；
* 不修改 `AbstractDBConnectPools.getDbcpConnect()`，因为现有测试 fixture 使用它的短连接
  try-with-resources 模式。

### 步骤 6.2：MetaObject Service 契约

保留当前 Controller/DDE 调用结构，增加：

* 公共入口 JavaDoc：必须在 DDE scope 或 `@MetadataJdbcTransaction` 中调用；
* `withNetworkTimeout()`、`fetchColumnRefData()` 和动态 Supplier 的 scope 契约测试；Supplier 不直接
  关闭 `fetchConnect()` 返回的共享 connection，关闭责任仍由外层 scope 持有；
* `MetaObjectServiceImpl`、`DataSchemaServiceImpl.generateSqlFields()` 的异常路径测试，确认异常包装
  不影响外层 release；`generateTableColumns()` 作为纯缓存读取不要求动态 JDBC scope。

### 步骤 6.3：缓存 TTL 测试

对 SQL 字典：

1. 在 Controller scope 首次加载；
2. 在 DDE scope 映射字段；
3. 等待 TTL 后再次通过真实入口加载；
4. 检查 Supplier 没有在 scope 结束后异步执行，且每次 Hikari active 回到基线。

## 11. 阶段 7：只读连接和长流程持有时间（P2）

目标：减少真实 DDE 流程中只读/混合步骤占用数据库连接的时间。

### 步骤 7.1：收集现状

在 `QuerySqlOperation`、`SchemaInspectOperation`、MetaObject 查询入口记录：

* connection borrowedAt/returnedAt；
* scope 总时长；
* 数据库节点与 HTTP/ES/文件节点之间的间隔；
* Hikari active 和 awaiting。

### 步骤 7.2：设计模式

只增加有明确业务语义的模式：

* 需要读写一致性时继续使用 `FLOW_TRANSACTION`；
* 纯 SELECT/schema/refData 允许 `READ_ONLY_STATEMENT`，查询后立即归还；
* 大批量写使用明确 `TRANSACTION_SEGMENT`，不要依赖隐式外层 commit。

### 步骤 7.3：验收

MySQL 使用长查询/混合 DDE 流程测试：

* 只读连接在查询结束后 active 下降；
* flow transaction 保持原有一致性；
* scope 超过阈值有日志/指标，不造成连接池无界等待。

## 12. 阶段 8：观测、参数和两个应用关闭验收（P2）

### 步骤 8.1：池参数校验

校验并记录最终值：

* connectionTimeout 下限和 60 秒上限；
* `minIdle <= maxActive`；
* Hikari 的 idle/max lifetime/validation timeout 合法性；
* leakDetectionThreshold、poolName、drainTimeout、forceCloseOnDrainTimeout。

### 步骤 8.2：观测指标

至少暴露：

* current/draining pool 数、version、state、references；
* Hikari active/idle/total/awaiting；
* active scope、最大 scope 年龄、借用 serviceId/version；
* partial commit/in-doubt/forced close/close failure；
* SQL 字典加载耗时和失败次数。

### 步骤 8.3：两个应用关闭测试

分别启动测试 ApplicationContext：

1. 创建 current pool 和 draining pool；
2. 创建一个 active scope；
3. 关闭 Context；
4. 验证 `snapshotPoolStatus()` 为空、池被关闭、active scope 有警告且连接 close 不再抛出未处理异常。

## 13. 阶段 9：发布前验收矩阵

| 编号 | 实际入口/组件 | 场景 | 必须满足 |
| --- | --- | --- | --- |
| A-01 | `IdePlatformApplication` | Controller 查询成功 | active=0，scope=baseline |
| A-02 | `IdePlatformApplication` | Controller 异常 | rollback/release，异常传播 |
| A-03 | `DataSchemaController` | SQL 字段推断成功/异常 | `generateSqlFields()` scope 提交/回滚并释放连接 |
| A-04 | `FlowTimedTaskScheduler` | DDE 定时成功 | commit/release |
| A-05 | `FlowTimedTaskScheduler` | DDE 定时异常 | rollback/release |
| A-06 | `AgentApplication` | `RunTaskJob` 成功 | commit/release，running lock finally |
| A-07 | `AgentApplication` | `RunTaskJob` 异常 | rollback/release，任务锁释放 |
| A-08 | DDE `WriteSql` | row/batch write failure | 当前事务干净、结果可解释 |
| A-09 | DDE `CommitTransaction` | list/all partial commit | outcome 含 committed/failed/in-doubt |
| A-10 | DB pool | refresh/draining | 旧 lease 不被伪装成功，新 scope 使用新版本 |
| A-11 | DataService update | type/config change | 旧类型池关闭，新配置生效 |
| A-12 | 两个 Context | close | current/draining pool 全关闭 |
| A-13 | MySQL test DB | 20 次重复成功/异常运行 | pool 实例不累计，测试表全部清理 |

## 14. 回滚策略

每个生产代码阶段都必须保持可回滚：

* RDB-01/02/03 失败时先回滚算子事务处理提交，不回滚稳定池键和现有 draining；
* 配置刷新改动失败时保留旧 `DataService` 和旧 pool，禁止先删后建；
* scope 断言初次上线可先日志/指标模式，再切换为抛异常模式；
* 任何阶段发现 active connections 增长，停止后续阶段，执行 `closeAllDataSources()`，保留故障现场。

## 15. 实施记录模板

每完成一个阶段，在本节追加：

```text
阶段：P?
日期：YYYY-MM-DD
提交：<commit>
修改：<files>
测试命令：<commands>
结果：通过/失败
active/idle/total/awaiting：<before> -> <after>
scope active：<before> -> <after>
未完成：<items>
```

## 16. 新会话执行提示词

完整提示词见同目录的
[`new-session-prompt-rdbms-connection-pool.md`](new-session-prompt-rdbms-connection-pool.md)。
