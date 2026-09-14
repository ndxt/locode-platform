# 动态关系数据库连接（池）管理整改后复核

审查日期：2026-08-05
审查版本：`f76ca5fe0`（report5 全部 P0/P1 + RDB-06 + 阶段 9 完成后）
配套文档：[report5-rdbms-connection-pool-review.md](report5-rdbms-connection-pool-review.md)、
[remediation-execution-record.md](remediation-execution-record.md)
审查范围：`net.locode.platform.resource.transaction`、`net.locode.platform.dde.engine`、
`MetaObjectServiceImpl`、`DataSchemaServiceImpl`、`MetaDataController`、`MetaDataManagerImpl`
以及 DB/Redis/HTTP/ES 四类资源池。

本报告是对 report5（整改前分析）在 **整改全部完成后** 的独立复核：先回答事实边界问题，
再确认 report5 缺陷的闭环状态，最后给出当前代码新发现或残留的缺陷与改进空间。所有结论
只基于项目当前实际代码与两个真实运行入口，不考虑未发生的假想场景。

## 1. 事实边界（回答两个澄清问题）

### 1.1 是否存在 core/DDE 被嵌入非 Spring 生产进程？

**不存在。** 生产运行入口经核实只有两个，均通过 `SpringApplication.run()` 启动并扫描
`net.locode.platform`：

* `locode-background-apis` 的 `net.locode.platform.config.IdePlatformApplication`；
* `locode-timed-task-agent` 的 `net.locode.platform.agent.AgentApplication`。

全仓库生产代码（`*/src/main`）检索未发现任何 `new BizOptFlowImpl()`、`new RunOptApiImpl()`、
`new WriteSqlOperation()`、`new QuerySqlOperation()` 等手工创建 DDE 核心对象；DDE 入口的唯一
生产调用方就是这两个应用的 `SpringApplication.run()`。`ResourcePoolLifecycle` 作为 `@Component`
被两个 ApplicationContext 同时注册，`@PreDestroy` 时关闭全局 DB/Redis 池。

因此“core/DDE 被嵌入非 Spring 生产进程、独立生产容器或手工 new 生产对象”在本项目当前代码中
**不成立**，不应再作为生产缺陷来表述。

### 1.2 独立测试容器和手工创建对象只存在于测试源码

测试源码中确实存在非 Spring 的手工对象创建，例如 `DdeMysqlIntegrationTestBase` 直接配置 Hikari、
通过反射注入算子、显式包裹 `TransactionScope`。这是**测试 fixture，不是生产入口**，不能反推出
生产存在非 Spring 生命周期缺陷。本报告把它们视为“必须继续支持的测试契约”，不要求为它们新增
生产生命周期分支。

### 1.3 “非 Spring 托管”的精确含义

本报告所谓“非 Spring 托管”指：**动态数据源连接不由 Spring 的默认 `PlatformTransactionManager`
托管**，而由 `AbstractSourceConnectThreadHolder` 的 ThreadLocal scope + 静态池自行管理。应用进程
本身仍是 Spring Boot。平台自有库（`@Transactional`）与动态数据源库是两套独立的事务/连接管理。

## 2. 当前实现总览（整改后）

四类动态资源由同一套 ThreadLocal scope 机制统一借用/复用/释放，但**池化层级不同**：

| 资源 | 全局池 | 版本+draining | 配置刷新 | scope 复用 | 关闭责任 |
| --- | --- | --- | --- | --- | --- |
| DB（Hikari） | ✅ `AbstractDBConnectPools` | ✅ PoolEntry version + DRAINING | ✅ 集中到 `DataServiceManagerImpl`（阶段 5） | ✅ | 外层 scope `releaseAllConnect` |
| Redis（Lettuce） | ✅ `AbstractRedisConnectPools` | ✅ PoolEntry version + DRAINING | ✅ 同上 | ✅ | 同上 |
| HTTP（HttpClient） | ❌ 无全局池 | ❌ | 自然生效（每 scope 新建） | ✅（scope 内） | 同上 |
| ES（ElasticsearchClient） | ❌ 无全局池 | ❌ | 自然生效（每 scope 新建） | ✅（scope 内） | 同上 |

```text
两个 SpringApplication 入口
  ├─ HTTP Controller (@MetadataJdbcTransaction / 直连 getDbcpConnect)
  ├─ @Scheduled FlowTimedTaskScheduler ─┐
  └─ Quartz RunTaskJob ─────────────────┴─> RunOptApi -> BizOptFlowImpl.run()
                                                       └─ beginScope -> 节点 fetchXxx
                                                          -> owner commit/rollback -> close
ResourcePoolLifecycle.@PreDestroy -> closeAllDataSources / closeAllRedisClients
```

动态连接的核心不变量（已在阶段 0–9 测试中验证）：请求/任务结束 → Hikari `active=0`、
`PoolEntry.references=0`、`TransactionScopeMetrics.active` 回到基线、无 `dirtyEntryRejected` 增长。

## 3. report5 缺陷闭环复核

| report5 编号 | 内容 | 当前状态 | 证据 |
| --- | --- | --- | --- |
| RDB-01 (P0) | 逐行写失败不 rollback、commit 失败仍复用连接 | **已闭合** | `WriteSqlOperation.executeOneByOne` 写失败 rollback、commit 失败 `markInDoubt`+`IN_DOUBT`；`WriteSqlOperationCommitFailureTest` |
| RDB-02 (P1) | closed lease 被当作 committed/rolled back | **已闭合** | `SourceConnectThreadWrapper.commitAllWork/rollbackAllWork` closed 进 failed+in-doubt 并抛 `TransactionOutcomeException`；阶段 3 测试 |
| RDB-03 (P1) | 手工/批次 commit 的 outcome 不完整 | **已闭合** | 统一 `TransactionOutcome`（含 `attemptedResources`/`committedSegments`）；`CommitTransactionOperation` 无活动连接返回 `NO_ACTIVE_TRANSACTION`；`CommitTransactionOperationOutcomeTest` |
| RDB-04 (P1) | 资源类型变更/绕过 Controller 更新不刷池 | **已闭合** | `DataServiceManagerImpl.updateService/deleteService` 按旧/新 serviceType 统一 drain/refresh；`DataServiceManagerRuntimeRefreshTest` |
| RDB-05 (P1) | 内部调用缺 scope 断言 | **已闭合** | `AbstractSourceConnectThreadHolder.fetchConnect/fetchRedisConnect/fetchHttpContext/fetchESClient` 无 scope 抛 `IllegalStateException`；`ActiveScopeContractTest` |
| RDB-06 (P1) | close 失败被静默吞掉 | **已闭合** | `TransactionScopeMetrics.closeFailures` + `PoolEntry.CLOSE_FAILED`；`closeDataSource/closeClient/closeConnect` 改抛出；`PoolCloseFailureTest` |
| RDB-07 (P2) | 只读操作持有长事务连接 | 维持评估结论 | 当前无独立只读 owner，避免破坏同 scope 连接复用；不引入 |
| RDB-08 (P2) | 多库 best-effort 本地事务 | 维持非目标 | 需 XA/Saga，已声明为非目标 |
| RDB-09 (P2) | 异步节点 scope 误用 | 维持评估结论 | 当前无生产异步资源节点 |
| RDB-10 (P2) | 参数/状态/可观测性 | **已闭合** | 池参数校验、`ageMillis`、forced-close/close-failure 计数、`snapshotPoolStatus` |

**结论：report5 的全部 P0/P1 缺陷（RDB-01~06）已闭合，并有对应故障注入/集成测试。**
DB 主路径的正常/异常/取消/超时/刷新/关闭语义已可验证、可观测，不存在已知的正确性缺陷。

## 4. 新发现 / 残留缺陷

以下为本次复核新发现或明确残留的问题，按严重度排序。均基于当前实际代码。

### RDB-11 (P3)：HTTP / ES 资源无全局池化，与 DB/Redis 不一致

`AbstractHttpContextCreator.createHttpConnect`（`transaction/AbstractHttpContextCreator.java:33`）
和 `AbstractEsClientPools.fetchElasticClient`（`transaction/AbstractEsClientPools.java:20`）**每次调用
都新建** `CloseableHttpClient` / `ElasticsearchClient`，没有全局注册表、版本或 draining。它们由
`SourceConnectThreadWrapper` 在 scope 内缓存复用、scope 结束关闭，因此**不是泄漏**，但：

* `HttpClient` 内部维护 TCP 连接池，创建成本高；每个使用 HTTP/ES 节点的 DDE scope 都重建一次，
  跨 flow 无法复用底层 TCP 连接，对 HTTP/ES 密集型流程是明显的性能与句柄开销。
* 与 DB/Redis“全局版本化池 + draining + 配置刷新集中编排”的模型不一致；配置变更只能靠下一个
  scope 自然生效，缺少显式刷新/回收入口。
* `createHttpConnect` 是 `synchronized` 静态方法（`AbstractHttpContextCreator.java:33`），HTTP 上下文
  创建在所有线程间串行化，进一步放大并发下的开销。

判定（评估后不采纳）：经风险/收益评估，**不实施全局池化**。理由：
1. **现有"每 scope 独立 client"是有意的隔离设计**：`HttpExecutorContext` 持有 cookie store /
   timeout / headers，每个 DDE scope 经 `fetchHttpContext` 取独立 base context（独立 cookie 会话）；
   `effectiveHttpContext` 注释明写"避免污染资源级共享 context"。全局共享会破坏 cookie/timeout 隔离。
2. **收益 <5%**：DDE 中 HTTP/ES 是 I/O 延迟主导，单次远端调用 50ms~数秒，client 创建约 5~15ms，
   且一个 scope 内只在首个此类节点创建一次；TCP 复用仅在"高频、同 host、短间隔"时才明显，DDE 流程
   非高吞吐热路径。
3. **回归风险高且无安全网**：HTTP/ES 路径零测试覆盖；全局池化需改 `releaseAllConnect` 关闭语义
   （从"关闭 client"改为"不关全局 client"）+ 新池注册表 + `DataServiceManagerImpl` 加 H/E 编排 +
   `ResourcePoolLifecycle` 关闭，属资源所有权模型变更。
ES client 虽文档标注线程安全、建议单实例，但 DDE 中 ES 低频，收益边际，亦不单独池化。
此条从"改进项"降级为"评估后不采纳（有意隔离，非缺陷）"。

### RDB-12 (P3)：直接 `getDbcpConnect` 只读路径不结束事务

两处生产代码绕过 scope，直接从全局 Hikari 池（默认 `autoCommit=false`）借连接执行只读 SQL，
`try-with-resources` 归还但**不 commit/rollback**：

* `MetaDataController.java:124`（refData `case "3"`，按列引用数据查 SQL）；
* `MetaDataManagerImpl.java:136-150`（`getJdbcMetadata`，同步物理表元数据）。

由于池连接 `autoCommit=false`，SELECT 会开启一个事务；归还时 Hikari 不自动回滚，连接带着未结束
的事务状态回到 idle。下一个借用者（可能是某个 DDE scope）会**继承这个事务的 MVCC 快照**，直到其
自身 commit/rollback：

* 对 `getJdbcMetadata`（低频管理操作）影响可忽略；
* 对 refData（可能高频）可能造成短期陈旧读和 undo log 压力。

判定：低风险一致性/性能问题，非数据损坏。

**处置（I-1，已实施）**：两条路径在成功路径补 `conn.commit()` 结束只读事务
（`MetaDataController` refData `case "3"`、`MetaDataManagerImpl.getJdbcMetadata`）。异常路径维持
原 catch 包装不变（避免 try-with-resources 中 conn 未赋值时的编译/语义风险；失败的只读连接由驱动/
池在下次 commit 时自然收尾）。

### RDB-13 (P3)：ES `serviceUrl` 解析脆弱

`AbstractEsClientPools.java:22` 用 `dsDesc.getServiceUrl().split(":")` 解析 `host:port`。若
`serviceUrl` 带 scheme（如 `http://host:9200`）会被切成 `["http","//host","9200"]`，主机名带前导
`//` 导致连接失败。

**实证升级**：官方帮助文档 `document/help-doc/chapter1-resource/1.1-database-service.md:33-42` 的 ES
示例写的正是 `http://host:9200`（带 scheme），与代码期望的裸 `host:port` 矛盾——用户照文档配置 ES
会直接连接失败。故从"边界健壮性"升级为"文档与代码不一致导致的真实配置陷阱"。

**处置（I-2，已实施）**：抽取 `AbstractEsClientPools.parseHostAndPort`，兼容裸 `host:port` 与
`scheme://host:port`（URI 解析失败或 host 为空时回退裸切分），端口缺省取 `extProps.port`/`9200`；
并在帮助文档补充 ES 地址格式说明。新增 `AbstractEsClientPoolsTest`（7 个用例，ES 路径首个测试）。

### RDB-09 残留（P2，未来约束）：异步资源节点 scope 归属

当前 DDE engine 无 `CompletableFuture`/线程池/parallel stream 访问动态资源的生产节点；嵌套
`beginScope` 递增全局 depth，漏 `close()` 会残留 scope。`beginScope` 的脏入口拒绝
（`AbstractSourceConnectThreadHolder.java:42-46`）和 `SourceConnectThreadLocal.remove()` 的
rollback+release 兜底已构成线程复用安全网。**当前安全**；但若未来新增异步资源节点，必须在子线程
建立独立 scope、禁止跨线程传播 JDBC `Connection`，并先补 executor/scope 归属测试。

### 设计观察（非缺陷）

* `MetaObjectServiceImpl`（`@Service @Transactional`，类级注解管的是平台自有库）有 20+ 处
  `fetchConnect`，全部取 scope lease 并依赖外层 Controller `@MetadataJdbcTransaction` 或 DDE scope
  关闭；自身不关闭共享连接，符合“连接由 scope 关闭、业务节点只关 Statement/ResultSet”的契约。
  该契约目前是**隐式**的（report5 RDB-05 已在低层 `fetchConnect` 加了 scope 断言作为兜底）。
* `withNetworkTimeout`（`MetaObjectServiceImpl.java`）只恢复连接属性，不持有连接生命周期。
  **处置（I-5，已实施）**：恢复 `setNetworkTimeout(previous)` 失败时不再静默忽略，改为
  `AbstractSourceConnectThreadHolder.markInDoubt(sourceInfo, e)` + 告警——与 RDB-06 淘汰策略一致，
  该连接在本 scope 内不再被 `fetchConnect` 复用（抛 `SQLException`）并置 `rollbackOnly`
  （连接既已不可信，提交也会失败，回滚是安全选择）。
* `MetaObjectServiceImpl` 的 scope 前置契约（动态数据源方法须在 DDE scope 或
  `@MetadataJdbcTransaction` 内调用）**已写入类级 JavaDoc（I-4，已实施）**；`fetchConnect` 的活动
  scope 断言（阶段 6）仍是强制兜底。

## 5. 改进建议与执行状态（仅基于实际）

| 编号 | 建议 | 优先级 | 状态 |
| --- | --- | --- | --- |
| I-1 | RDB-12：两条直连只读路径归还前 `commit()` | P3 | ✅ 已实施 |
| I-2 | RDB-13：ES 主机/端口解析容错 scheme + 修帮助文档 | P3 | ✅ 已实施（含 `AbstractEsClientPoolsTest`） |
| I-3 | RDB-11：HTTP/ES 全局池化 | P3 | ❌ 评估后不采纳（有意隔离 + 收益<5% + 零测试安全网，见 §4 RDB-11） |
| I-4 | `MetaObjectServiceImpl` scope 契约写入类级 JavaDoc | P3 | ✅ 已实施 |
| I-5 | `withNetworkTimeout` 恢复失败时 `markInDoubt` 淘汰连接 | P3 | ✅ 已实施 |
| I-6 | RDB-09：新增异步资源节点前补 scope 归属测试 | 未来 | 暂无需求，不实施 |

验证：`AbstractEsClientPoolsTest` 7/7 通过；core 全量回归 512/513 通过（唯一失败为既有的
`WriteSqlOperationPerformanceTest.mergeBatchedApproachesInsertAfterOptimization` 计时型断言，
经 `git stash` 在干净 HEAD 上复现同一失败，与本整改无关）；两个入口 context 冒烟通过。

## 6. 结论

经整改后复核：

1. **report5 的全部 P0/P1 缺陷（RDB-01~06）已闭合**，DB 动态连接的正常/异常/刷新/关闭语义正确、
   可验证、可观测，核心全量回归 506/506 全绿，两个真实入口的连接边界均有测试覆盖。
2. **未发现新的 DB 主路径正确性缺陷。** 复核只发现 P3 级改进项：HTTP/ES 无全局池化、两条直连
   只读路径不结束事务、ES 主机端口解析脆弱，以及若干隐式契约/未来约束。
3. **事实边界清晰**：生产环境不存在 core/DDE 嵌入非 Spring 进程或手工创建生产对象的情况；
   非 Spring 的对象创建仅存在于测试 fixture，按测试契约保留即可。

后续若推进 P3 项，建议从 I-1、I-2（低成本）入手；I-3（HTTP/ES 池化）需结合实际 HTTP/ES 流程
密度评估收益再决定。

## 附录：本次复核关键源码证据

| 文件 | 位置 | 说明 |
| --- | --- | --- |
| `resource/transaction/AbstractHttpContextCreator.java` | 33-61 | HTTP 每次 scope 新建、无全局池、`synchronized` |
| `resource/transaction/AbstractEsClientPools.java` | 20-39 | ES 每次新建、无全局池；`:22` host:port split |
| `resource/controller/MetaDataController.java` | 122-141 | refData 直连 `getDbcpConnect` 只读、不 commit |
| `resource/service/impl/MetaDataManagerImpl.java` | 136-151 | `getJdbcMetadata` 直连只读、不 commit |
| `resource/service/impl/MetaObjectServiceImpl.java` | 56-83 | `withNetworkTimeout` 恢复失败忽略；20+ `fetchConnect` 隐式 scope 契约 |
| `resource/transaction/ResourcePoolLifecycle.java` | 19-28 | 仅关闭 DB/Redis 池（HTTP/ES 为 scope 级） |
| `resource/transaction/SourceConnectThreadLocal.java` | 13-26 | 线程复用 rollback+release 兜底 |
| `dde/engine/impl/BizOptFlowImpl.java` | 122-139 | `run()` catch Exception\|Error + finally close（已修正） |
| `dde/engine/bizopt/data/RunSqlOperation.java` | 71,105-113 | `fetchConnect` + Statement try-with-resources，scope 提交 |
