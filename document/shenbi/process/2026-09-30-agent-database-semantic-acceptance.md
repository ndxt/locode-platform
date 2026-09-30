# 数据库语义隔离验收

按第10.8节第3项新增隔离H2执行证据，不修改任何原业务表/规则或人工补五域成果。

`JdbcSemanticAcceptanceTest` 3/3通过：CHECK正整数条件、UNIQUE/NOT NULL/长度及插入/更新失败后原行不变；整数列会隐式转换1.5为2，不能凭类型声明证明接口拒绝小数；触发器可改变实际状态，而JDBC结构回读保持相同且仍列为unverified。只读结构与实际行回读分层，不把fixture运行结果填入VERTICAL-001。

MCP databaseComparison 12/12通过，其中新增3项核对整数精度驱动映射未知、缺失长度/scale不推成零、逻辑元数据关系不是实际外键。完整字段/层级分母及completionEvidence:false保留。跨域上游身份和版本变化在本轮恢复组合里已核对局部失效与历史证据留档；业务字段语义和固定成果真实运行仍另验。

命令：JDK17下 `mvn -pl locode-platform-core -Dtest=JdbcSemanticAcceptanceTest -DskipTests=false test -B`；MCP `node --import tsx --test test/databaseComparison.test.ts`。日志为core/target/recovery-db-semantic-0930.log和recovery-db-comparison-0930.log。第一次被本仓库skipTests默认属性跳过，不计测试；显式false运行后3项均无失败/错误/跳过。首次编译因已合并metadata提交依赖的新FieldType方法在本地旧Jar缺失而失败；从现有centit-persistence/centit-database源码安装当前Jar后恢复，未改该仓库源码、不重启服务。

固定五域第25次原历史抽验失败：trace_41d9e59d-689d-4503-8363-bc8c5127d35b，3完成轮input442400/output1997/cache-read649216；失败/摘要等缺失usage不推算。只见2次Skill执行，TodoWrite输入残缺回退、无关analyze_image文本重复；无该图片工具运行时派发证据。21:51:40由本次监控维护点击停止，不是人类用户暂停或确认网络故障。UI的Stopped by user是通用标签，实际发起方在此纠正。原成果不凭此标记成功。

第26次改用无旧历史的新会话，权威原计划/原15目标/R01～R12及所有原ID保持，单批只做创建API发布、首个页面和计划同步；不是同条件成本对照，无法由其与25差异量化收益。原监控testont01-agent继续PAUSED。固定五域、实际页面交互、流程双终态及整体token收益仍待验。
