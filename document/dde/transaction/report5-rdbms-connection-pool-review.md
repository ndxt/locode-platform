# 非 Spring 托管关系数据库连接（池）管理专项分析

审查日期：2026-08-05
审查版本：`ddceffda`
审查范围：

* `document/dde/transaction` 中的现有设计和历史审查文档；
* `net.locode.platform.resource.transaction` 中的连接池、资源 scope 和事务实现；
* `net.locode.platform.dde.engine` 中的 DDE 执行入口和关系数据库节点；
* `MetaObjectServiceImpl` 中动态数据源连接的使用方式；
* 与池刷新、关闭和 DDE 事务策略直接相关的少量调用代码。

本报告聚焦平台自行管理的动态关系数据库连接，不评价 Spring 默认数据源的
`PlatformTransactionManager`。审查方式为静态代码和调用链分析，没有执行压力测试或数据库故障注入。

## 1. 结论摘要

当前版本相对 `report2.md`、`report3.md` 已完成一轮实质性整改：数据库池已使用稳定
`serviceId` 作为键，借用连接增加了版本和引用计数，刷新采用 draining，DDE 引入了
owner/depth/rollback-only scope，AOP 改成了 `@Around`，提交/回滚和连接释放也基本位于
`finally` 路径。正常通过 `BizOptFlowImpl.run()` 或带 `@MetadataJdbcTransaction` 的入口执行时，
没有发现普通成功/异常路径必然泄漏数据库连接。

但当前设计仍不能被判定为“非 Spring 调用下连接生命周期闭环”。最主要的问题是：

1. `fetchConnect()` 仍允许在没有活动 scope 时借出连接，底层会把连接放入 ThreadLocal，
   但没有自动关闭边界；这是一条确定的条件性连接泄漏路径。
2. `WriteSqlOperation` 的逐行提交路径在写入或 `commit()` 抛出 `SQLException` 后没有先
   `rollback()`，却继续复用同一个连接；提交异常还会被降级为普通行错误，丢失 in-doubt 语义。
3. draining 超时默认可强制关闭仍在使用的池，但 scope 提交时遇到 closed connection 只记录
   `failedResources`，不会抛异常，存在“实际未提交、scope 却记为 committed”的错误结果。
4. 手工事务段、批次提交和多数据源提交的结果模型尚未统一；外层 rollback 无法撤销已经提交的
   行或批次，部分路径也没有正确记录 in-doubt。
5. 全局池的关闭仍由 Spring `@PreDestroy` 桥接；非 Spring 容器必须自行调用 closeAll，
   `PoolEntry` 的静态 draining 调度线程也没有显式关闭 API。

### 1.1 当前问题清单

| 编号 | 优先级 | 问题 | 判定 |
| --- | --- | --- | --- |
| RDB-01 | P0 | `fetchConnect()` 不强制活动 scope，独立 Service/Supplier/异步线程调用可长期占用连接 | 条件明确的连接泄漏 |
| RDB-02 | P0 | `WriteSqlOperation` 逐行失败不 rollback，commit 失败仍可能继续复用连接 | 数据一致性和事务状态错误 |
| RDB-03 | P1 | 顶层 `beginScope()` 发现脏 ThreadLocal 只拒绝、不清理，且该资源不进入 scope 指标 | 泄漏持续并污染线程 |
| RDB-04 | P1 | draining 强制关闭后，closed connection 可能被外层当作提交/回滚成功 | 事务结果错误 |
| RDB-05 | P1 | 手工 commit/list 和批次 commit 的 outcome 不完整，未使用连接也可被记为成功 | in-doubt/结果失真 |
| RDB-06 | P1 | 资源类型变更及绕过 Controller 的配置更新没有统一摘除/刷新旧池 | 条件性旧池遗留和配置不一致 |
| RDB-07 | P1 | 非 Spring 生命周期没有统一 owner，draining executor 不能关闭 | 热重载/嵌入式运行生命周期不完整 |
| RDB-08 | P1 | close 失败主要只记日志，PoolEntry/ThreadLocal 仍按已关闭清理 | 真实资源状态不可确认 |
| RDB-09 | P2 | 所有借用连接均 `autoCommit=false`，只读和混合流程也持有到最外层 scope 结束 | 长事务和池压力 |
| RDB-10 | P2 | 多数据库仍是非确定顺序的 best-effort commit，outcome 未持久化 | 已声明限制，仍需业务补偿 |
| RDB-11 | P2 | 嵌套 scope/异步任务依赖调用约定，漏掉 nested close 可留下整个外层 scope | API 易误用 |
| RDB-12 | P2 | 池参数校验、超龄 scope、未受管借用和连接状态恢复的观测不足 | 运维和定位能力不足 |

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

需要特别说明：`ResourcePoolLifecycle` 只在 Spring 容器注册并销毁该 Bean 时生效；它不能证明
静态资源管理在纯非 Spring 运行环境中已经闭环，也不能清理其他线程里的 ThreadLocal wrapper。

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
* `MetaObjectController` 的动态数据接口通过 `@MetadataJdbcTransaction` 建立 scope。
* `QuerySqlOperation`、`RunSqlOperation`、`WriteSqlOperation` 中直接创建的
  `PreparedStatement/ResultSet` 基本都采用 try-with-resources。

### 3.4 不安全调用链

以下调用方式没有类型或运行时检查保证连接最终关闭：

```text
直接调用 MetaObjectServiceImpl 公共方法
直接执行某个 BizOperation.runOpt()
SqlDictionaryMapSupplier.get()
自定义/缓存/定时/异步线程调用 fetchConnect()
              │
              ▼
fetchConnect() 创建 ThreadLocal wrapper 并借连接
              │
              └─ 没有 scope owner，也没有自动 release
```

## 4. 详细问题分析

### RDB-01（P0）：无 scope 借用连接仍被允许

`AbstractSourceConnectThreadHolder.fetchConnect()` 无条件创建/取得 wrapper，再调用
`wrapper.fetchConnect(description, true)`。`registerScopeResource()` 只在 ScopeState 存在时记录指标，
但没有在 ScopeState 不存在时拒绝借用。

连接随后被保存在 ThreadLocal Map 中。除非调用方显式执行旧兼容 API
`commitAndRelease()/rollbackAndRelease()`，或者之后进入一个能够正常完成的 scope，否则没有代码会
调用 `Connection.close()`。

当前容易触发该问题的可复用组件是 `MetaObjectServiceImpl`：类中有二十余处
`fetchConnect()`，公共方法本身既不建立 scope，也不关闭连接。类上的 Spring `@Transactional`
只管理 Spring 配置的数据源，不能管理这里按 `DataService` 动态创建的 Hikari connection。

`SqlDictionaryMapSupplier` 同样直接调用 `fetchConnect()`。当前 REST 和 DDE 主路径有外层 scope，
但 Supplier 被全局缓存后可以在任意调用线程执行；一旦在无 scope 的后台/异步线程中加载，连接会
留在线程上。

影响：

* 在线程池中每个线程、每个 serviceId 最多长期持有一条 active connection；
* 连接默认 `autoCommit=false`，写调用还可能留下未提交事务和数据库锁；
* Hikari `maxLifetime/idleTimeout` 不能正常回收仍处于 active 状态的借出连接；
* 默认 `maxActive=50` 时，约 50 个泄漏线程即可使单个数据源池耗尽。

建议：

1. `fetchConnect/fetchRedisConnect/fetchHttpContext/fetchESClient` 默认要求
   `isManagedScopeActive()==true`，在借出任何资源前失败。
2. 为非事务短查询提供独立 API，例如 `executeRead(DataService, SqlWork<T>)`，内部直接借连接并
   try-with-resources；不要把短查询连接放入 ThreadLocal。
3. 为事务调用提供统一模板 `executeInScope(...)`，把 begin/commit/rollback/close 固化在一处。
4. 旧 `commitAndRelease()/rollbackAndRelease()` 标记为兼容 API，逐步禁止新代码调用。

### RDB-02（P0）：逐行提交失败后连接状态没有恢复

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

### RDB-03（P1）：脏 ThreadLocal 被拒绝但不会清理

顶层 `beginScope()` 发现 wrapper 非空时会增加 `dirtyEntryRejected` 并抛出异常。这能够避免把上一调用
遗留的连接误提交到新 DDE API，是必要保护；但异常路径没有 rollback、release 或 ThreadLocal remove。

结果是同一个工作线程后续每次进入 DDE 都会继续被拒绝，原连接仍保持 active。因为该连接是在没有
ScopeState 时创建的，`TransactionScopeMetrics.activeScopes` 也看不到它，只能从 Hikari active 数量
间接判断。

建议的处理顺序是：

1. 先通过 RDB-01 从源头禁止新的未受管借用；
2. 为遗留兼容调用增加显式 `abortUnmanagedResources()`，只允许 rollback + release，绝不 commit；
3. 顶层入口发现脏资源时记录 serviceId、持有时长和首次借用栈，执行可配置的安全回滚清理后仍返回错误；
4. 增加 `unmanagedResourceCount` 和按线程的快照，不能只记录拒绝次数。

### RDB-04（P1）：closed connection 没有使 scope 提交失败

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

### RDB-05（P1）：手工事务段的结果模型不完整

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

### RDB-06（P1）：资源配置更新没有统一管理旧池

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

### RDB-07（P1）：非 Spring 生命周期不完整

`ResourcePoolLifecycle` 是 Spring `@Component`，只有 Spring 销毁 ApplicationContext 时才会调用
`@PreDestroy closeAll()`。如果 core/DDE 被嵌入非 Spring 进程、独立测试容器或手工创建对象，静态
Hikari registry 没有自动关闭 owner。

同时 `PoolEntry` 使用静态单线程 `ScheduledExecutorService` 处理 draining timeout。线程虽然是 daemon，
但没有 shutdown 方法；热重载或多 ClassLoader 场景下可能保留旧类加载器和调度线程。

建议提供显式、幂等、可组合的生命周期组件：

```java
try (ResourcePoolManager pools = ResourcePoolManager.open()) {
    // DDE runtime
}
```

`close()` 应关闭 current/draining 池、取消任务并 shutdown draining executor。Spring
`ResourcePoolLifecycle` 只作为该组件的适配器，而不是唯一 owner。

### RDB-08（P1）：关闭失败被隐藏后仍清除注册信息

`AbstractDBConnectPools.closeDataSource()` 捕获异常后只写日志；`PoolEntry.close()` 已经先把状态切换为
CLOSED/FORCED_CLOSED，随后无论 closeAction 是否真正成功都会执行 callback。ThreadLocal 的
`releaseAllConnect()` 也会在逐资源关闭后无条件 clear Map。

这符合 best-effort 清理，但会造成“注册表显示已关闭，真实驱动资源仍可能存活”的观测缺口。

建议：

* close action 返回结构化结果并增加 close failure 计数；
* PoolEntry 增加 `CLOSE_FAILED` 状态或保留失败条目供管理端点观察/重试；
* Connection close 失败时仍要释放逻辑引用，但必须把物理关闭失败关联到 scope outcome；
* 对 close、Hikari shutdown 和驱动异常做故障注入测试。

### RDB-09（P2）：只读操作也持有长事务连接

每个 HikariDataSource 默认 `autoCommit=false`。`QuerySqlOperation`、`SchemaInspectOperation`、
`MetaObjectServiceImpl` 的查询以及 SQL 字典加载都会把 connection 保留到最外层 DDE scope 结束。

如果流程先查询数据库，再执行 HTTP/ES/文件处理/循环，数据库连接和只读事务会在这些非数据库步骤
期间继续占用。不同数据库隔离级别下还可能长期保留快照、MVCC 版本或锁。

建议增加明确的连接模式：

* `FLOW_TRANSACTION`：当前行为，用于需要同一数据库读写一致性的流程；
* `READ_ONLY_STATEMENT`：独立只读连接，查询结束立即归还；
* `TRANSACTION_SEGMENT`：显式短事务段，提交后释放或重新借用。

同时设置最大 scope 时长/最大 connection 持有时长，超过阈值告警或取消流程。

### RDB-10（P2）：多数据库仍是 best-effort 本地事务

`commitAllWork()` 遍历 ConcurrentHashMap 中的连接逐个 commit。遍历顺序不构成稳定业务顺序；数据库 A
成功、数据库 B 失败时无法回滚 A。当前 `TransactionOutcome` 已能表达 committed/failed/in-doubt，
这是正确进步，但结果主要存在异常、日志和内存指标中，没有持久化协调记录。

如果业务需要强原子性，应使用 XA/JTA；如果接受最终一致性，应使用 Saga/Outbox/补偿，并持久化每个
事务段的 outcome。仅再次调用 rollback 不能消除已提交或 in-doubt 状态。

### RDB-11（P2）：嵌套 scope 和异步任务 API 易误用

嵌套 `beginScope()` 增加全局 depth。若 nested scope 没有执行 `close()`，owner commit 看到
`depth > 1` 会直接返回，owner close 只减少一次 depth，最终 ScopeState 和连接都可能保留在线程上。

当前生产入口都使用 finally close，正常 DDE 模块还直接调用 `runInner()`，因此主路径安全；但公开 API
仍允许非 Spring 调用者漏掉 nested close。

异步任务只通过 `registerAsyncTask()` 注册“等待关系”，不会传播 ThreadLocal connection。子线程若直接
调用 `fetchConnect()`，会建立独立且无 owner 的 ThreadLocal 资源，重新触发 RDB-01。

建议：

* 所有 scope 用 try-with-resources 模板，禁止手工分散调用；
* owner close 时校验 depth 必须回到 1，发现未关闭 nested token 时 rollback/release 并报警；
* 不跨线程传播 JDBC Connection；异步任务必须在自己的线程内建立并关闭独立 scope；
* 提供受控 executor wrapper，而不是只提供 `CompletionStage` 等待列表。

### RDB-12（P2）：参数、连接状态和可观测性仍可加强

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

### 5.2 结构性风险

该类是公开 Spring Service，类级 `@Transactional` 容易让调用者误以为其中所有数据库连接均由 Spring
管理；实际动态连接完全依赖 `AbstractSourceConnectThreadHolder`。任何新的 Service、任务、监听器或
脚本直接调用其公共方法，都可能绕过自定义 scope。

`withNetworkTimeout()` 也会先调用 `fetchConnect()`，它只恢复连接属性，不负责连接生命周期。
`fetchColumnRefData()` 中直接构造的 `SqlDictionaryMapSupplier` 和 `fetchDictionaryMapColumns()` 注册的
延迟 Supplier 同样继承这一风险。

建议重构为两层：

```text
Public MetaObject executor
  └─ 强制 executeInScope / executeRead
       └─ package-private inner methods(Connection, ...)
```

外层 Public API 明确事务模式；内部方法接收现有 Connection，避免每个方法自行访问 ThreadLocal。
如果暂时不能重构，至少在所有公共入口增加活动 scope 断言和明确的 JavaDoc 契约。

## 6. 建议目标架构

```text
ResourcePoolManager (AutoCloseable, 非 Spring 可直接拥有)
  ├─ DataSourceRegistry<serviceId, versioned PoolEntry>
  ├─ DrainingScheduler（可 shutdown）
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
5. Spring 只负责适配生命周期和注解，核心资源管理本身必须可在非 Spring 环境正确启动和关闭。

## 7. 分阶段整改建议

### P0：先消除泄漏入口和错误事务复用

1. `fetchConnect()` 在无活动 scope 时拒绝借连接；提供明确短查询 API。
2. 修复 `WriteSqlOperation.executeOneByOne()`：写失败 rollback；commit 失败停止、淘汰连接并标记 in-doubt。
3. closed connection 必须使 commit/rollback outcome 失败，不能把 scope 计为 committed/rolledBack。
4. 为 `MetaObjectServiceImpl` 和 SQL 字典 Supplier 补无 scope 防护测试。

### P1：统一事务段、配置更新和生命周期

1. 统一 `CommitTransactionOperation`、row/batch commit 和 outer scope 的 outcome/segment 状态。
2. 增加脏 ThreadLocal 的 rollback-only 清理通道和可观测信息。
3. 将 DataService 变更下沉到 ResourceRegistry service，正确处理 serviceType 变化。
4. 提供非 Spring `ResourcePoolManager.close()`，同时关闭 draining executor。
5. 关闭失败进入结构化状态和指标，不再仅写日志后丢失引用。

### P2：缩短持有时间并完善运营能力

1. 增加 read-only statement/短事务段模式，避免整个混合流程长期占用 JDBC connection。
2. 增加 scope 深度不变量、异步 executor 契约和 connection 状态恢复失败处理。
3. 校验所有池参数，增加 Micrometer/JMX、超龄 scope、借用栈采样和告警。
4. 对需要跨数据库一致性的流程引入 XA/JTA 或持久化 Saga/Outbox outcome。

## 8. 回归和故障注入清单

每个测试结束后至少检查：Hikari active=0、ThreadLocal 为空、scope active 回到基线、PoolEntry references=0。

| 编号 | 场景 | 验收标准 |
| --- | --- | --- |
| T-01 | 无 scope 直接 `fetchConnect()` | 借连接前失败，Hikari active 不增加 |
| T-02 | 线程池直接调用 `MetaObjectServiceImpl`/SQL 字典 Supplier | 不泄漏；必须显式建立 scope 或走短查询模板 |
| T-03 | 制造脏 ThreadLocal 后进入新 DDE | 旧资源 rollback+release，有明确告警和 serviceId |
| T-04 | 逐行写 SQL 失败 | 该行先 rollback，下一行从干净事务开始 |
| T-05 | 逐行/批次 commit 抛异常 | 停止继续写，结果包含 in-doubt，连接不再复用 |
| T-06 | draining 超时强制关闭活动连接 | scope commit 明确失败，不能计为 committed |
| T-07 | 手工 commit 不存在的连接 | 返回 NO_ACTIVE_TRANSACTION，不计成功 |
| T-08 | 手工 list commit 部分失败 | committed/failed/in-doubt 列表正确 |
| T-09 | DataService 类型 D→R/H/E | 旧 Hikari 池进入 draining 并最终关闭 |
| T-10 | 绕过 Controller 更新 URL/凭据/extProps | 运行时池同步刷新或服务层拒绝该调用 |
| T-11 | 非 Spring runtime close | current/draining 池关闭，drainer 线程退出 |
| T-12 | nested scope 漏 close | owner 检测并 rollback/release，不留下 ThreadLocal |
| T-13 | 连接 close/Hikari shutdown 故障 | close failure 可观察，注册表状态不伪装为成功 |
| T-14 | 长只读 + HTTP/文件混合流程 | 只读模式在查询后归还连接，或有超龄告警 |
| T-15 | 两个数据库 commit 一成一败 | 结构化并持久化部分提交/in-doubt 结果 |

## 9. 最终判断

当前实现已经解决了旧版本最明显的“可变池键、立即关闭旧池、异常不释放”等问题，正常 DDE 主路径的
连接归还机制基本成立。但资源 API 仍允许无 owner 借用，事务节点又可以直接 commit 同一条 scope
connection，导致“池生命周期改进”和“事务结果正确性”之间仍有缺口。

整改优先级不应再放在重写 Hikari 池缓存，而应集中在三条主线：

1. 强制所有 ThreadLocal connection 都有 scope owner；
2. 统一外层事务、手工事务段和 row/batch commit 的 outcome；
3. 让资源 registry 在非 Spring 环境也拥有完整、可关闭、可观测的生命周期。

完成 P0/P1 并通过上述故障注入前，不能仅凭常规 HTTP/DDE 成功请求中的 active connection 回落，
认定整个非 Spring 关系数据库连接管理已经闭环。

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
| `resource/transaction/ResourcePoolLifecycle.java` | 15-28 | 仅由 Spring `@PreDestroy` 驱动的全局池关闭 |
| `dde/engine/impl/BizOptFlowImpl.java` | 121-138 | DDE 非 Spring scope 主边界 |
| `dde/engine/impl/BizOptFlowImpl.java` | 633-670 | 重试与活动资源保护 |
| `dde/engine/impl/BizOptFlowImpl.java` | 710-769 | 子模块使用 `runInner()` 复用外层 scope |
| `dde/engine/bizopt/data/CommitTransactionOperation.java` | 49-115 | 手工事务段和不完整 in-doubt 表达 |
| `dde/engine/bizopt/data/WriteSqlOperation.java` | 206-260 | flow/batch/continue 事务策略 |
| `dde/engine/bizopt/data/WriteSqlOperation.java` | 298-324 | 批次直接 commit/rollback |
| `dde/engine/bizopt/data/WriteSqlOperation.java` | 705-737 | 逐行直接 commit、异常不 rollback |
| `resource/service/impl/MetaObjectServiceImpl.java` | 46-83 | Spring 注解和共享连接 timeout 包装 |
| `resource/service/impl/MetaObjectServiceImpl.java` | 全类多处 `fetchConnect` | 公共 Service 对外层自定义 scope 的隐式依赖 |
| `resource/controller/DataServiceController.java` | 137-155 | 配置变化判断和按新类型刷新 |
