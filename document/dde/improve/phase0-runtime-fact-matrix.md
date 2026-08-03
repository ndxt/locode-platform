# DDE P0 运行时事实与口径矩阵

本表记录本轮实际代码入口，和 `phase0-closeout-plan.md` 的口径一致。它不引入运行期
descriptor、outcome、checkpoint 或统一 envelope。

## 算子统计/限额

| 节点 | 代码入口 | inputCount | 候选/截断 | algorithmVersion | 发布前行为 |
| --- | --- | --- | --- | --- | --- |
| check | `CheckRuleOperation` | 目标对象/数组实际行数 | 行×规则实际评估调用 `checkCandidateCount`；完整检查为 `false` | `check-rule-v1` | 先全量验证，再构造错误明细；标注模式最后应用；超限不发布 |
| desensitize | `DesensitizeOperation` | 目标对象/数组实际行数 | 不冒充候选；完整处理为 `false` | `desensitize-v1` | 先验证规则/字段和值，再逐行应用；未知规则失败关闭 |
| query | `MetadataQueryOperation` | 源节点为 0 | page totalRows/页大小有证据时设置；否则 unknown | `metadata-query-v1` | page size 与 maxOutputRows 探测上限合并，超限前失败 |
| update | `MetadataUpdateOperation` | `objectToDataList(data)` 的实际行数 | 不截断，失败即 error | `metadata-update-v1` | 输入/数据范围/deadline 预检；数据库完成后一次发布原输入形态 |
| sqlQuery | `QuerySqlOperation` | 源节点为 0 | totalRows 或完整页证据决定，否则 unknown | `sql-query-v1` | JDBC statement timeout；结果在 putDataSet 前检查行/字节 |
| sqlWrite | `WriteSqlOperation` | 写入列表实际行数 | 不截断，失败即 error | `sql-write-v1` | JDBC statement/network timeout；输入和输出行上限先检；原地 maxBytes 无法证明时拒绝 |

硬限额失败统一走既有 `ResponseData.ERROR_PROCESS_FAILED`/配置错误路径，绝不用
`truncated=true` 掩盖失败。`DataOptContext` 只保存当前 attempt 的 primitive 和一次已检查
输出的身份引用/字节结果；节点结束即清理。

## deadline/资源矩阵

| 资源 | 实际传递 | 释放/限制边界 |
| --- | --- | --- |
| HTTP | 节点 timeout、资源 `extProps.timeout` 与 DDE remaining 取最小；有限值传给专用 HttpClient 的 connect/response timeout | 有限 timeout 使用本次请求 client，避免污染共享 context；请求体/响应流 finally 关闭 |
| JDBC 直接 SQL | `PreparedStatement.setQueryTimeout(ceil(remaining/1000))`；连接 network timeout 同时设置并恢复 | statement/resultset try-with-resources；连接池获取本身仍由资源池配置控制 |
| 元数据 query/update | `MetaObjectService` 窄幅 timeout overload 或连接 network timeout scope | scope 只恢复连接属性，不提交/回滚/关闭事务；驱动不支持 network timeout 时保留协作式边界 |
| 本地文件/CSV | `DdeDeadlineInputStream` 在 read/skip 前后调用 `checkExecutionAllowed` | Java 无法强杀已经阻塞的系统 read；文档不宣称强制中断，流 finally 关闭 |
| FTP | connect/default/控制 socket/data timeout 取最小值；上传流另包协作式检查 | 每次节点 finally logout/disconnect；超时由 FTPClient 关闭数据连接 |

未实现 Kafka/RabbitMQ 消费器、可靠流式消费者、checkpoint、重放、背压或死信。高可靠
审计样例见 `phase0-project-audit-contract-example.md`，`CallApiLog` 队列满时丢弃仍是预期诊断语义。

## P0 遗留验证门槛

以下事项尚未由本地门禁闭合：生产流量的单节点 P95、真实慢 HTTP/JDBC/元数据/FTP 资源的
集成超时与回收测试，以及 JFR/分配/RSS 的量化内存报告。当前证据只覆盖合成性能测试、结构性
有界约束、协作式文件 deadline 和本地资源池生命周期测试。后续关闭这些门槛时不得引入 COW、
全量快照、隐藏回滚副本、平台 checkpoint 或高可靠日志队列。
