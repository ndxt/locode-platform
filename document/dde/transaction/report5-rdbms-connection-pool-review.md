# 动态关系数据库连接（池）管理专项分析

审查日期：2026-08-05
审查版本：`dc53c3a8`
审查范围：

* `document/dde/transaction` 中的现有设计和历史审查文档；
* `net.locode.platform.resource.transaction` 中的连接池、资源 scope 和事务实现；
* `net.locode.platform.dde.engine` 中的 DDE 执行入口和关系数据库节点；
* `MetaObjectServiceImpl`、`DataSchemaServiceImpl` 中动态数据源连接的使用方式；
* 与池刷新、关闭和 DDE 事务策略直接相关的少量调用代码。

本报告聚焦平台自行管理的动态关系数据库连接，不评价 Spring 默认数据源的
`PlatformTransactionManager`。这里的“非 Spring 托管”指动态数据源连接不由 Spring 的默认事务管理器
托管，不表示应用进程脱离 Spring。当前项目的生产运行入口只有两个：

* `locode-background-apis` 的 `IdePlatformApplication`；
* `locode-timed-task-agent` 的 `AgentApplication`。

两者都通过 `SpringApplication.run()` 启动，都会扫描 `net.locode.platform`，并注册
`ResourcePoolLifecycle`。生产运行中没有发现 core/DDE 被嵌入非 Spring 进程，也没有独立生产测试容器或
手工创建生产对象的事实。测试源码中确实存在 `DdeMysqlIntegrationTestBase` 这类不启动 Spring、直接
配置 Hikari 并手工注入算子的集成 fixture；它只服务于测试，不是生产运行入口，不能反推生产存在非
Spring 生命周期缺陷。因此本报告只把两个 Spring Boot 应用的实际路径列为生产结论；后续整改计划另行
安排对应的 MySQL 集成验证。

## 1. 结论摘要

当前版本相对 `report2.md`、`report3.md` 已完成一轮实质性整改：数据库池已使用稳定
`serviceId` 作为键，借用连接增加了版本和引用计数，刷新采用 draining，DDE 引入了
owner/depth/rollback-only scope，AOP 改成了 `@Around`，提交/回滚和连接释放也基本位于
`finally` 路径。正常通过 `BizOptFlowImpl.run()` 或带 `@MetadataJdbcTransaction` 的入口执行时，
没有发现普通成功/异常路径必然泄漏数据库连接。

但当前动态连接和 DDE 事务语义仍有缺陷。已确认的实际应用问题主要是：

1. `WriteSqlOperation` 的逐行提交路径在写入或 `commit()` 抛出 `SQLException` 后没有先
   `rollback()`，却继续复用同一个连接；提交异常还会被降级为普通行错误，丢失 in-doubt 语义。
2. draining 超时默认可强制关闭仍在使用的池，但 scope 提交时遇到 closed connection 只记录
   `failedResources`，不会抛异常，存在“实际未提交、scope 却记为 committed”的错误结果。
3. 手工事务段、批次提交和多数据源提交的结果模型尚未统一；外层 rollback 无法撤销已经提交的
   行或批次，部分路径也没有正确记录 in-doubt。
4. 资源类型变化和运行时配置更新的池替换没有统一由资源服务编排；Controller 之外的更新入口也
   没有同步刷新静态池。
5. `fetchConnect()` 没有活动 scope 的防护，但当前已审计的两个生产入口都经过 DDE scope 或
   `@MetadataJdbcTransaction`；这属于 API 防御和测试缺口，不应再表述为已发生的生产泄漏。

### 1.1 当前问题清单

| 编号 | 优先级 | 问题 | 判定 |
| --- | --- | --- | --- |
| RDB-01 | P0 | `WriteSqlOperation` 逐行失败不 rollback，commit 失败仍可能继续复用连接 | 数据一致性和事务状态错误 |
| RDB-02 | P1 | draining 强制关闭后，closed connection 可能被外层当作提交/回滚成功 | 事务结果错误 |
| RDB-03 | P1 | 手工 commit/list 和批次 commit 的 outcome 不完整，未使用连接也可被记为成功 | in-doubt/结果失真 |
| RDB-04 | P1 | 资源类型变更及绕过 Controller 的配置更新没有统一摘除/刷新旧池 | 条件性旧池遗留和配置不一致 |
| RDB-05 | P1 | Controller/Agent 以外的内部调用没有 scope 断言；当前生产调用虽已受管但 API 契约隐式 | 防御和回归缺口 |
| RDB-06 | P1 | close 失败主要只记日志，PoolEntry/ThreadLocal 仍按已关闭清理 | 真实资源状态不可确认 |
| RDB-07 | P2 | 所有借用连接均 `autoCommit=false`，只读和混合流程也持有到最外层 scope 结束 | 长事务和池压力 |
| RDB-08 | P2 | 多数据库仍是非确定顺序的 best-effort commit，outcome 未持久化 | 已声明限制，仍需业务补偿 |
| RDB-09 | P2 | 当前 DDE 没有异步资源节点；scope API 对 nested close/异步使用的误用缺少断言 | API 防御缺口 |
| RDB-10 | P2 | 池参数校验、超龄 scope、连接状态恢复和版本关联观测不足 | 运维和定位能力不足 |

## 2. 历史问题与当前状态

`report2.md`、`report3.md` 描述的是整改前实现，不能直接作为当前代码结论。复核结果如下。

| 历史问题 | 当前状态 | 当前证据 |
| --- | --- | --- |
| 以可变 `DataService` 为池键 | 已修复 | DB 池以 `String databaseCode/serviceId` 为键 |
| 更新配置立即关闭旧池 | 已修复 | `PoolEntry` 引用计数 + version + draining |
| 借连接后再 `setAutoCommit(false)`，失败时泄漏 | 已修复 | `HikariDataSource` 创建阶段统一 `setAutoCommit(false)` |
| AOP 只处理 RuntimeException/吞提交错误 | 已修复 | 单一 `@Around` 捕获 `Throwable`，提交错误向上传播 |
| DDE `run()` 不处理 `Error` | 已修复 | `catch (Exception | Error)` + `finally scope.close()` |
| rollback 遇到一个失败就中断 | 已修复 | 逐连接执行并聚合失败 |
| 配置刷新/Context 关闭缺乏池状态 | 基本修复 | `snapshotPoolStatus()`、`ResourcePoolLifecycle` 和 Hikari MXBean |
| 多数据库强原子性 | 未实现且已明确为非目标 | 当前仍为本地事务 best-effort commit |

事实澄清后，`ResourcePoolLifecycle` 不再是当前生产生命周期缺陷：两个实际 Spring Boot 入口都扫描
并注册该组件。它在 ApplicationContext 销毁时关闭当前和 draining 的全局 DB/Redis 池；本报告仍建议
验证两个应用的销毁流程，但不再要求额外设计一个非 Spring runtime owner。

## 3. 当前连接和事务生命周期

### 3.1 全局数据库池

```text
DataService(serviceId, URL, credential, extProps)
              │
              ▼
AbstractDBConnectPools
  ConcurrentHashMap<serviceId, PoolEntry<HikariDataSource>>
              │
              ├─ current ACTIVE version
              └─ old DRAINING versions
                         │ references == 0 或 timeout
                         ▼
                       close
```

`getDbcpConnect()` 先对 `PoolEntry` 增加引用，再从 Hikari 借出连接，并返回一个 JDK proxy。
proxy 的 `close()` 会同时关闭/归还 Hikari connection 和减少 `PoolEntry.references`。这个代理使
“连接归还连接池”和“旧版本是否可以最终关闭”形成了正确的引用关系。

### 3.2 当前线程事务 scope

```text
BizOptFlowImpl.run() / MetadataJdbcTransactionAspect
              │ beginScope()
              ▼
ThreadLocal<ScopeState(owner, depth, rollbackOnly)>
ThreadLocal<SourceConnectThreadWrapper>
              │
              └─ Map<serviceType:serviceId, Object>
                    └─ D:serviceId -> leased JDBC Connection
```

最外层 owner scope 负责最终 commit/rollback/release；嵌套 scope 只增加 depth，异常时设置
rollback-only。连接由整个 scope 复用，业务节点只关闭 Statement/ResultSet，不应关闭 Connection。

### 3.3 已知安全调用链

* DDE 正常入口：`RunOptApiImpl -> BizOptFlowImpl.run -> beginScope -> 节点 -> commit/rollback -> close`。
* DDE 模块调用使用 `runInner()`，不会在子模块提前提交或释放外层连接。
* `MetaObjectController` 和 `DataSchemaController.generateSqlColumn()` 通过
  `@MetadataJdbcTransaction` 建立 scope；后者委托 `DataSchemaServiceImpl.generateSqlFields()`。
* `QuerySqlOperation`、`RunSqlOperation`、`WriteSqlOperation` 中直接创建的
  `PreparedStatement/ResultSet` 基本都采用 try-with-resources。

### 3.4 当前实际调用链审计

当前生产调用已核对为两条入口：

```text
IdePlatformApplication / AgentApplication
              │ Spring component / scheduler / Quartz
              ▼
RunOptApi -> BizOptFlowImpl.run()
              ├─ MetadataQuery/MetadataUpdate -> MetaObjectServiceImpl
              ├─ QuerySql/RunSql/WriteSql/SchemaInspect
              └─ 最外层 scope commit/rollback/release

API 动态数据 Controller
              │ @MetadataJdbcTransaction
              ├─ MetaObjectController -> MetaObjectServiceImpl / SqlDictionaryMapSupplier
              └─ DataSchemaController -> DataSchemaServiceImpl.generateSqlFields
                    └─ AOP scope commit/rollback/release
```

`locode-background-apis` 中，`MetaObjectController` 和 `DataSchemaController` 都通过 Spring AOP
进入 `@MetadataJdbcTransaction`：前者调用 `MetaObjectServiceImpl`/`SqlDictionaryMapSupplier`，后者
调用 `DataSchemaServiceImpl.generateSqlFields()`。`locode-timed-task-agent` 排除了 Controller，当前
源码检索也没有发现它直接调用 `DataSchemaService`；其已确认的动态数据库路径是 Quartz -> `RunOptApi`
-> `BizOptFlowImpl.run()`。没有发现当前两个生产应用把 `MetaObjectServiceImpl`、`DataSchemaServiceImpl`、
`SqlDictionaryMapSupplier` 或单个 `BizOperation.runOpt()` 作为无 scope 的独立任务执行。
`fetchConnect()` 无 scope 校验仍是 API 防御缺口，但应按“未被当前生产调用触发的潜在误用”记录，不应描述为
已发生的线上连接泄漏。

## 4. 详细问题分析

### RDB-01（P0）：逐行提交失败后连接状态没有恢复

`WriteSqlOperation.executeOneByOne()` 对每一行执行：

```text
rowWriter.write(conn, row)
conn.commit()
catch SQLException -> 记录行失败，然后继续下一行
```

catch 分支没有 `conn.rollback()`。它同时捕获写 SQL 异常和 `commit()` 异常，因此会产生两类问题：

* 写 SQL 失败后，连接可能处于数据库要求显式 rollback 的 aborted 状态；后续行继续复用连接，
  可能连续失败或意外提交前一行残留的事务状态。
* `commit()` 抛异常时，数据库实际可能已经提交，也可能没有提交。当前实现把它当作普通行失败，
  继续使用结果未知的连接，且不生成 `inDoubtResources`。

`runCommittedBatches()` 在批次异常时会尝试 rollback，比逐行路径更好；但如果异常来自 commit，
rollback 不能证明该批次未提交。`continueOnError=true` 时仍可能继续使用结果未知的连接。

此外，逐行/逐批已经提交的记录无法被 `BizOptFlowImpl.run()` 最后的 rollback 撤销。节点返回 error
后，如果 `exitWhenError=true`，外层会返回失败并执行 rollback，但调用方可能误以为所有记录都已回滚。

建议把所有显式事务段收口到统一的 `TransactionSegmentManager`：

1. 写语句失败：必须 rollback 当前段；rollback 失败立即停止并返回结构化失败。
2. commit 失败：立即停止复用该 connection，标记 in-doubt，关闭/淘汰连接，不能继续下一行/批次。
3. 成功提交的行/批次写入 `committedSegments`，API 结果必须明确“部分提交不可回滚”。
4. `transactionMode=batch/row` 与外层 `transactionErrorPolicy` 联动校验，禁止返回普通整体回滚语义。

### RDB-02（P1）：closed connection 没有使 scope 提交失败

`SourceConnectThreadWrapper.commitAllWork()` 遇到 `conn.isClosed()==true` 时只把资源加入
`failedResources`；最终是否抛出异常却只判断 `failures`（即 commit 抛出的 SQLException）是否为空。
因此“只有 closed connection、没有 commit exception”时方法正常返回，随后
`completeScope()` 会把 scope 计为 committed。

`rollbackAllWork()` 存在同样模式：closed connection 被列入 failedResources，但不会导致
rollback 失败向上传播。

该分支可由以下场景触发：

* 业务或第三方代码提前关闭 scope connection；
* 资源刷新进入 draining，超过默认 60 秒后 `forceCloseOnDrainTimeout=true` 强制关闭旧池；
* 应用关闭时 `closeAllDataSources()` 强制关闭仍有活动引用的池。

建议：

* commit 时 closed connection 至少应标记为 in-doubt 并抛出 `TransactionOutcomeException`；
* rollback 时 closed connection 应标记为 rollback failed，不能将 scope 记为完整回滚；
* PoolEntry 强制关闭应能通知对应 scope/lease 已失效，使 owner 在返回业务成功前明确失败；
* 增加“drain 强制关闭后 scope commit”的故障注入测试。

### RDB-03（P1）：手工事务段的结果模型不完整

当前有三套显式提交方式：

1. `CommitTransactionOperation` 的 all/list commit/rollback；
2. `WriteSqlOperation` 的逐行 commit；
3. `WriteSqlOperation` 的 batch commit。

它们没有共享同一个 outcome 和 scope 状态模型。具体问题包括：

* `CommitTransactionOperation` list commit 失败时把资源放进 failed 列表，
  `inDoubtResources` 固定为空；commit 异常的结果实际上不可确定。
* `AbstractSourceConnectThreadHolder.commit(DataService)` 在该数据源没有活动连接时直接返回，
  list 操作仍会把该 databaseCode 计为成功。
* 手工 commit 后没有记录 `committedSegments`；后续节点失败时，外层 rollback 的结果不能说明
  哪些事务段已经不可撤销。
* 外层 `commitAllWork()` 有结构化 `TransactionOutcome`，但不能覆盖前面已经直接 commit 的结果。

建议所有事务节点和写入算子只调用统一 segment API，并让 API 返回以下结构：

```text
operation
status
attemptedResources
committedResources
rolledBackResources
failedResources
inDoubtResources
committedSegments
```

不存在活动 connection 时应返回 `NO_ACTIVE_TRANSACTION`，不能记为成功提交。

### RDB-04（P1）：资源配置更新没有统一管理旧池

池自身已改用稳定 serviceId，解决了旧报告中的可变键问题；但配置变更的 orchestration 仍位于
`DataServiceController`，没有下沉到资源管理服务。

当前 Controller 根据“更新后的 serviceType”选择 refresh：

```text
新类型 D -> refreshDataSource
新类型 R -> refreshRedisClient
其他类型 -> 不处理池
```

如果资源由 D 改成 R/H/E，旧 Hikari 池不会执行 `delDataSource()`；之后删除该资源时又只按当前类型
删除对应池，旧 DB 池可以一直留到应用关闭。R 改成 D 也有对称问题。

另外，非 Controller 代码可以直接调用 `DataServiceManager.updateService()`，该服务只更新数据库记录，
不会刷新静态池。持久化配置和运行时池配置可能长期不一致。

建议：

1. 如果业务不允许修改 serviceType，应在服务层强制其不可变。
2. 如果允许修改，使用 `refreshResource(oldConfig, newConfig)`：先按旧类型摘除/drain，再按新类型创建。
3. 数据库记录更新、缓存失效和池替换应由同一个 ResourceRegistry service 编排；Controller 不直接调用
   静态池工具类。
4. 为 D→R、D→H、R→D、绕过 Controller 更新配置补回归测试。

### RDB-05（P1）：当前生产入口缺少 scope 断言和专项回归

事实审计没有发现当前两个 Spring Boot 应用从无 scope 调用动态数据库连接：REST 动态数据接口由
`MetadataJdbcTransactionAspect` 建立 scope，DDE 及 Quartz/`@Scheduled` 触发的 `RunOptApi` 由
`BizOptFlowImpl.run()` 建立 scope，模块内部使用 `runInner()`。

但 `AbstractSourceConnectThreadHolder.fetchConnect()` 本身不检查 scope，
`MetaObjectServiceImpl` 的公共方法也不表达这个前置条件。该设计使调用链安全依赖静态审计，后续新增
Spring Bean 或调度任务时容易遗漏事务边界。`SqlDictionaryMapSupplier` 的全局缓存延迟加载也应当由
当前实际调用链测试证明始终发生在已有 scope 内。

建议：

1. 不改变当前两个 Spring Boot 入口的生命周期模型，在低层 fetch 增加活动 scope 断言；
2. 给两个应用分别增加 Controller、`@Scheduled`、Quartz DDE 成功/异常后的连接归还测试；
3. 给 `MetaObjectServiceImpl`/Supplier 增加“scope 内允许、scope 外明确失败”的契约测试；
4. 不为不存在的非 Spring 生产入口增加另一个 ResourcePoolManager 生命周期分支。

### RDB-06（P1）：关闭失败被隐藏后仍清除注册信息

`AbstractDBConnectPools.closeDataSource()` 捕获异常后只写日志；`PoolEntry.close()` 已经先把状态切换为
CLOSED/FORCED_CLOSED，随后无论 closeAction 是否真正成功都会执行 callback。ThreadLocal 的
`releaseAllConnect()` 也会在逐资源关闭后无条件 clear Map。

这符合 best-effort 清理，但会造成“注册表显示已关闭，真实驱动资源仍可能存活”的观测缺口。

建议：

* close action 返回结构化结果并增加 close failure 计数；
* PoolEntry 增加 `CLOSE_FAILED` 状态或保留失败条目供管理端点观察/重试；
* Connection close 失败时仍要释放逻辑引用，但必须把物理关闭失败关联到 scope outcome；
* 对 close、Hikari shutdown 和驱动异常做故障注入测试。

### RDB-07（P2）：只读操作也持有长事务连接

每个 HikariDataSource 默认 `autoCommit=false`。`QuerySqlOperation`、`SchemaInspectOperation`、
`MetaObjectServiceImpl` 的查询以及 SQL 字典加载都会把 connection 保留到最外层 DDE scope 结束。

如果流程先查询数据库，再执行 HTTP/ES/文件处理/循环，数据库连接和只读事务会在这些非数据库步骤
期间继续占用。不同数据库隔离级别下还可能长期保留快照、MVCC 版本或锁。

建议增加明确的连接模式：

* `FLOW_TRANSACTION`：当前行为，用于需要同一数据库读写一致性的流程；
* `READ_ONLY_STATEMENT`：独立只读连接，查询结束立即归还；
* `TRANSACTION_SEGMENT`：显式短事务段，提交后释放或重新借用。

同时设置最大 scope 时长/最大 connection 持有时长，超过阈值告警或取消流程。

### RDB-08（P2）：多数据库仍是 best-effort 本地事务

`commitAllWork()` 遍历 ConcurrentHashMap 中的连接逐个 commit。遍历顺序不构成稳定业务顺序；数据库 A
成功、数据库 B 失败时无法回滚 A。当前 `TransactionOutcome` 已能表达 committed/failed/in-doubt，
这是正确进步，但结果主要存在异常、日志和内存指标中，没有持久化协调记录。

如果业务需要强原子性，应使用 XA/JTA；如果接受最终一致性，应使用 Saga/Outbox/补偿，并持久化每个
事务段的 outcome。仅再次调用 rollback 不能消除已提交或 in-doubt 状态。

### RDB-09（P2）：当前 DDE 尚无异步资源节点，scope API 仍需防误用

当前 DDE engine 没有发现 `CompletableFuture`、线程池或 parallel stream 访问动态数据库资源的生产节点。
嵌套 `beginScope()` 增加全局 depth。若 nested scope 没有执行 `close()`，owner commit 看到
`depth > 1` 会直接返回，owner close 只减少一次 depth，最终 ScopeState 和连接都可能保留在线程上。

当前两个生产入口都使用 finally close，正常 DDE 模块还直接调用 `runInner()`，因此主路径安全。
`registerAsyncTask()` 目前只提供等待关系；如果将来新增异步资源节点，必须在子线程建立独立 scope，
不能传播父线程的 JDBC Connection。该项是接口防御和未来开发约束，不是当前已发生的泄漏。

建议：

* 所有手工 scope 用 try-with-resources 模板，禁止手工分散调用；
* owner close 时校验 depth 必须回到 1，发现未关闭 nested token 时 rollback/release 并报警；
* 不跨线程传播 JDBC Connection；若新增异步节点，必须在自己的线程内建立并关闭独立 scope；
* 在新增异步能力前先补 executor 和 scope 归属测试。

### RDB-10（P2）：参数、连接状态和可观测性仍可加强

当前已有 poolName、可选 leakDetectionThreshold、Hikari MXBean 和 scope 计数，但仍有以下缺口：

* connectionTimeout 只校验上限，没有统一校验 Hikari 的下限及
  `minIdle <= maxActive`、validationTimeout、idleTimeout、maxLifetime 之间的关系；
* `minimumIdle` 默认 5，在大量低频数据源场景会维持较多物理连接；
* leakDetectionThreshold 默认关闭，未受管借用默认没有借出栈；
* scope 指标只记录 serviceId，不记录实际 pool version、连接借用时间和事务段；
* networkTimeout 恢复失败被忽略，连接继续留在 scope，可能影响后续节点。

建议统一校验配置并输出最终生效值；接入 Micrometer/JMX 告警：

* active/max、idle、total、awaiting；
* 当前/旧版本池数量和 draining 剩余时间；
* active scope 数、最大年龄、持有 serviceId/version；
* unmanaged/dirty/forced-close/close-failed/in-doubt 计数；
* connection checkout 时长和可选采样调用栈。

连接属性恢复失败时应将连接标记为不可继续复用，设置 rollback-only 并在 scope 结束时淘汰连接。

## 5. `MetaObjectServiceImpl` 专项判断

### 5.1 当前正常路径

`MetaObjectServiceImpl` 的已知生产调用主要来自：

* `MetaObjectController`：入口有 `@MetadataJdbcTransaction`；
* `MetadataQueryOperation/MetadataUpdateOperation`：位于 `BizOptFlowImpl.run()` scope 内。

因此当前这些主路径会在最外层提交/回滚后归还连接。

`DataSchemaServiceImpl.generateSqlFields()` 是另一个真实的 API 应用入口。它由
`DataSchemaController.generateSqlColumn()` 调用，方法本身标注 `@MetadataJdbcTransaction`，并在
scope 内调用 `AbstractSourceConnectThreadHolder.fetchConnect()` 执行元数据查询；正常返回、异常和
`Error` 路径均由同一 AOP advice 负责提交/回滚/释放。`DataSchemaServiceImpl.generateTableColumns()`
只读取已缓存的 `MetaTable`，不借用动态 JDBC 连接。由于 timed-task-agent 排除了 Controller，且未发现
其余生产调用点，本入口目前只计入 `locode-background-apis` 的 Controller 审计。

该方法会捕获元数据查询的 `SQLException` 并退回 SQL 文本解析结果，因此数据库不可用可能表现为
“字段推断成功但未使用数据库元数据”。这不改变 scope 的释放责任，但整改测试必须分别验证连接归还和
错误可观测性；建议至少增加 fallback 计数/日志上下文，避免把连接故障完全隐藏。

### 5.2 当前事实和改进点

该类是公开 Spring Service，类级 `@Transactional` 管理的是平台自身数据源；动态数据源连接仍由
`AbstractSourceConnectThreadHolder` 管理。不过当前源码中的所有生产调用点已核对：Controller 调用有
`@MetadataJdbcTransaction`，DDE 调用位于 `BizOptFlowImpl.run()`。因此没有证据表明当前两个应用存在
绕过 scope 的 MetaObjectService 生产调用。

`withNetworkTimeout()` 会先调用 `fetchConnect()`，只负责恢复连接属性，不负责连接生命周期；在已知
Controller/DDE scope 内行为正确。`fetchColumnRefData()` 中的 `SqlDictionaryMapSupplier`、
`fetchDictionaryMapColumns()` 的延迟 Supplier，以及 `DataSchemaServiceImpl.generateSqlFields()` 的
元数据查询也都由 API Controller 或 DDE scope 触发，应通过实际应用测试确认缓存命中、TTL 重载和字段
推断始终发生在 scope 内。

### 5.3 `SqlDictionaryMapSupplier` 中 `Connection` 的关闭责任

`SqlDictionaryMapSupplier.get()` 中的：

```java
Connection conn = AbstractSourceConnectThreadHolder.fetchConnect(sourceInfo);
```

没有在 Supplier 内直接调用 `conn.close()`。这不是当前正常生产路径上的遗漏：这里取得的是
`SourceConnectThreadWrapper` 按 scope 复用的 lease，连接关闭/归还必须由最外层
`TransactionScope.commit()`、`rollback()` 和 `close()` 统一完成；Supplier 只应关闭其内部的
Statement/ResultSet（由 `DatabaseAccess.findObjectsBySql` 负责）。在 API 应用的
`MetaObjectController` 或 DDE 的 `BizOptFlowImpl.run()` scope 中，Supplier 返回、抛出
`SQLException`/`IOException`，连接都会沿 AOP/DDE 的 finally 路径释放。

真正的风险是调用契约没有被低层 API 强制：若未来在无 scope 的线程直接执行 Supplier，当前
`fetchConnect()` 仍可能把 lease 留在 ThreadLocal，Supplier 自身也没有兜底关闭。因此该代码应标记为
“scope 契约和回归测试缺口”，而不是“当前两个生产入口已经发生连接泄漏”。整改时优先在
`fetchConnect()` 增加 scope 断言，并为 scope 内/外分别增加契约测试；不要在 Supplier 中盲目关闭共享连接，
否则会破坏同一事务 scope 后续节点的连接复用。

当前更实际的改进是把调用边界写成代码契约，而不是为不存在的非 Spring 入口增加生命周期组件：

建议重构为两层：

```text
Public MetaObject executor
  └─ 强制 executeInScope / executeRead
       └─ package-private inner methods(Connection, ...)
```

外层 Public API 明确事务模式；内部方法接收现有 Connection，避免每个方法自行访问 ThreadLocal。
如果暂时不能重构，至少在所有公共入口增加活动 scope 断言和明确的 JavaDoc 契约，并保留两个实际
Spring Boot 入口的集成测试。

## 6. 建议目标架构

```text
Spring ResourcePoolLifecycle（两个应用均注册）
  ├─ DataSourceRegistry<serviceId, versioned PoolEntry>
  ├─ close current/draining pools at Context shutdown
  └─ metrics/health

TransactionExecutor
  ├─ executeInFlowTransaction(work)
  ├─ executeReadOnly(work)
  └─ executeSegment(policy, work) -> TransactionOutcome

TransactionContext（线程封闭）
  ├─ owner token / nested tokens
  ├─ resource handles(serviceId, version, borrowedAt)
  ├─ rollbackOnly
  ├─ committedSegments
  └─ inDoubtResources
```

关键原则：

1. 不能在没有 owner 的情况下借出 ThreadLocal connection。
2. Connection 只能由它的 scope/短查询模板关闭，业务节点不得关闭共享连接。
3. 任何 commit exception 都先视为结果未知，不能继续复用连接。
4. 资源配置更新必须按 old/new config 统一替换，不能由 Controller 拼接多个静态调用。
5. 两个 Spring Boot 应用共享同一套 registry 和 scope 实现；Spring 负责应用生命周期，DDE scope
   负责请求/任务级动态连接提交、回滚和归还。

## 7. 分阶段整改建议

### P0：先消除泄漏入口和错误事务复用

1. 修复 `WriteSqlOperation.executeOneByOne()`：写失败 rollback；commit 失败停止、淘汰连接并标记 in-doubt。
2. closed connection 必须使 commit/rollback outcome 失败，不能把 scope 计为 committed/rolledBack。
3. 对 `fetchConnect()` 增加 scope 断言，并为 MetaObject/Supplier 补 scope 内外契约测试。

### P1：统一事务段、配置更新和生命周期

1. 统一 `CommitTransactionOperation`、row/batch commit 和 outer scope 的 outcome/segment 状态。
2. 将 DataService 变更下沉到 ResourceRegistry service，正确处理 serviceType 变化。
3. 在两个 Spring Boot 应用的 Context close 流程中验证 current/draining 池全部关闭。
4. 关闭失败进入结构化状态和指标，不再仅写日志后丢失引用。

### P2：缩短持有时间并完善运营能力

1. 增加 read-only statement/短事务段模式，避免整个混合流程长期占用 JDBC connection。
2. 增加 scope 深度不变量、未来异步 executor 契约和 connection 状态恢复失败处理。
3. 校验所有池参数，增加 Micrometer/JMX、超龄 scope、借用栈采样和告警。
4. 对需要跨数据库一致性的流程引入 XA/JTA 或持久化 Saga/Outbox outcome。

## 8. 回归和故障注入清单

每个测试结束后至少检查：Hikari active=0、ThreadLocal 为空、scope active 回到基线、PoolEntry references=0。

| 编号 | 场景 | 验收标准 |
| --- | --- | --- |
| T-01 | API 应用 `MetaObjectController` 动态数据成功请求 | `@MetadataJdbcTransaction` 完成后 active=0、scope 回到基线 |
| T-02 | API 应用 `MetaObjectController` 抛 RuntimeException/checked/Error | rollback/release 都执行，原异常或错误继续传播 |
| T-03 | timed-task-agent Quartz `RunTaskJob` 执行 DDE | job 正常/异常后连接归还，`runningTask` finally 不影响 scope 清理 |
| T-04 | background-apis `FlowTimedTaskScheduler` 执行 DDE | `@Scheduled` 成功/异常后连接归还 |
| T-05 | MetaObject SQL 字典首次加载和 TTL 重载 | 两种加载都发生在 DDE/Controller scope 内，active=0 |
| T-06 | API 应用 `DataSchemaController.generateSqlColumn` 成功/异常 | `DataSchemaServiceImpl.generateSqlFields()` 的 scope 提交/回滚后 active=0 |
| T-07 | 逐行写 SQL 失败 | 该行先 rollback，下一行从干净事务开始 |
| T-08 | 逐行/批次 commit 抛异常 | 停止继续写，结果包含 in-doubt，连接不再复用 |
| T-09 | draining 超时强制关闭活动连接 | scope commit 明确失败，不能计为 committed |
| T-10 | 手工 commit 不存在的连接 | 返回 `NO_ACTIVE_TRANSACTION`，不计成功 |
| T-11 | 手工 list commit 部分失败 | committed/failed/in-doubt 列表正确 |
| T-12 | DataService 类型 D→R/H/E | 旧 Hikari 池进入 draining 并最终关闭 |
| T-13 | Controller 修改 URL/凭据/extProps | 新 scope 使用新池，旧池按引用归还并关闭 |
| T-14 | 两个应用的 ApplicationContext 关闭 | current/draining DB/Redis 池全部关闭，active scope 有告警 |
| T-15 | nested scope 漏 close（契约测试） | owner 检测并 rollback/release，不留下 ThreadLocal |
| T-16 | 两个数据库 commit 一成一败 | 结构化并持久化部分提交/in-doubt 结果 |

## 9. 最终判断

当前实现已经解决了旧版本最明显的“可变池键、立即关闭旧池、异常不释放”等问题，正常 DDE 主路径的
连接归还机制基本成立。但资源 API 仍允许无 owner 借用，事务节点又可以直接 commit 同一条 scope
connection，导致“池生命周期改进”和“事务结果正确性”之间仍有缺口。

整改优先级不应再放在重写 Hikari 池缓存，而应集中在三个实际生产边界：

1. 强制 API Controller、Quartz/`@Scheduled` DDE 和内部动态数据服务都遵守 scope owner；
2. 统一外层事务、手工事务段和 row/batch commit 的 outcome；
3. 让两个 Spring Boot 应用的资源 registry、Context close 和配置刷新行为可验证、可观测。

完成 P0/P1 并通过两个应用的 MySQL 集成和故障注入前，不能仅凭常规 HTTP/DDE 成功请求中的 active
connection 回落，认定动态关系数据库连接管理已经闭环。

## 附录：关键源码证据

| 文件 | 关键位置 | 说明 |
| --- | --- | --- |
| `resource/transaction/AbstractDBConnectPools.java` | 32-35, 51-88 | DB pool registry 和 Hikari 配置 |
| `resource/transaction/AbstractDBConnectPools.java` | 103-153 | 刷新、删除、借用和 closeAll |
| `resource/transaction/AbstractDBConnectPools.java` | 193-233 | draining 和 leased connection proxy |
| `resource/transaction/PoolEntry.java` | 15-16, 59-134 | 静态 drainer、引用计数、强制关闭状态机 |
| `resource/transaction/AbstractSourceConnectThreadHolder.java` | 39-98 | scope owner/depth、脏资源拒绝、统一释放 |
| `resource/transaction/AbstractSourceConnectThreadHolder.java` | 160-249 | 无 scope 校验的 fetch 和兼容 commit/release API |
| `resource/transaction/SourceConnectThreadWrapper.java` | 33-52 | ThreadLocal JDBC connection 获取和复用 |
| `resource/transaction/SourceConnectThreadWrapper.java` | 104-177 | 多连接 commit/rollback outcome |
| `resource/transaction/SourceConnectThreadWrapper.java` | 179-205 | 资源关闭异常和 Map 清理 |
| `resource/transaction/TransactionScope.java` | 25-82 | owner commit/rollback/close 和异步等待 |
| `resource/transaction/ResourcePoolLifecycle.java` | 15-28 | 两个 Spring Boot 应用共享的全局池关闭桥接 |
| `background-apis/.../IdePlatformApplication.java` | 8-14 | API 应用唯一生产启动入口 |
| `timed-task-agent/.../AgentApplication.java` | 17-33 | 定时任务应用唯一生产启动入口 |
| `dde/engine/impl/BizOptFlowImpl.java` | 121-138 | DDE 自定义 scope 主边界 |
| `dde/engine/impl/BizOptFlowImpl.java` | 633-670 | 重试与活动资源保护 |
| `dde/engine/impl/BizOptFlowImpl.java` | 710-769 | 子模块使用 `runInner()` 复用外层 scope |
| `dde/engine/bizopt/data/CommitTransactionOperation.java` | 49-115 | 手工事务段和不完整 in-doubt 表达 |
| `dde/engine/bizopt/data/WriteSqlOperation.java` | 206-260 | flow/batch/continue 事务策略 |
| `dde/engine/bizopt/data/WriteSqlOperation.java` | 298-324 | 批次直接 commit/rollback |
| `dde/engine/bizopt/data/WriteSqlOperation.java` | 705-737 | 逐行直接 commit、异常不 rollback |
| `resource/service/impl/MetaObjectServiceImpl.java` | 46-83 | Spring 注解和共享连接 timeout 包装 |
| `resource/service/impl/MetaObjectServiceImpl.java` | 全类多处 `fetchConnect` | 公共 Service 对外层自定义 scope 的隐式依赖 |
| `resource/controller/DataServiceController.java` | 137-155 | 配置变化判断和按新类型刷新 |
| `resource/controller/DataSchemaController.java` | 43-58 | API 应用真实字段推断入口，委托带 `@MetadataJdbcTransaction` 的 Service |
| `resource/service/impl/DataSchemaServiceImpl.java` | 57-93 | 在 AOP scope 内借用动态连接执行 SQL 元数据查询 |
| `src/test/.../DdeMysqlIntegrationTestBase.java` | 42-96, 145-190 | 非 Spring MySQL 测试 fixture；直接配置池并显式包裹 scope，不代表生产入口 |
