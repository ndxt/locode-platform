# 运行监控、日志与故障定位

更新2026-10-20。业务日志与已有统计是当前能力，Prometheus/Grafana/OpenTelemetry等仍是条件建设方案，未由旧设计稿证明已部署。

## 当前日志与统计

先核对主 API 和独立定时任务服务各自加载的 `framework.elastic-search.enabled`。为 `true` 或缺省时，操作日志和 DDE 调用日志进入 Elasticsearch。显式为 `false` 时使用平台数据库中的 `f_operation_log`、`f_call_api_log`；操作日志查询及调用详情仍可用，帮助文档的全文检索返回空页。表结构与数据由目标环境管理员核对。[操作日志数据库实现](../../../locode-platform-core/src/main/java/net/locode/platform/foundation/service/impl/DbOptLogManagerImpl.java) · [调用日志数据库实现](../../../locode-platform-core/src/main/java/net/locode/platform/dde/dao/DbCallApiLogDao.java) · [全文检索实现](../../../locode-platform-core/src/main/java/net/locode/platform/pm/service/impl/HelpDocManagerImpl.java) · [日志表脚本](../../../locode-background-apis/deploy/sql/p13_create_log_tables.sql) · [实施与验证记录](../process/db-opt-log.md)

CallApiLog/Detail记录API执行、耗时与节点信息，OperationLog记录关键操作；项目统计按真实applicationId范围查询CallApiLogController app-summary/app/top-active/top-failed。调用次数doc_count与successPieces/errorPieces处理条数不同，不能混算。后台读取失败显示错误/重试，不显示伪造零值。

后台默认使用Boot/Logback；[application.properties](../../../locode-background-apis/src/main/resources/application.properties)的两个标准console/file格式属性复用原生replace，在消息和异常原因链的输出中省略框架`With data:` SQL绑定参数行。保留时间、级别、线程、logger、SQL模板、异常类型及堆栈；不修改异常对象、数据库操作或用户YAML，不引入自定义日志处理器。`SqlParameterLoggingTest`直接读取该配置，用真实框架异常验证大正文、原因链和普通多行日志；只证明日志输出收敛，不代表业务正文被裁剪或数据库故障已解决。

ES映射和客户端版本需一致：当前代码客户端以7.17系列配置为准，历史故障是core 7.17.29与后台Boot BOM 8.18.8选择冲突。requestIp是keyword，不配置ik analyzer；successPieces/errorPieces/apiType为integer，runBegin/End为date epoch_millis。错误动态mapping或创建失败可仅见logger.error，不能据接口空结果判定索引正确。

定位顺序是核服务依赖/登录/代理 → 查业务错误与索引mapping → 查依赖树和实际客户端 → 查索引创建日志和查询范围。历史修复曾删除/重建索引，通用恢复必须先核有效备份、索引映射和数据保留目标，不能复制无备份DELETE步骤。

Redis会话不可用可使所有登录态GET失败；ER Diff只读GET遇429要核RateLimitFilter当前规则与后端原因，不能把刷新失败当发布未执行。资源Diff、事务提交结果与连接池生命周期见 [resource](../../resource/README.md)。

## 可观测性候选方案

M1建议先接Actuator/Micrometer、JVM/HTTP及基础health，Prometheus+Grafana单实例起步；M2接资源事务/连接池/Redis/ES/DDE与任务agent、告警；M3在实际多实例定位诉求后评估OpenTelemetry/Tempo/Jaeger等链路。

复用现有TransactionScopeMetrics、连接池snapshot和CallApiLog统计，不为监控改业务执行语义。指标不得使用topUnit/userCode/optApiId等无限增长标签，选择低基数分桶；management端口/鉴权、告警通道、agent发现地址和容量测试在启动建设前核定。仪表盘/rules等一旦作为运行输入即归部署代码资源，不归document。

SLO/租户归因/链路候选、部署环境和投入条件见 [backlog](../backlog.md)。原设计与任务分解可从Git b9177d40d的platform/process/service-monitoring恢复，旧工期不是新实施承诺。
