# 新会话执行提示词：动态关系数据库连接整改

将以下内容复制到新的 Codex/chat 会话中：

```text
你正在继续整改 /Users/codefan/projects/centit/locode 项目中的动态关系数据库连接管理。

事实边界（必须遵守）：
1. 项目生产运行入口只有两个：
   - locode-background-apis 的 net.locode.platform.config.IdePlatformApplication；
   - locode-timed-task-agent 的 net.locode.platform.agent.AgentApplication。
2. 两个入口都是 Spring Boot，都会扫描 net.locode.platform，并注册
   ResourcePoolLifecycle。生产中没有 core/DDE 被嵌入非 Spring 进程、独立生产测试容器或手工创建生产
   对象的事实；测试源码中的 DdeMysqlIntegrationTestBase 是非 Spring 测试 fixture，不得当作生产入口，
   也不要为非 Spring 生产场景另建生命周期架构。
3. 实际任务入口是 HTTP Controller、background-apis 的 @Scheduled、timed-task-agent 的 Quartz
   RunTaskJob；DDE 通过 RunOptApi -> BizOptFlowImpl.run() 执行。
4. API 应用的真实动态数据库 Controller 入口包括 MetaObjectController 和
   DataSchemaController.generateSqlColumn()；后者调用带 @MetadataJdbcTransaction 的
   DataSchemaServiceImpl.generateSqlFields()。timed-task-agent 排除 Controller，当前未发现它直接调用
   DataSchemaService。
5. 动态数据库连接不是 Spring 默认事务管理器管理，而是由
   resource/transaction 下的 AbstractDBConnectPools、SourceConnectThreadWrapper 和
   TransactionScope 管理。
6. MySQL 测试库是专用 test 库，无有价值数据，可以创建/删除测试表；测试表统一使用 dde_fix_ 前缀。
   URL：jdbc:mysql://192.168.137.63:30308/test?characterEncoding=UTF-8&useSSL=false&useUnicode=true&serverTimezone=UTC
   用户名：root
   密码：iIl1o0O
   不要把凭据写入新的生产配置、日志或提交。

先阅读：
- AGENTS.md
- document/dde/transaction/report5-rdbms-connection-pool-review.md
- document/dde/transaction/remediation-plan-rdbms-connection-pool.md
- document/dde/transaction/design-plan.md
- document/dde/transaction/report4.md
- locode-platform-core/src/main/java/net/locode/platform/resource/transaction/
- locode-platform-core/src/main/java/net/locode/platform/dde/engine/
- locode-platform-core/src/main/java/net/locode/platform/resource/service/impl/MetaObjectServiceImpl.java

当前整改目标：按 remediation-plan-rdbms-connection-pool.md 分阶段执行，不要一次性猜测性重构。

执行顺序：
阶段 0：
- 检查 git status，保护用户已有修改；
- 运行现有核心测试：mvn -o -f locode-platform-core/pom.xml test；
- 核对两个 Spring Boot Context 的 ResourcePoolLifecycle、MetadataJdbcTransactionAspect、DDE Bean；
- 建立 MySQL dde_fix_ 测试表和 active/idle/total/awaiting/scope 基线。

阶段 1：
- 补 IdePlatformApplication 的 MetaObjectController、DataSchemaController 成功/异常 scope 测试；
- 对 DataSchemaServiceImpl.generateSqlFields() 的 SQLException fallback 同时验证结果可解释且连接已释放；
- 补 background-apis FlowTimedTaskScheduler -> RunOptApi -> BizOptFlow.run 测试；
- 补 AgentApplication RunTaskJob -> RunOptApi -> BizOptFlow.run 测试；
- 补 SQL 字典 Supplier 首次加载和 TTL 重载测试；
- 每个用例结束确认 active=0、PoolEntry.references=0、scope 回到基线。

阶段 2（P0，优先实现）：
- 修复 WriteSqlOperation.executeOneByOne：写失败先 rollback；rollback 失败停止；commit 异常标记
  in-doubt、停止复用 connection，不得继续下一行；
- 明确 saveAsWhole=false、transactionMode=batch、errorPolicy=continue 与外层错误策略的部分提交语义；
- 用 MySQL 验证重复键、行失败、批次失败和 commit 故障注入。

阶段 3（P1）：
- 修复 SourceConnectThreadWrapper.commitAllWork/rollbackAllWork：closed connection 不能只放
  failedResources 后正常返回；必须产生失败/in-doubt outcome；
- 验证 draining timeout force close 后 scope commit 不会被记为成功。

阶段 4（P1）：
- 统一 CommitTransactionOperation、WriteSqlOperation 和 outer scope 的事务 segment outcome；
- list commit 失败必须记录 in-doubt；没有活动连接不能计为成功；记录 committed segments。

阶段 5（P1）：
- 将 DataService 配置刷新/删除/类型切换集中到资源服务；不要只根据新 serviceType 调一个静态 refresh；
- 覆盖 D->R/H/E、R->D、URL/凭据/extProps 更新和绕过 Controller 的服务更新；
- 保证旧 DB 池 draining/关闭，新 scope 使用新配置。

阶段 6（P1/P2）：
- 在 AbstractSourceConnectThreadHolder.fetchConnect 等低层入口增加活动 scope 断言，
  但不要破坏现有测试基类直接使用 AbstractDBConnectPools.getDbcpConnect + try-with-resources 的 fixture；
- 给 MetaObjectServiceImpl、DataSchemaServiceImpl 和 SqlDictionaryMapSupplier 增加 scope 契约测试；
- 明确 SqlDictionaryMapSupplier 不直接关闭 fetchConnect() 返回的共享 connection，验证由外层 scope
  统一释放，避免以修复名义破坏同一事务内的连接复用；
- 不新增非 Spring runtime owner。

阶段 7/8：
- 评估只读短事务模式；
- 完善池参数校验、scope 年龄、pool version、draining、forced-close、in-doubt 指标；
- 分别验证两个 ApplicationContext close 后 current/draining pool 全部关闭。

工作规则：
- 先给出本阶段的简短计划和风险，再编辑文件；
- 使用 apply_patch 编辑，不覆盖用户已有修改；
- 每个阶段单独测试、git diff --check，并报告具体命令和结果；
- 不在没有源码/测试证据时扩展到假想运行模式；
- 保持 Java/Markdown 风格与 AGENTS.md 一致；
- 只有用户明确要求时才提交 git，提交时只包含本任务文件。

开始时先输出：当前 git status、阶段 0 可执行步骤、预计涉及文件，然后执行阶段 0。
```
