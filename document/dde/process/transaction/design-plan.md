# DDE 事务管理整改设计与开发计划

版本：2026-07-29
适用范围：非 Spring 代理的 DDE 执行引擎，以及与其共享资源 scope 的 JDBC/Redis/HTTP/ES/FTP 资源
关联实现：`BizOptFlowImpl`、`TransactionScope`、`AbstractSourceConnectThreadHolder`
关联报告：`report2.md`、`report3.md`、`report4.md`

## 1. 目标与非目标

### 1.1 目标

1. 为非 Spring 代理调用提供明确、可嵌套、可清理的事务 scope。
2. 默认支持一个 DDE 流程访问多个数据库资源。
3. 多数据库逐库提交/回滚时记录成功、失败和未知状态，不能把部分提交伪装成整体回滚。
4. 允许流程开发人员使用显式 commit/rollback 节点划分事务段。
5. 保证异常、`Error`、提交失败、回滚失败和资源创建失败时都有清理路径。
6. 区分 JDBC 事务能力和其他资源的生命周期管理能力。
7. 为连接池泄露、活跃 scope、部分提交和资源刷新风险提供可观测性。

### 1.2 非目标

当前方案不承诺：

* 多数据库之间的 XA/JTA 原子提交；
* Redis、HTTP、ES、FTP 等外部副作用可以通过 JDBC rollback 自动撤销；
* 任意异步线程自动加入主线程事务；
* 数据源配置刷新一定能够无感中断已经执行的长事务。

如果业务需要跨数据库强原子性，应另行引入 XA/JTA、事务协调器或 Saga/补偿机制，
不能通过当前 ThreadLocal scope 推导出跨库原子性。

## 2. 当前目标架构

```text
非 Spring 调用方 / RunOptApi / DebugSession
                │
                ▼
BizOptFlowImpl.run()
                │ beginScope()
                ▼
TransactionScope（owner、depth、rollbackOnly）
                │
                ▼
ThreadLocal<SourceConnectThreadWrapper>
                │
                ├─ D:serviceId -> JDBC Connection
                ├─ R:serviceId -> Redis connection
                ├─ H:serviceId -> HTTP context
                └─ E:serviceId -> Elasticsearch client
```

资源按需创建，同一线程和同一 scope 内复用；最外层 owner 结束时统一提交/回滚和释放。

## 3. 事务语义

### 3.1 scope 所有权

* 顶层 `run()` 创建 owner scope。
* 嵌套 `run()` 或 Spring `@MetadataJdbcTransaction` 只加入已有 scope。
* 只有 owner 可以最终 commit、rollback 和释放资源。
* 嵌套 scope 发生异常时，将外层标记为 `rollbackOnly`。
* 顶层 scope 开始时发现当前线程存在未登记资源，直接拒绝执行，避免误提交旧事务。

实现位置：

* `resource/transaction/TransactionScope.java`
* `resource/transaction/AbstractSourceConnectThreadHolder.java`
* `dde/engine/impl/BizOptFlowImpl.java`
* `resource/transaction/MetadataJdbcTransactionAspect.java`

### 3.2 多数据库处理

一个 scope 可以同时持有多个数据库连接。正常结束时逐个调用本地 JDBC `commit()`；
异常结束时逐个调用本地 JDBC `rollback()`。

当前是 best-effort 的本地事务协调：

```text
DB-A commit 成功
DB-B commit 失败
DB-C commit 成功或未尝试
```

必须产生明确的事务结果：

* `committedResources`
* `failedResources`
* `rolledBackResources`
* `inDoubtResources`（提交结果未知时）

当前实现已经在日志、错误响应和 `SQLException` 消息中记录成功/失败资源，
并通过结构化 `TransactionOutcome` 暴露提交、回滚和 in-doubt 结果。

### 3.3 手工事务段

`CommitTransactionOperation` 是 DDE 的正式能力，不受引擎默认拦截：

```text
optType=commit   -> 提交指定数据库或全部数据库
optType=rollback -> 回滚指定数据库或全部数据库
```

手工 commit/rollback 只改变数据库事务状态，不释放整个 scope。后续节点可以继续使用
同一连接开始新的本地事务段。

开发人员必须明确：手工 commit 后发生的后续异常不能撤销已经提交的事务段。

### 3.4 非数据库资源

JDBC 具备本地事务语义；Redis、HTTP、ES、FTP 只纳入资源 scope：

* scope 结束时关闭连接或客户端；
* 不参与 JDBC commit/rollback；
* 已产生的远端副作用不能由 JDBC rollback 自动撤销。

跨资源业务需要幂等、Outbox、Saga 或补偿节点。

## 4. 已完成整改

截至提交 `31bef2d5`，已完成：

* 稳定 `serviceId` 资源键；
* DB/Redis 刷新、删除和应用关闭清理；
* 非 Spring `TransactionScope` owner/depth/rollbackOnly；
* JDBC AOP 与 DDE scope 统一边界；
* `Exception`/`Error` 的回滚和释放；
* rollback 逐连接执行并聚合异常；
* 多数据库提交结果记录成功/失败资源；
* 手工事务段 `list` 模式汇总成功/失败结果；
* 资源创建失败和 Redis/HTTP/FTP 所有权修复；
* scope 计数、池状态快照、Hikari poolName 和 leak detection 配置；
* 嵌套 scope 回滚传播测试。

当前核心模块测试结果：

```text
Tests run: 292
Failures: 0
Errors: 0
```

## 5. 待完成问题

| 编号 | 问题 | 当前状态                                                                             |
| --- | --- |----------------------------------------------------------------------------------|
| R-01 | 多数据库没有 XA/JTA 原子性 | 已明确为非目标，需记录部分提交/in-doubt                                                         |
| R-02 | 部分提交结果仍主要以字符串异常表达 | 已完成：结构化 `TransactionOutcome` 已接入响应、日志和调试错误数据                                     |
| R-03 | `exitWhenError=false` 的提交策略未显式配置 | P1 已完成：`transactionErrorPolicy` 支持 `commitPartial`/`rollbackOnError`，未知值回退兼容默认（commitPartial） |
| R-04 | 异步节点无法自动纳入 scope | 需要禁止或显式注册子任务                                                                     |
| R-05 | 重试没有 savepoint/幂等声明 | P1 已完成幂等声明门槛；JDBC savepoint 仍需后续专项实现                                             |
| R-06 | JDBC Transaction 与 ResourceScope API 尚未完全分层 | P2 已完成：`JdbcTransaction` 与 `ResourceScope` 为独立 API，`TransactionScope` 组合两者以保持兼容 |
| R-07 | 资源池刷新会立即关闭旧池 | P2 已完成：Hikari/Redis 使用带版本、引用计数的 `PoolEntry`，旧版本 draining 后再关闭 |
| R-08 | 多数据库提交/回滚缺少故障注入测试 | 已完成提交和回滚故障注入测试                                                                   |

## 6. 分阶段开发计划

### 阶段 P0：事务边界和结果基线

状态：核心实现已完成，结果结构化仍需补齐。

开发项：

1. 保持 `TransactionScope` owner/depth 机制。
2. 保持多数据库默认可用，不增加数据库数量限制。
3. 完成 `TransactionOutcome`，统一提交/回滚结果。
4. 在 `DataOptResult`、`ResponseData` 和 `CallApiLog` 中携带结果摘要。
5. 提交结果未知时标记 `inDoubt`，不能简单归类为 rollback。

验收：

* 内层 run 不提交外层资源；
* 多数据库全部成功时返回成功；
* 部分提交时日志、异常和结构化数据包含成功/失败列表；
* 提交异常后未提交连接执行 best-effort rollback。

### 阶段 P1：错误策略、重试和异步边界

状态：错误策略、重试幂等门槛、scope 跨线程完成保护及显式异步任务注册/等待已完成；JDBC
savepoint 仍需后续迭代。

开发项：

1. 明确 `exitWhenError=false` 的策略：部分成功提交或 rollback-only，不能隐式决定。
2. 为节点增加幂等性声明；非幂等写节点默认禁止自动重试（`retrySafe=true` 才允许）。
3. 对允许重试的 JDBC 写操作引入 savepoint（待完成）。
4. 禁止事务 scope 内部启动未注册的异步资源操作（异步线程不会自动继承 ThreadLocal scope）。
5. 为允许异步的节点提供 `TransactionScope.registerAsyncTask(CompletionStage)` 显式子任务注册，
   owner 提交前等待任务完成；任务自身需要另行创建 scope 才能访问资源。

验收：

* 错误结果的事务行为由配置决定且有测试覆盖；
* 写操作不会因网络异常被无条件重复执行；
* `run()` 返回前所有注册子任务均已结束；
* scope 只能由创建线程完成，未注册异步资源操作不会加入主事务。

### 阶段 P2：资源分层、刷新安全和监控

状态：已完成。

开发项：

1. 将 JDBC Transaction 与通用 ResourceScope 拆成明确 API。
2. 为 Hikari/Redis 引入 `PoolEntry`、版本号和引用计数。
3. 资源刷新采用 draining：新 scope 使用新版本，旧 scope 完成后关闭旧版本。
4. 增加资源池 active/idle/total、scope、部分提交和 in-doubt 指标。
5. 增加应用关闭、热刷新和连接池耗尽的集成测试。

验收：

* 刷新不会立即中断已有 scope；
* draining 超时有明确告警和强制关闭策略；
* 能按 serviceId 定位池状态和未释放 scope；
* Spring Context 关闭后全局资源全部关闭。

实现与验收记录：

* `ResourceScope` 只表达资源生命周期，`JdbcTransaction` 只表达 JDBC 的 commit/rollback；
  `TransactionScope` 同时实现两者，避免将 Redis、HTTP、ES、FTP 的关闭误解为可回滚事务。
* Hikari 与 Redis 均使用 `PoolEntry(serviceId, version)` 记录引用数和状态。刷新后新借用使用新版本；
  旧版本在引用归零后关闭。`drainTimeout`（默认 60000ms）超时时记录告警，
  `forceCloseOnDrainTimeout`（默认 `true`）决定是否强制关闭。
* `AbstractDBConnectPools.snapshotPoolStatus()` 可按 serviceId 查看当前及 draining 版本的
  active/idle/total/等待线程/引用数；`AbstractRedisConnectPools.snapshotClientStatus()` 提供 Redis
  版本和引用数；`TransactionScopeMetrics.snapshot()` 提供活跃 scope 的线程、开始时间、serviceId
  资源键、部分提交次数和 in-doubt 资源数。
* `ResourcePoolLifecycleTest` 使用 H2 验证刷新中的长连接继续执行、draining 超时强制关闭、
  池耗尽、Spring Context 的 `@PreDestroy` 清理和 scope 资源定位；`TransactionOutcomeTest`
  验证部分提交/in-doubt 指标递增。

## 7. 测试计划

### 单元测试

* 顶层 scope commit/rollback；
* 嵌套 scope owner 和 rollback-only；
* 多数据库提交成功/失败组合；
* 多数据库 rollback 多点失败；
* 手工事务段 list 模式；
* retry 幂等门槛（已完成）和 savepoint（待完成）；
* `exitWhenError=false` 各策略（已完成）。

### 集成测试

* 两个 H2 数据库同时写入；
* 一个数据库 commit 故障，另一个成功；
* 配置刷新期间长事务继续执行；
* Redis/HTTP/ES/FTP 与 JDBC 混合流程；
* Spring Context 关闭；
* 线程池和异步节点资源清理。

### 运行验收指标

每个用例结束后检查：

* active JDBC connections = 0；
* ThreadLocal scope 已清除；
* 池实例数量没有异常增长；
* 提交/回滚/部分提交结果与日志一致；
* 无未处理的 in-doubt 事务。

## 8. 配置与兼容性

* 多数据库事务默认支持，不存在多数据库开关。
* 手工 commit/rollback 节点默认支持，不存在手工事务开关。
* `leakDetectionThreshold` 通过数据资源扩展属性配置。
* 多数据库原子性不属于当前实现承诺，必须由业务层处理补偿或后续引入 XA/JTA。

## 9. 后续执行规则

后续开发严格按 P0 → P1 → P2 顺序推进：

1. 每阶段先补设计和测试，再修改生产代码；
2. 每阶段必须通过核心模块测试；
3. 涉及事务语义变化时同步更新本文件和 `report4.md`；
4. 每个阶段独立提交，提交信息注明阶段和验收范围；
5. 未通过故障注入验收前，不宣称多数据库事务结果已经完整闭环。
