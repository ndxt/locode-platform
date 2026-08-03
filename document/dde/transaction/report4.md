# DDE 非 Spring 代理事务管理专项审查

审查对象：`net.locode.platform.dde.engine.impl.BizOptFlowImpl` 的非 Spring 代理执行路径
关联实现：`AbstractSourceConnectThreadHolder`、`SourceConnectThreadWrapper`、
`CommitTransactionOperation` 以及 DDE 资源操作节点
审查日期：2026-07-29
审查方式：源码静态审查、异常路径和嵌套调用链分析

## 1. 审查结论

当前 `BizOptFlowImpl.run` 的手工事务管理已经补上了 `Error` 清理，并且不会让回滚
异常覆盖原始异常。这是必要修复，但仍不足以形成完整的非 Spring 事务边界。

当前实现只有在以下前提同时成立时才相对安全：

1. `run()` 是当前线程最外层的 DDE 执行入口；
2. 进入 `run()` 前 ThreadLocal 中没有遗留资源；
3. 多数据库提交失败时，调用方能够识别并处理部分提交/in-doubt 状态；
4. 流程中不使用异步线程访问资源；
5. 不使用会提前提交的手工 commit 节点；
6. 节点重试不会重复产生不可逆副作用。

这些条件没有被代码强制约束，因此非 Spring 直接调用仍存在事务越界、部分提交、
资源跨线程和外部副作用无法回滚等风险。

## 2. 当前非 Spring 调用链

```text
非 Spring 调用方 / RunOptApiImpl / DebugSessionManager
                │
                ▼
BizOptFlowImpl.run()
  ├─ runInner()
  │   └─ runModule() / runStep() / BizOperation
  ├─ 成功：commitAndRelease()
  └─ Exception 或 Error：rollbackAndRelease()
```

模块节点没有再次调用公共 `run()`，而是使用 `runInner()`（`BizOptFlowImpl.java:588-641`）。
这避免了普通模块嵌套时提前提交，是当前实现中正确的设计。

但事务资源实际存放在静态 holder 的 ThreadLocal 中：

```text
ThreadLocal<SourceConnectThreadWrapper>
        └─ Map<String, Object> connectPools
             ├─ JDBC Connection
             ├─ Redis connection
             ├─ HTTP context
             └─ Elasticsearch client
```

`run()` 没有 begin、owner、depth 或 rollback-only 状态，因而无法区分“本次 run 创建的
资源”和“调用方已经存在的资源”。

## 3. 问题清单

### NSPR-01（P0）：`run()` 无事务所有权，可能提交外部事务

证据：`BizOptFlowImpl.java:103-116` 无条件调用
`commitAndRelease()`/`rollbackAndRelease()`；holder 的 `getConnectThreadWrapper()`
会直接取得当前线程已有 wrapper（`AbstractSourceConnectThreadHolder.java:21-27`）。

如果非 Spring 调用方已经获取了连接，随后调用 `bizOptFlow.run()`，`run()` 会把外部
连接一起提交和释放。反过来，嵌套调用公共 `run()` 时，内层也会提交外层资源。

整改：引入事务 scope 和 owner 标记。只有最外层 owner 才能 commit、rollback 和
close；嵌套调用只加入现有 scope。进入新的顶层 `run()` 前若检测到遗留 scope，建议
先告警并回滚清理，或直接拒绝执行，不能静默提交。

### NSPR-02（P0）：多数据库提交失败后只能产生部分提交

`commitAndRelease()` 先调用 `commitAllWork()`，再在 finally 中释放并清除 ThreadLocal
（`AbstractSourceConnectThreadHolder.java:50-57`）。`commitAllWork()` 按连接集合逐个
提交（`SourceConnectThreadWrapper.java:98-108`）。

数据库 A 提交成功、数据库 B 提交失败时，随后 `run()` 调用 rollback 已经无法找回
数据库 A 的连接，实际效果是“部分提交 + API 返回异常”。JDBC rollback 不能撤销已经
完成的 commit，也不能解决提交结果未知的网络故障。

由于多数据库资源是 DDE 的核心能力，不能通过限制资源数量规避问题。整改方向应为：

* 引入事务协调器，至少统一管理每个数据源的 prepare/commit 结果；或
* 使用 XA/JTA/两阶段提交；或
* 明确采用 Saga/补偿模型，并持久化每个数据源的提交结果和 in-doubt 状态。

不能仅通过再次调用 `rollbackAndRelease()` 解决该问题。

### NSPR-03（P1）：回滚失败会中断其他连接的回滚

`rollbackAllWork()` 发现第一个 JDBC 回滚异常后会退出循环
（`SourceConnectThreadWrapper.java:110-120`），其余连接不会再调用 rollback。
后续虽然会 close，但不能把 close 当作应用层明确的 rollback 保证。

整改：逐连接捕获异常，继续回滚其他连接，最后聚合异常并作为 suppressed exception
附加到业务异常，同时记录数据源代码。

### NSPR-04（P1）：`exitWhenError=false` 可能提交部分失败结果

节点异常可以在 `runOneStepOpt()` 中转换为 `ResponseData` 而不是抛出异常
（`BizOptFlowImpl.java:467-500`）。如果流程继续执行，`run()` 看到的是正常返回，最终
仍然 commit。

这可能是“允许部分成功”的产品设计，也可能是意外提交。必须明确：

* `DataOptResult.hasErrors()` 是否自动触发 rollback；
* 是否允许已成功写入的节点提交；
* 是否增加显式的 `commitOnPartialError` 配置。

不能让异常转换行为隐式决定事务结果。

### NSPR-05（P1）：手工 commit/rollback 节点绕过外层事务状态

`CommitTransactionOperation` 直接调用 holder 的 `commitAll()`、`rollbackAll()` 或指定
数据源 commit/rollback（`CommitTransactionOperation.java:40-66`）。这些操作不会更新
外层 scope 的状态。

典型风险：

```text
节点 A 写入
节点 B commit
节点 C 失败
run() rollback
```

节点 A 已经无法回滚，但流程仍可能以“整体回滚”的语义返回。

整改：

* 最简单方案：DDE 禁止手工 commit/rollback 节点；
* 或将其改为显式事务分段，并记录“已提交段不可回滚”；
* scope 增加 `committedSegments` 和 `rollbackOnly` 状态；
* 外层失败时返回部分提交告警，而不是普通 rollback 结果。

### NSPR-06（P1）：节点重试可能重复写入或重复产生外部副作用

`runOptWithRetry()` 在同一个 DDE 执行和同一个 ThreadLocal 资源 scope 中重试节点
（`BizOptFlowImpl.java:541-561`）。当前只根据 IOException 判断是否可重试。

风险包括：

* JDBC 批量写入部分成功后再次执行；
* Redis/ES/FTP 已完成写入后重复写入；
* HTTP 请求已到达远端但本地收到超时，再次提交请求；
* 重试等待期间继续持有数据库锁。

整改：

* 默认只重试明确幂等的读操作；
* JDBC 写操作使用 savepoint，失败时先回滚到 savepoint；
* HTTP/Redis/ES/FTP 操作使用幂等键或业务去重；
* 节点声明幂等性，不能仅凭异常类型决定重试。

### NSPR-07（P1）：异步线程不会继承当前事务，且无法由 owner 统一释放

事务资源绑定当前线程的 ThreadLocal。DDE 自定义节点如果启动
`CompletableFuture`、线程池、`parallelStream` 或新线程，子线程不会获得当前 scope。

结果可能是：

* 子线程创建独立 JDBC 事务；
* 主线程先 commit/release，子线程仍在执行；
* 子线程资源没有任何释放边界；
* 主线程返回时无法保证所有子操作已经完成。

整改：

* 禁止事务 scope 内启动异步资源操作；或
* 显式传递 scope，并要求 owner 等待所有子任务完成；
* 不建议用 `InheritableThreadLocal` 传播 JDBC Connection，连接仍不应跨线程共享。

### NSPR-08（P1）：资源刷新可能关闭当前执行正在使用的资源

数据源刷新会替换并关闭旧池，Redis 刷新会关闭旧 RedisClient。如果 DDE scope 仍在
使用旧连接，后续节点可能收到 closed connection，提交/回滚也可能失败。

整改：资源增加版本和 draining 状态：新 scope 使用新版本，旧 scope 完成后再关闭旧
资源。不能在管理接口中直接关闭仍有活跃事务的池。

### NSPR-09（P2）：DDE 的“事务”不覆盖非数据库副作用

`commitAllWork()` 实际只提交 JDBC。Redis、HTTP、ES、FTP 操作在执行时已经产生外部
副作用，`rollbackAndRelease()` 只能关闭资源，不能撤销远端行为。

因此当前实现更准确的定义是：

```text
JDBC transaction + multi-resource lifetime scope
```

## 5. P1 实施状态（2026-07-29）

本阶段已落地以下保护措施：

* `transactionErrorPolicy` 明确 `commitPartial`（默认）与 `rollbackOnError`，未知值记录告警并回退默认行为；
* 节点重试增加 `retrySafe=true` 幂等声明门槛，未声明的节点即使配置 `retryCount` 也只执行一次；
* `TransactionScope` 只能由创建线程完成，避免异步线程误提交或释放主线程资源；
* 提供 `TransactionScope.registerAsyncTask(CompletionStage)`，owner 提交前等待显式注册的任务；
  异步任务不会自动继承 ThreadLocal 资源，需自行建立 scope。

JDBC savepoint、未注册异步任务的运行时探测，以及跨资源幂等键仍属于后续专项工作，
不能据此宣称已经实现跨资源原子性。

跨资源流程应使用幂等、Outbox、Saga 或补偿操作，不能假定所有资源支持统一 rollback。

## 3. P2 实施状态（2026-07-29）

P2 已完成以下整改：

* 增加 `ResourceScope` 与 `JdbcTransaction` 两个独立 API，`TransactionScope` 组合二者；
  因此资源 scope 的关闭不再暗示 Redis、HTTP、ES、FTP 的远端副作用可被 JDBC rollback 撤销；
* Hikari 和 Redis 全局资源池改为 `PoolEntry` 版本条目。刷新将旧版本标记为 draining，
  新 scope/新借用使用新版本；旧版本等待全部连接归还后关闭；
* `drainTimeout` 默认 60000ms。超过该期限会告警；`forceCloseOnDrainTimeout` 默认 `true`，
  用于防止泄露 scope 永久占用旧池；
* 资源池状态快照可按 serviceId 查看 Hikari active/idle/total/等待线程/引用数和版本状态；
  scope 快照记录创建线程、开始时间和已借用 serviceId；部分提交及 in-doubt 资源计数已暴露；
* H2 集成测试已覆盖刷新中的连接持续使用、超时强制关闭、池耗尽和 Spring Context 关闭后的池清理。

仍不承诺 XA/JTA 原子提交，也不对 Redis/HTTP/ES/FTP 的副作用提供自动补偿。

## 4. 建议的目标结构

建议将公共 `run()` 改为显式 scope owner 模型：

```java
TransactionScope scope = transactionManager.enter();
boolean owner = scope.isOwner();
try {
    DataOptResult result = runInner(api, context);
    if (owner) {
        scope.commit();
    }
    return result;
} catch (Throwable error) {
    if (owner) {
        scope.rollback(error);
    }
    throw error;
} finally {
    if (owner) {
        scope.close();
    } else {
        scope.exitNested();
    }
}
```

scope 至少应维护：

* `owner`：是否由当前调用创建；
* `depth`：嵌套深度；
* `rollbackOnly`：是否已被节点错误标记；
* `committedSegments`：是否发生过显式提交；
* `resources`：当前 scope 的资源；
* `resourceVersions`：资源池版本；
* `childTasks`：必须等待的异步任务集合。

## 5. 实施优先级

| 优先级 | 工作项 | 验收标准 |
| --- | --- | --- |
| P0 | 引入 owner/depth scope，禁止嵌套 run 提前提交 | 内层 run 不提交、不释放外层资源 |
| P0 | 处理多数据库提交结果 | 支持多数据库事务，并明确部分提交/in-doubt 状态 |
| P1 | rollback 逐连接执行并聚合异常 | 一个连接失败不影响其他连接回滚 |
| P1 | 明确 `exitWhenError=false` 提交策略 | 错误结果的事务行为可配置、可测试 |
| P1 | 禁止或显式管理异步节点 | run 返回前所有资源操作已完成 |
| P1 | 重试加入幂等/savepoint 约束 | 写操作不会无条件重复执行 |
| P2 | 区分 JDBC transaction 和 ResourceScope | 文档与 API 不再暗示跨资源统一回滚 |
| P2 | 增加 scope、部分提交、资源版本监控 | 能定位泄露和 in-doubt 事务 |

## 6. `ResourcePoolLifecycle` 的生效方式

`ResourcePoolLifecycle` 使用 `@Component`，因为应用启动类扫描了
`net.locode.platform`，所以它会被 Spring 注册为 Bean。Spring 销毁
`ApplicationContext` 时调用其 `@PreDestroy` 方法，进而关闭数据库池和 RedisClient。

它只负责全局池的应用生命周期，不负责当前线程的事务连接，也不会自动清理其他线程
中遗留的 ThreadLocal。ThreadLocal 资源仍必须由 DDE scope、事务切面或显式 finally
释放。
