# 动态资源事务与连接池

所属领域：resource。状态：当前实现与契约。更新日期：2026-10-14。
代码核验：2026-10-14；文档清理基线 `b9177d40d`。

代码真源：[transaction包](../../../locode-platform-core/src/main/java/net/locode/platform/resource/transaction/)、[BizOptFlowImpl](../../../locode-platform-core/src/main/java/net/locode/platform/dde/engine/impl/BizOptFlowImpl.java)。

## Scope归属

顶层run建立TransactionScope owner，嵌套run/@MetadataJdbcTransaction加入已有scope增加depth，只有owner最终commit/rollback/release。嵌套失败设置rollbackOnly；入口发现旧未登记资源、动态调用无scope时拒绝，线程复用rollback+release兜底。节点仅关Statement/ResultSet，不关闭共享lease；异常/Error/创建/提交/回滚失败都有清理。

多库逐连接本地commit/rollback，是best-effort；TransactionOutcome记录committedResources/failedResources/rolledBackResources/inDoubtResources，部分提交不能伪装整体回滚。Redis/HTTP/ES/FTP副作用不会随JDBC回滚，无XA/JTA。commit/rollback算子划事务段，不释放scope，后续可继续用连接。提交结果未知及networkTimeout恢复失败markInDoubt、淘汰且rollbackOnly，同scope不再fetch复用。

## 池版本与关闭

DataService刷新删除转换DB/Redis池版本，旧ACTIVE→DRAINING，lease归还至引用零关闭，新请求取新池；超时forced close有指标与影响记录。PoolEntry关闭动作仅一次，失败CLOSE_FAILED终态、closeFailures递增，finally回调清注册；重复close不重做。ResourcePoolLifecycle接入两个Spring入口。

HTTP/ES按scope隔离，不采用全局池化（评估不采纳）；ES支持host:port与scheme://host:port，缺省端口配置或9200。生产对象由Spring装配，手工创建只属测试。业务共享连接契约写入MetaObjectServiceImpl javadoc。

## 观测与验收

活跃scope/lease/draining/forcedCloses/closeFailures/in-doubt/提交结果可观察，日志不含密码/token。ActiveScopeContractTest/TransactionOutcomeTest/ResourcePoolLifecycleTest/PoolCloseFailureTest/RdbmsConnectionPoolRepeatTest覆盖归属、部分提交、刷新关闭与20次不积累；后台与agent入口有DynamicJdbcScope/Context测试。2026-08已闭合RDB01-06、A01-13，直连只读commit、ES地址及恢复淘汰也已修，旧计时型/数据状态基线不作为新的事务正确性缺口。

## 条件候选

RDB07只读短事务持有时间须真实长流程/容量压力触发后量连接占用和P95，不提前关闭共享连接。RDB08多库best-effort是当前明确边界，需要强原子性再评XA/Saga，不当当前BUG。RDB09新增异步资源节点前建子线程独立scope、禁传JDBC Connection、补executor归属测试；当前无生产异步节点，不预建框架。
