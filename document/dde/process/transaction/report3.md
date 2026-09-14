# DDE 逻辑执行引擎事务与资源连接池整改分析

审查对象：当前版本 `locode-platform-core` 的 DDE 引擎及
`net.locode.platform.resource.transaction` 全部实现
对照材料：`document/dde/transaction/report2.md`（老版本问题报告）
审查方式：源码静态审查、调用链追踪和资源所有权分析；未进行压力或故障注入

## 1. 结论摘要

当前版本已经修复了旧报告中部分数据库获取路径（连接超时上限、测试连接的
try-with-resources、池状态日志、DDE `exitWhenError` 的统一回滚入口），但仍不能
认定事务和资源生命周期在所有调用场景下是安全的。最严重的问题不再局限于
Hikari：数据库池、RedisClient、HTTP Client、ES Client 都被静态池或 ThreadLocal
持有，而释放动作依赖调用方恰好经过某个外层边界。

按优先级归纳：

| 编号 | 级别 | 问题 | 判定 |
| --- | --- | --- | --- |
| N-01 | P0 | 以可变 `DataService` 作为缓存键，数据库池和 RedisClient 配置变更后旧资源无法命中、无法关闭 | 确定性泄露 |
| N-02 | P0 | 事务所有权依赖 `BizOptFlow.run` 或 Controller 注解；独立 Service/后台任务调用可留下 ThreadLocal 和资源 | 条件性确定泄露 |
| N-03 | P0 | `MetadataJdbcTransactionAspect` 只对 `RuntimeException` 回滚，且提交失败被吞掉 | 事务错误/条件性泄露 |
| N-04 | P0 | Redis 操作对 ThreadLocal 返回的连接使用 try-with-resources，下一节点可能复用已关闭连接 | 确定性功能错误 |
| N-05 | P1 | Spring Context 关闭时没有统一关闭 Hikari 池、RedisClient 及游离的客户端 | 生命周期不完整 |
| N-06 | P1 | `setAutoCommit(false)` 或资源创建失败时，已借出的连接/已创建客户端没有统一回收 | 异常路径泄露 |
| N-07 | P1 | ThreadLocal 以 `DataService` 为键且值为 `Object`，配置/类型变化会造成错配；线程池线程没有 finally 清理保障 | 条件性错误和泄露 |
| N-08 | P2 | 所有 DDE 数据库连接都关闭自动提交，读操作也在最终提交；手工 commit/rollback 与外层提交没有 scope 语义 | 事务语义不清晰 |
| N-09 | P2 | 全局 `synchronized`、默认池参数和可观测性不足会放大泄露后的连接耗尽 | 放大/运维风险 |

如果只观察正常的 HTTP Controller 请求，N-03 的常见运行时异常通常会被包装成
`RuntimeException`，连接看起来能够归还；但配置更新、独立调用、Error/受检异常、
Redis 多节点和热重载场景仍会暴露问题。建议先完成 N-01～N-06，再进行运行时验收。

## 2. 当前实现和调用链

### 2.1 DDE API 事务边界

`BizOptFlowImpl.run`（`BizOptFlowImpl.java:102-112`）建立了 DDE API 的主要边界：

```text
run()
  ├─ runInner() -> runModule() -> 各类 BizOperation
  │    └─ moduleSchedule() 调用子 API 的 runInner（不重新提交/释放）
  ├─ 成功：commitAndRelease()
  └─ Exception：rollbackAndRelease()
```

子模块使用 `runInner`（`BizOptFlowImpl.java:583-636`），因此同一线程中的数据库连接
会在整个外层 API 完成时统一提交/回滚，这一点比逐个子模块提交更符合原子性。
但 `run` 只捕获 `Exception`，`Error` 或其他 `Throwable` 直接越过释放逻辑；回滚
失败时还可能覆盖原始业务异常。

### 2.2 JDBC 注解事务边界

`@MetadataJdbcTransaction` 只切入标注方法（`MetadataJdbcTransactionAspect.java:26`），
目前主要标在 `MetaObjectController`。切面采用两个独立 advice：正常返回调用
`commitAndRelease`，异常时仅当 `ex instanceof RuntimeException` 才调用
`rollbackAndRelease`（`MetadataJdbcTransactionAspect.java:37-61`）。因此通过
Controller 代理的常见成功请求能够释放；Service 自调用、非 Spring 对象、定时任务、
脚本直接调用则没有任何自动边界。

### 2.3 资源实际持有关系

```text
AbstractSourceConnectThreadHolder
        │ ThreadLocal<SourceConnectThreadWrapper>
        ▼
Map<DataService, Object> connectPools
        ├─ D -> Hikari Connection（每个 service 一个事务连接）
        ├─ R -> StatefulRedisConnection（底层 RedisClient 在静态 Map）
        ├─ H -> HttpExecutorContext + CloseableHttpClient
        └─ E -> ElasticsearchClient（工厂每次创建，scope 结束关闭）
```

`SourceConnectThreadWrapper.releaseAllConnect`（`SourceConnectThreadWrapper.java:104-126`）
是这些资源的共同释放点。它只在显式 `commitAndRelease`、`rollbackAndRelease` 或
`SourceConnectThreadLocal.remove` 中执行；后者不会被当前 holder 的正常路径调用，
因为 holder 使用的是绕过清理逻辑的 `superRemove()`。

## 3. 详细问题

### N-01（P0）：可变配置对象作为池键，刷新/删除必然有旧资源遗留

证据：

* `AbstractDBConnectPools.DATABASE_SOURCE_POOLS` 类型为
  `ConcurrentHashMap<DataService, HikariDataSource>`（`AbstractDBConnectPools.java:28-30`）。
* Redis 使用同样的 `Map<DataService, RedisClient>`（`AbstractRedisConnectPools.java:20-21`）。
* `DataService.equals/hashCode` 包含 `serviceUrl`、`serviceId`、`username`、`password`
  （`DataService.java:68-94`），这些字段在编辑时会改变。
* `refreshDataSource` 先 `containsKey(dsDesc)`，命中后才替换并关闭旧池
  （`AbstractDBConnectPools.java:93-100`）；`delDataSource` 也按对象相等性 remove
  （`AbstractDBConnectPools.java:102-107`）。

与 `report2.md` 中老版本 `ISourceInfo` 的结论相比，新版本的 `DataService` 没有把
`extProps` 纳入 equals/hashCode；这只会改变“哪些修改导致键不相等”，并没有消除
“可变配置对象作为键”的根因。

复现：先访问资源 A 创建池，再修改 URL、用户名或密码并提交更新。新实体与旧 Map
键不相等，刷新直接返回；下一次访问新实体又创建第二个池。旧 Hikari 池仍被静态
Map 强引用，RedisClient 也同样累积。即使配置只改变 `extProps`，`DataService.equals`
不变而连接实际语义可能已变，现有池又不会被刷新。

如果缓存中的同一个 `DataService` 实例被原地修改，`ConcurrentHashMap` 的键哈希值
还会在插入后发生变化；此时即使传回同一对象，`get/remove` 也可能落不到原来的桶，
属于更隐蔽的永久遗留路径。

整改：所有池统一使用稳定不可变的 `serviceId`（若跨租户不唯一则使用稳定复合主键）
作键；配置单独生成不可变 `ResourceConfig`/指纹。刷新按 key 原子替换后关闭旧资源，
删除按 key 操作。不能把完整 JPA 实体或可变 `JSONObject` 放入缓存键。

### N-02（P0）：释放依赖外层约定，独立调用会泄露

`fetchConnect/fetchRedisConnect/fetchHttpContext/fetchESClient` 都把资源放入
ThreadLocal wrapper（`AbstractSourceConnectThreadHolder.java:21-47`），获取方法本身
不返回 scope，也不保证 finally 释放。释放仅由 DDE `run`（102-112）或 JDBC 注解
切面触发。`MetaObjectServiceImpl`、`SqlDictionaryMapSupplier`、后台任务或其他模块
直接调用这些方法时，若未显式调用 `commitAndRelease/rollbackAndRelease`，连接、HTTP
客户端和 ES 客户端会一直挂在线程上；在线程池中线程会被复用，未提交事务和旧资源
还会污染后续请求。

整改：把事务 scope 下沉到可复用的 Service/执行器层，提供明确的
`try (ResourceScope scope = resourceManager.openScope())` API；DDE 和 Controller
只负责声明策略，不再要求每个调用者记忆静态 release 方法。对只读短查询提供直接
`DataSource.getConnection()` 的 try-with-resources API；禁止把 scope 连接交给独立代码
自行关闭。

### N-03（P0）：切面对 checked exception/Error 不回滚，提交失败却返回成功

`MetadataJdbcTransactionAspect.doAfterThrowing` 仅在 `RuntimeException` 时回滚
（`MetadataJdbcTransactionAspect.java:37-45`）。受检异常、`Error`、反射包装异常会
跳过释放。`doAfterReturning` 捕获提交 `SQLException` 后只记录日志
（`MetadataJdbcTransactionAspect.java:55-61`），调用方仍可能收到成功响应，数据库
提交状态却未知。

整改：改成单一 `@Around` advice：

```text
try      { result = proceed(); commit(); return result; }
catch(Throwable t) { rollback(); throw t; }
finally { releaseAll(); ThreadLocal.remove(); }
```

提交失败必须向上传播；回滚/释放异常作为 suppressed exception 附加到原异常，不能
覆盖业务异常。AOP 仅作为兼容入口，核心 Service 和 DDE scope 使用同一事务模板。

### N-04（P0）：Redis 连接的所有权冲突导致同一 API 多节点复用已关闭连接

`SourceConnectThreadWrapper.fetchRedisClient` 只判断 Map 中是否有值，不检查连接是否
仍开放（`SourceConnectThreadWrapper.java:40-49`）。DDE 的 `RedisReadOperation` 和
`RedisWriteOperation` 却对返回值使用 try-with-resources（例如
`RedisReadOperation.java:58`）。第一个 Redis 节点结束时连接被关闭，但仍留在
ThreadLocal Map；第二个节点取到同一对象并执行命令，可能出现 closed connection。
这不是单纯泄露，而是确定性的资源所有权/功能错误。

整改二选一但必须全局统一：

1. scope 持有的 Redis 连接只由 scope 的 finally 关闭，业务节点不得 close；或
2. Redis 每次操作独立获取并在节点内部 try-with-resources，不再放入 ThreadLocal。

推荐第 2 种：Redis 命令通常是短操作，底层 `RedisClient` 按稳定 serviceId 长期复用，
每次 `StatefulRedisConnection` 独立关闭；配置刷新/删除时关闭并移除对应 RedisClient。

### N-05（P1）：没有应用级 closeAll，静态池和游离客户端跨 Context 存活

当前源码没有 `@PreDestroy`、`DisposableBean` 或 `ContextClosedEvent` 监听。Hikari
Map（DB）、RedisClient Map（Redis）都是 static；HTTP/ES 虽非全局池，但只要线程未
进入 release 同样存活。进程退出时操作系统最终回收不能覆盖 Spring 热重载、测试
Context 重建或共享 JVM 场景。

整改：新增 Spring 管理的 `ResourcePoolManager`，实现 `@PreDestroy`/`ContextClosedEvent`
回调，按 serviceId 原子摘除并逐一关闭 DB、RedisClient、HTTP/ES 资源；单个 close 失败
记录并继续，最后清空 Map。关闭状态应可通过指标或管理端点观察。

### N-06（P1）：创建和借用的异常路径未统一回收

`AbstractDBConnectPools.getDbcpConnect` 先 `getConnection` 再
`setAutoCommit(false)`（`AbstractDBConnectPools.java:109-124`）。第二步失败时 catch
只记录池状态并抛出，已借出的连接没有 close。Redis `getRedisConnect` 在创建
`RedisClient` 后 `connect()` 失败时也会把不可用 client 留在静态 Map
（`AbstractRedisConnectPools.java:35-41`）。HTTP `createHttpConnect` 在客户端已创建
后 login 失败没有关闭 client（`AbstractHttpContextCreator.java:32-46`）。ES 工厂
创建失败/部分成功也没有统一 close 契约。

整改：

* 在 Hikari 配置阶段设置默认事务属性；若必须借出后设置，catch 中关闭局部连接。
* Redis/HTTP/ES 创建采用 `success` 标志和 finally；初始化失败立即关闭已创建对象，
  只有完整成功后才放入缓存。
* 为所有工厂定义 `create`/`closeQuietly` 对偶接口，并让 `ResourceScope` 以注册表
  方式保存清理动作，保证释放过程不会被某个异常中断。

### N-07（P1）：ThreadLocal 键和值设计会造成错配及线程污染

`SourceConnectThreadWrapper` 使用 `Map<DataService,Object>`（第 18、24-75 行）。
配置实体字段变化后，原键不可再查找，原连接仍留在 Map；`serviceType` 不参与
`equals`，资源类型改变时可能把旧类型对象按新类型强制转换。`releaseAllConnect` 按
Map 键当前的 `serviceType` 决定释放分支（第 109-123 行），键被修改后甚至可能
走错释放器。ThreadLocal 的 `remove()` 虽实现回滚和释放（`SourceConnectThreadLocal.java:13-25`），
但正常 holder 调用 `superRemove()`（`AbstractSourceConnectThreadHolder.java:50-57`），
不会执行该兜底逻辑。

整改：ThreadLocal scope 改为 `Map<ResourceKey, ResourceHandle>`，`ResourceKey` 只含
稳定 serviceId 和资源类型；Handle 自带固定的 close 函数，不依赖可变配置对象判断
类型。每个入口在 finally 调用真正的 `remove()`；增加线程复用检测，发现上一个 scope
未关闭时先回滚并告警。

### N-08（P2）：DDE 事务语义过宽，读写和手工 commit 边界不明确

数据库连接统一 `setAutoCommit(false)`（`AbstractDBConnectPools.java:115-117`），
即使 `QuerySqlOperation` 等只读节点也持有事务，最终由 `BizOptFlow.run` 提交。长循环、
HTTP/ES/Redis 混合流程会让数据库事务持续整个 API 生命周期；手工
`CommitTransactionOperation` 调用 `commitAll/rollbackAll`（该类第 40-65 行）后，
外层仍会再次提交/释放，缺少嵌套 scope、传播和“提交后失败如何补偿”的明确定义。

整改：定义 `TransactionScope` 和传播规则（REQUIRED、REQUIRES_NEW 或禁止嵌套）；
DDE 外层 API 默认一个 scope，子模块加入现有 scope。只读 API 使用 read-only/自动
提交连接并在查询完成后立即归还。保留显式 commit 节点时，应记录 savepoint/状态，
明确后续失败不能回滚已提交操作，并在文档和 DSL 校验中限制混用。

### N-09（P2）：锁粒度、参数和监控不足会放大资源问题

`getDbcpConnect` 仍声明为 `synchronized`（`AbstractDBConnectPools.java:109`），注释
声称已移除全局锁与实际不符；不同数据源之间会被串行化，池耗尽时可能形成级联阻塞。
Redis 获取和 HTTP 创建也为全局 synchronized（`AbstractRedisConnectPools.java:35`、
`AbstractHttpContextCreator.java:32`）。Hikari 已设置超时上限（`AbstractDBConnectPools.java:24-27,81-90`）
是积极改进，但 `minIdle/maxActive/idleTimeout/maxLifetime` 未做关系校验，池名、泄露
检测阈值和指标没有统一配置。

整改：使用 `ConcurrentHashMap.computeIfAbsent` 和按 serviceId 的锁；创建池不持有全局
锁，刷新采用原子替换。校验并记录池参数，设置可定位的 `poolName`、可选
`leakDetectionThreshold`，接入 Hikari/Redis/HTTP/ES 的 active、idle、total、等待数、
创建/关闭计数和 scope 未清理计数。

## 4. 当前版本已具备的正确点

以下实现应保留并纳入回归：

* 数据库连接超时有 60 秒上限并记录数据源和池状态；
* `testConnect` 对临时 HikariDataSource 和 Connection 使用 try-with-resources
  （`AbstractDBConnectPools.java:163-166`）；
* DDE `exitWhenError` 不在节点内提前 rollback，而是抛出异常交给 `run` 统一处理
  （`BizOptFlowImpl.java:207-216`）；
* 子模块使用 `runInner`，不会在模块边界提前提交，能够维持外层 DDE 原子性；
* Hikari 连接池使用 `computeIfAbsent` 的意图是避免重复创建（完成键和锁整改后继续采用）。

这些优点不能抵消可变键、切面异常覆盖和 Redis try-with-resources 的问题。

## 5. 推荐目标架构

### 5.1 稳定键和资源句柄

```java
record ResourceKey(String serviceId, String serviceType) {}

final class ResourceHandle implements AutoCloseable {
    private final Object value;
    private final Runnable closeAction;
    // closeAction 幂等；句柄记录创建时间、借出栈和配置版本
}
```

全局注册表按 `serviceId` 保存可复用的 DB `HikariDataSource`、RedisClient；HTTP/ES
按配置决定是全局复用还是 scope 独享，但都必须注册 closeAction。配置更新流程为：

```text
validate(newConfig)
newResource = create(newConfig)       // 失败不改变旧资源
old = registry.replace(serviceId, newResource)
closeQuietly(old)                     // 原子摘除后关闭
```

删除和 Context 关闭复用同一 `removeAndClose(serviceId)`/`closeAll()` 实现。

### 5.2 统一事务模板

建议提供 `ResourceTransactionExecutor.execute(scope -> ...)`，所有 DDE、Controller、
Service 和任务入口使用同一模板：

```text
open/reuse scope
try       proceed
          commit（仅外层 owner）
catch(Throwable t)
          rollback（仅外层 owner）
          rethrow t
finally   close scope resources
          clear ThreadLocal
```

嵌套调用只增加引用计数/加入现有 scope，不能由子调用提交或释放父 scope。若需要
独立事务，显式使用 `REQUIRES_NEW`（挂起父 scope，并在 finally 恢复）。

### 5.3 资源所有权规则

| 资源 | 推荐归属 | 业务代码是否 close |
| --- | --- | --- |
| HikariDataSource | 全局 registry | 否，仅 Context/配置替换关闭 |
| JDBC Connection | 当前 transaction scope | 否，由 scope finally 关闭 |
| RedisClient | 全局 registry | 否，仅配置替换/Context 关闭 |
| StatefulRedisConnection | 单次命令或明确 scope | 只能由所属 scope 关闭，禁止重复 close |
| HTTP Context/Client | 单次调用或 scope（二选一） | 按句柄协议关闭，不得混用 |
| ElasticsearchClient | 全局或 scope（二选一） | 由句柄关闭，不允许无主创建 |

短查询若不需要事务，直接使用独立的 try-with-resources API；不要先放入
ThreadLocal 再由业务代码关闭。

## 6. 分阶段实施方案

### P0（立即整改）

1. 将 DB/Redis Map 和 ThreadLocal Map 的键改为稳定 `serviceId + serviceType`；修复
   refresh、delete，并为旧版本遗留键增加一次启动清理/迁移。
2. 用 `@Around` 替换 JDBC 两个 advice；捕获 `Throwable`，提交失败传播，finally
   无条件释放并清除 ThreadLocal。
3. 将 DDE `run` 改为事务模板；捕获 `Throwable`，回滚异常以 suppressed 方式附加，
   保留原始异常。子模块继续复用父 scope。
4. 统一 Redis 所有权：移除 DDE Redis 节点的 try-with-resources，或改为每次操作
   直连；推荐后者，并补充 `RedisClient` 的 refresh/delete/closeAll。

### P1（短期）

1. 增加 `ResourcePoolManager` 的 `@PreDestroy`/`ContextClosedEvent`，关闭所有全局
   资源；创建失败、`setAutoCommit` 失败和登录失败均执行局部清理。
2. 删除全局 `synchronized`，改用 computeIfAbsent 和按 key 锁；刷新时处理“旧池仍有
   活跃连接”的优雅排空策略（新请求使用新池，旧 scope 完成后再最终 close）。
3. 让 Handle 保存资源类型和 closeAction，避免按可变 `DataService.serviceType` 分支
   强转；入口 finally 必须调用真正的 ThreadLocal `remove()`。

### P2（中期）

1. 增加只读连接模式、事务传播和手工 commit 节点的 DSL 约束；缩短长流程持有 JDBC
   事务的时间。
2. 校验池参数（`minIdle <= maxPoolSize`、Hikari 最小超时等），统一 poolName、
   leak detection 和 Micrometer/JMX 指标。
3. 将资源工厂、scope、关闭策略抽成可单测组件，逐步减少静态工具类和隐式 ThreadLocal。

## 7. 回归与验收清单

每个用例都应在结束后读取 Hikari MXBean、Redis 客户端状态及 scope 计数，确认
`active=0`、ThreadLocal 已清除、资源实例数符合预期。

| 编号 | 场景 | 验收标准 |
| --- | --- | --- |
| T-01 | DB URL/用户名/密码/extProps 修改后刷新 | serviceId 只有一个池；旧池 `isClosed=true` |
| T-02 | DB/Redis 配置连续修改 20 次 | 池/RedisClient 实例不累积，旧实例全部关闭 |
| T-03 | 删除已修改过配置的资源 | DB 池、RedisClient 均按 serviceId 关闭 |
| T-04 | DDE 成功、业务异常、`exitWhenError` | 分别 commit/rollback，Connection/HTTP/ES/Redis scope 全释放 |
| T-05 | checked exception、RuntimeException、Error | 均 rollback + release，原异常继续传播 |
| T-06 | commit 失败、rollback 失败 | 调用方收到失败；清理异常作为 suppressed，不吞异常 |
| T-07 | `setAutoCommit(false)`、HTTP login、Redis connect 故障 | 已创建/借出的资源立即关闭，无 active 遗留 |
| T-08 | 一个 DDE 流程连续两个 Redis 节点 | 两节点均成功；无复用 closed connection |
| T-09 | 独立 Service/定时任务/线程池调用 | 调用结束 ThreadLocal 为空，连接数归零 |
| T-10 | 子模块和显式 commit/rollback 节点 | 按传播规则工作，无提前释放或重复提交 |
| T-11 | Spring Context 关闭、热重载 | 所有全局池和客户端关闭，housekeeper/HTTP/ES 线程退出 |
| T-12 | 并发获取、刷新、删除 | 无关闭池复用、无死锁、无永久等待；旧 scope 可优雅排空 |

## 8. 最终判断

新版本的数据库常规成功路径比老版本更容易观察到“正常释放”，但整体设计仍是
“资源获取在底层、所有权在外层约定、关闭在静态工具类”的隐式模型。N-01、N-03、
N-04 是无需特殊部署条件即可由代码推导出的确定性问题；N-02、N-05、N-06、N-07
会在独立调用、异常、配置变更和热部署时演变为泄露。整改应以稳定键、统一 scope、
全局 closeAll 和明确资源所有权为主线，再用故障注入和池指标验证，而不是只观察
Controller 的单次成功请求。

## 附录：关键证据索引

| 文件 | 行号 | 证据 |
| --- | --- | --- |
| `dde/engine/impl/BizOptFlowImpl.java` | 102-112 | DDE 成功提交/异常回滚边界；仅捕获 Exception |
| `dde/engine/impl/BizOptFlowImpl.java` | 583-636 | 子模块调用 `runInner`，共享外层 scope |
| `resource/transaction/AbstractDBConnectPools.java` | 28-30, 93-124 | 可变键、刷新删除、同步获取、autoCommit 异常路径 |
| `resource/transaction/AbstractRedisConnectPools.java` | 20-47 | RedisClient 静态 Map、无关闭/刷新、同步获取 |
| `resource/transaction/AbstractHttpContextCreator.java` | 32-57 | HTTP 创建同步、login 失败清理缺口、关闭实现 |
| `resource/transaction/SourceConnectThreadWrapper.java` | 18-126 | ThreadLocal 混合资源、Redis closed 连接复用、按可变类型释放 |
| `resource/transaction/SourceConnectThreadLocal.java` | 13-30 | remove 兜底与 `superRemove` 绕过关系 |
| `resource/transaction/MetadataJdbcTransactionAspect.java` | 26-61 | 仅 RuntimeException 回滚、提交异常吞掉 |
| `resource/po/DataService.java` | 68-94 | equals/hashCode 使用可变连接配置 |
| `resource/controller/DataServiceController.java` | 136-149, 167-170 | 更新仅按 DB URL/账号密码测试，刷新/删除按实体传递 |
| `dde/engine/bizopt/data/RedisReadOperation.java` | 58 | ThreadLocal Redis 连接被 try-with-resources 关闭 |
| `dde/engine/bizopt/data/RedisWriteOperation.java` | 58 | 同上，写操作也存在所有权冲突 |
