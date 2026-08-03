静态代码审查
HikariDataSource 连接池审查报告
使用合理性、关闭生命周期与连接泄露风险评估
审查对象：database-metadata 5.5 源码包
审查路径：/Users/hfz/Downloads/database-metadata-5.5-20260710.002748-101-sources
审查日期：2026-07-28
审查方式：静态扫描、调用链追踪、同版本依赖字节码核验
报告结论：存在确定性的连接池泄露路径，并存在条件性连接泄露风险
执行摘要
总体结论  当前实现不能判定为连接池生命周期管理正常。普通 MetaObjectController 请求在正常返回和常见运行时异常下通常会释放连接；但数据源连接配置变更会确定性遗留旧 Hikari 池，独立调用部分 Service/Supplier 时也可能长期占用连接。
最高优先级问题是连接池 Map 的键设计。池以整个 ISourceInfo 对象作为键，而同版本 SourceInfo 的 equals/hashCode 包含 databaseUrl、username、password 和 extProps。更新这些字段后，新对象无法命中旧池，refreshDataSource() 不会关闭旧池；后续访问会创建新池，旧池则永久留在静态 Map 中。
编号	等级	问题	判定
R-01	严重	配置更新无法关闭旧连接池	确定性池泄露
R-02	严重	ThreadLocal 连接依赖外层切面释放	独立调用即触发
R-03	高	异常切面只清理 RuntimeException	条件性连接泄露
R-04	高	应用关闭没有统一 closeAll	生命周期不完整
R-05	中	setAutoCommit(false) 失败不关闭连接	异常路径泄露
R-06	中	ThreadLocal 与 try-with-resources 混用	边界不一致
R-07	中	默认参数与泄露监控不足	放大和定位风险

1. 审查范围与方法
   本次扫描覆盖当前目录全部 38 个 Java 文件，重点检查 HikariDataSource 的创建、缓存、刷新、删除和关闭逻辑，并追踪 Connection 从 getConnection()/fetchConnect() 到 commit、rollback、close 的完整路径。
   检查项	结果
   HikariDataSource 创建与配置	集中在 AbstractDBConnectPools.createDataSource()
   连接池缓存	ConcurrentHashMap<ISourceInfo, HikariDataSource>
   连接获取相关命中	30 处 fetchConnect()/直接连接相关调用
   自定义事务注解	14 处 @MetadataJdbcTransaction
   ThreadLocal 连接的 try-with-resources	3 处
   显式 Statement/PreparedStatement/ResultSet	当前源码未发现直接创建
   运行时压力/故障注入测试	未执行；本报告为静态审查结论

1.1 关键调用链
业务入口
-> AbstractSourceConnectThreadHolder.fetchConnect(sourceInfo)
-> SourceConnectThreadWrapper.fetchConnect(sourceInfo)
-> AbstractDBConnectPools.getDbcpConnect(sourceInfo)
-> HikariDataSource.getConnection()
-> Connection 缓存至 ThreadLocal Map
-> @MetadataJdbcTransaction 切面提交/回滚并 close
该设计把连接所有权交给“外层调用边界”，而不是交给获取连接的方法本身。因此任何绕过注解切面的调用，都必须自行保证 commit/rollback/release；当前接口并没有通过类型或 API 强制这一约束。
1.2 证据可信度与限制
当前目录是源码包而非完整构建仓库，SourceInfo 源码不在目录中。为核验连接池 Map 键语义，本次额外检查了本机同版本 centit-metadata-adapter-5.5-SNAPSHOT.jar 字节码。若实际部署使用不同 adapter 版本，应在部署制品上再次确认 SourceInfo.equals/hashCode，但“可变配置对象作为连接池键”本身仍属于高风险设计。
2. 详细风险发现
   R-01  严重风险
   连接配置变更会遗留旧 Hikari 池
   判定  确定性连接池泄露。只要已有池启动后修改 URL、用户名、密码或 extProps，旧池就无法被当前刷新逻辑命中。
   证据位置：AbstractDBConnectPools.java:31-33、94-110；SourceInfoController.java:271-275。
   形成机制：DATABASE_SOURCE_POOLS 使用 ISourceInfo 作为键；refreshDataSource() 先 containsKey(newSourceInfo)。同版本 SourceInfo 的 equals/hashCode 包含连接配置字段，新配置与旧键不相等，于是刷新直接返回。后续请求使用新配置 computeIfAbsent 创建第二个池，旧池及其 SourceInfo 键继续被静态 Map 强引用。
   影响：重复修改数据源可能不断累积池。默认 minimumIdle=5 会放大物理连接数量；删除当前数据源时，也只能删除与最新配置相等的池。
   整改建议：将 Map 键改为稳定、不可变且唯一的 databaseCode（如存在租户重复则使用稳定复合主键）；使用原子 remove/compute 完成替换，再关闭旧池。刷新和删除应按稳定主键操作，而不是按完整配置对象相等性操作。
   ConcurrentHashMap<ISourceInfo, HikariDataSource> DATABASE_SOURCE_POOLS;

if (DATABASE_SOURCE_POOLS.containsKey(dsDesc)) {
HikariDataSource oldDs = DATABASE_SOURCE_POOLS.put(dsDesc, newDs);
oldDs.close();
}
复现路径  先访问数据源 A 使池启动；修改 A 的 databaseUrl/password/extProps；调用更新接口；再次访问 A。预期 Map 只有 1 个池且旧池 isClosed=true，当前实现会保留旧键并创建新池。
R-02  严重风险
ThreadLocal 连接依赖外层切面，独立调用会泄露
判定  条件明确且易触发：相关方法一旦不在 @MetadataJdbcTransaction 代理调用中执行，连接就不会归还池，更新事务也不会提交。
证据位置：SourceConnectThreadWrapper.java:24-30、99-118；DatabaseRunTimeImpl.java:50-68；SqlDictionaryMapSupplier.java:30-49；MetaObjectServiceImpl.java 多处 fetchConnect。
形成机制：fetchConnect() 把连接保存到 ThreadLocal 内的 connectPools。连接只有在 commitAndRelease()/rollbackAndRelease() 调用时才 close。DatabaseRunTime.execute() 和 SqlDictionaryMapSupplier.get() 本身既不 close，也没有自定义事务注解。
影响：在线程池环境中，连接可能长期保持 active；execute() 使用 autoCommit=false，还会留下未提交事务和数据库锁。公开 Service 被其他模块、任务、脚本或监听器直接调用时同样存在风险。
整改建议：把事务边界下沉到可复用服务层，或提供显式 scope API；短查询直接使用 try-with-resources。不应要求调用方靠约定记住 controller 级注解。废弃接口 DatabaseRunTime.execute() 应关闭、提交或彻底移除。
R-03  高风险
异常切面没有对所有 Throwable 清理
判定  checked exception 和 Error 会跳过 rollbackAndRelease()，ThreadLocal 及连接可能残留。
证据位置：MetadataJdbcTransactionAspect.java:37-45。
形成机制：@AfterThrowing advice 虽接收 Throwable，但只有 ex instanceof RuntimeException 时才执行回滚释放。当前常见 SQLException 多被包装为运行时 ObjectException，因此主要 Web 路径通常能清理；但设计对未来 checked exception、反射包装异常和 Error 不安全。
影响：连接泄露、未回滚事务和线程复用后的跨请求污染。另一个事务正确性问题是提交失败仅记录日志，调用方可能仍收到成功响应。
整改建议：改为单一 @Around advice：正常返回时提交；捕获任意 Throwable 时回滚并重新抛出；finally 中无条件释放连接并清除 ThreadLocal。提交失败应向上传播，不应只写日志。
R-04  高风险
应用级连接池没有统一关闭
判定  删除和部分刷新路径会 close，但 Spring Context 关闭时没有遍历并关闭全部静态池。
证据位置：AbstractDBConnectPools.java:31-33、94-110；当前目录未发现 @PreDestroy、DisposableBean 或 ContextClosedEvent。
形成机制：连接池存储在静态 Map 中，AbstractDBConnectPools 也不是 Spring 生命周期 Bean。完整 JVM 退出时操作系统会回收套接字，但热部署、应用上下文重启或共享 JVM 中的模块重载不能依赖进程退出。
影响：可能遗留 Hikari housekeeper 线程、连接、驱动资源和类加载器引用，产生重部署告警或持续占用数据库会话。
整改建议：新增 closeAllDataSources()，逐一 remove 并 close，最后 clear；由 Spring 管理组件在 @PreDestroy 中调用。关闭过程应逐池捕获异常，保证一个池失败不会阻止其他池关闭。
R-05  中风险
setAutoCommit(false) 失败时连接未关闭
判定  低频但真实的异常路径泄露。
证据位置：AbstractDBConnectPools.java:113-128。
形成机制：代码先执行 ds.getConnection()，再执行 conn.setAutoCommit(false)。二者共用一个 catch；如果第二步抛 SQLException，catch 只记录池状态并重新抛出，没有 close 已借出的连接。
影响：Hikari 仍可能将代理连接计为 active，直到其他外部机制回收；池较小时会造成获取超时。
整改建议：优先在 HikariDataSource 配置阶段调用 setAutoCommit(false)。若仍需借出后设置，则使用局部变量并在 catch/finally 关闭尚未返回给调用方的连接。
R-06  中风险
ThreadLocal 事务连接与 try-with-resources 混用
判定  相关路径通常会归还物理连接，但 ThreadLocal 继续保存已关闭代理，资源所有权和事务语义不一致。
证据位置：DatabaseRunTimeImpl.java:25-46；MetadataQueryController.java:164-169；SourceConnectThreadWrapper.java:24-30。
形成机制：连接先由 ThreadLocal Wrapper 缓存，随后调用方通过 try-with-resources 直接 close。Wrapper 仍保留该代理；下次 fetchConnect() 发现 isClosed 后再覆盖。若线程不再进入自定义事务切面，ThreadLocal 对象不会主动 remove。
影响：可能积累 SourceInfo 和关闭连接代理引用；在同一自定义事务中提前 close 还会破坏连接复用与原子性。
整改建议：二选一：非事务短查询直接从 AbstractDBConnectPools 获取并 try-with-resources；自定义事务内则只由事务 scope 统一释放，调用方不得直接 close。
R-07  中风险
连接池默认参数和泄露监控不足
判定  配置不会直接制造泄露，但会放大资源占用、连接抖动，并降低定位效率。
证据位置：AbstractDBConnectPools.java:50-75、134-154。
形成机制：默认 idleTimeout=6000ms 低于 Hikari 常见的 10 秒下限，可能被重置为默认值；maxLifetime=180000ms 仅 3 分钟，可能导致频繁重建；minimumIdle=5 会使每个池维持多条空闲连接。当前没有配置 poolName、leakDetectionThreshold 或 MBean。
影响：多数据源和旧池遗留场景下，数据库会话数快速上升；发生泄露时只能等获取连接失败后查看池状态，无法获得借出调用栈。
整改建议：根据数据库/代理超时确定 maxLifetime；设置有效的 idleTimeout；按数据源规模评估 minimumIdle；支持通过 extProps 配置 poolName、leakDetectionThreshold，并接入 Hikari 指标或 JMX。
3. 已确认合理的实现
   审查同时确认了若干正确做法：getDbcpConnect() 使用 computeIfAbsent 避免全局 synchronized 借连接；connectionTimeout 有 60 秒保护上限；获取失败会记录 active、idle、等待线程和总连接数；testConnect() 的临时 HikariDataSource 与 Connection 均使用 try-with-resources；MetaDataServiceImpl.getJdbcMetadata() 直接获取的连接也能够自动关闭。
   此外，AbstractSourceConnectThreadHolder 的 commitAndRelease()/rollbackAndRelease() 使用 finally 调用 releaseAllConnect()，因此在其确实被调用的情况下，即使 commit/rollback 抛 SQLException，数据库连接通常仍会进入 close 流程。
   边界判断  这些正确实现降低了常规请求泄露概率，但不能抵消 R-01 的旧池遗留，也不能覆盖未进入事务切面的调用路径。
4. 整改优先级与实施建议
   优先级	整改项	建议实现	完成标准
   P0	稳定池键并修复刷新/删除	Map 改用 databaseCode；原子替换后 close 旧池	配置更新后池数量不增长
   P0	统一事务 scope	@Around + finally；Service 不依赖 Controller 约定	所有出口 activeConnections 回到 0
   P1	应用关闭 closeAll	@PreDestroy 遍历关闭静态池	Context 关闭后所有池 isClosed
   P1	修复借连接异常路径	配置 autoCommit=false 或 catch 中 close	故障注入后无 active 遗留
   P2	统一短查询所有权	非事务查询直连并 try-with-resources	ThreadLocal 不保留关闭代理
   P2	参数校验与监控	校验上下限；poolName、leakDetection、指标	可按 databaseCode 定位借出栈

4.1 推荐结构
Map<String, HikariDataSource> pools;  // key = stable databaseCode

refresh(databaseCode, newConfig):
newPool = create(newConfig)
oldPool = pools.put(databaseCode, newPool)
closeQuietly(oldPool)

transactionScope():
try       -> proceed + commit
catch     -> rollback + rethrow
finally   -> close all connections + ThreadLocal.remove()

@PreDestroy:
remove and close every pool
5. 验证与回归清单
   以下测试应在整改后作为自动化回归或集成验收执行。测试需要读取 HikariPoolMXBean 或测试专用池状态接口，并在每个场景结束后检查 active、idle、total 与池实例数量。
   编号	场景	操作	验收结果
   T-01	配置刷新	启动旧池后修改 URL/密码/extProps 并刷新	Map 仍为 1 个池，旧池已关闭
   T-02	重复刷新	连续修改配置 20 次	池实例和数据库会话不累计
   T-03	数据源删除	删除曾多次修改的数据源	该 databaseCode 对应池全部关闭
   T-04	独立 Service 调用	在线程池中调用 execute/query	请求结束 activeConnections=0
   T-05	运行时异常	事务方法中抛 RuntimeException	回滚、关闭、ThreadLocal 清除
   T-06	受检异常/Error	事务方法中抛 checked exception/Error	仍执行释放且异常继续传播
   T-07	提交失败	故障注入使 commit 抛异常	连接关闭，调用方收到失败
   T-08	autoCommit 失败	代理 Connection 使 setAutoCommit 抛异常	借出连接立即归还
   T-09	Context 关闭	关闭 Spring ApplicationContext	全部 HikariDataSource isClosed=true
   T-10	并发刷新与借用	刷新同时并发获取/归还连接	无关闭池复用、无永久等待

6. 最终结论
   结论  当前实现存在确定性的连接池泄露路径，不能认定连接池能够在所有生命周期中正常关闭。R-01 和 R-02 应作为 P0 整改；完成后再通过故障注入和 HikariPoolMXBean 指标验证 active/idle/total 是否恢复。
   若只观察 MetaObjectController 的常规成功请求，连接大多能够通过切面提交并归还，因此问题可能在低频配置变更、后台缓存刷新、脚本接口、定时任务或热部署后才集中暴露。数据库连接数随配置变更增长、Hikari active 长期不降、线程池线程持有未提交事务，都是建议重点排查的运行时信号。
   附录 A：主要证据索引
   文件	行号	用途
   transaction/AbstractDBConnectPools.java	31-33	连接池静态 Map 及键类型
   transaction/AbstractDBConnectPools.java	39-76	Hikari 配置默认值
   transaction/AbstractDBConnectPools.java	94-110	刷新与删除关闭逻辑
   transaction/AbstractDBConnectPools.java	113-128	借连接与 autoCommit 异常路径
   transaction/AbstractSourceConnectThreadHolder.java	50-89	提交/回滚与释放
   transaction/SourceConnectThreadWrapper.java	24-30	ThreadLocal 连接缓存
   transaction/SourceConnectThreadWrapper.java	99-118	统一释放实现
   transaction/MetadataJdbcTransactionAspect.java	37-61	异常/正常切面
   service/impl/DatabaseRunTimeImpl.java	25-68	query 与 execute 所有权差异
   service/impl/SqlDictionaryMapSupplier.java	30-49	缓存 Supplier 获取连接
   controller/SourceInfoController.java	271-275	更新后的刷新调用
   controller/MetadataQueryController.java	164-169	ThreadLocal 与 try-with 混用

