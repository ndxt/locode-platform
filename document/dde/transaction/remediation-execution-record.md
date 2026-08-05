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
