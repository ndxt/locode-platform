# Gateway、DDE 与作业

开发者在 Gateway 编辑器设计 API 图，后台 DDE 执行图中的节点。开发应用时可先按[接口操作指南](../app-development/gateway.md)完成一次编排和调试。修改平台时从下表选择合同或实现。

| 任务 | 从哪里读 |
| --- | --- |
| 看懂一张 API 图，区分草稿、调试与正式执行 | [执行架构](Description/architecture.md) · [工件合同](Description/contracts.md) · [OptFlow 图与数据模型](Description/optflow-overview.md) |
| 设计接口的输入输出，展示给人或提供给业务助手 | [请求返回元数据](Description/api-metadata.md) · [动态文档与 Postman](Description/api-documentation.md) · [授权工具目录](Description/tool-discovery.md) |
| 配置节点参数与表达式 | [callParams 求值](Description/call-params.md) · [表达式](Description/expressions.md) · [函数](Description/functions.md) · [JSON 模板转换](Description/json-transform.md) |
| 查询数据库或配置数据权限 | [数据节点](Description/data-nodes.md) · [查询参数后缀](Description/query-parameters.md) · [参数驱动 SQL](Description/parameter-driven-sql.md) · [数据范围](Description/data-scope.md) |
| 查其他节点与接入方式 | [控制](Description/control-nodes.md) · [数据处理](Description/transform-nodes.md) · [文件](Description/file-nodes.md) · [系统](Description/system-nodes.md) · [工作流](../workflow/Description/node-reference.md) |
| 编排定时作业、集成和治理任务 | [JobRun](Description/jobs.md) · [已有原语和组合模板的覆盖范围](Description/governance.md) · [阅读示例与可执行夹具](examples/README.md) |
| 扩展平台、安排改进或复验 | [组件开发](Description/development.md) · [验证范围](Description/testing.md) · [待开发、候选与待验收](backlog.md) |

节点字段与端口查 [Gateway 契约](../../locode-www/packages/schema/contracts/gateway/)，执行行为查 [DDE 后端](../../locode-platform-core/src/main/java/net/locode/platform/dde/)。数据库和资源事务归[数据资源](../resource/README.md)，外部开发 Agent 的 stdio 协议归 [MCP](../mcp/README.md)。
