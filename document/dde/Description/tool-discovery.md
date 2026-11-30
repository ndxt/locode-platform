# DDE 授权工具发现

应用内业务助手通过 HTTP 读取当前用户可以调用的已发布业务 API，先检索摘要，选中后再读取输入和响应约定。执行使用当前用户凭据调用普通 `/dde/run/{optApiId}`。外部开发 Agent 使用的 stdio 连接与工件工具见 [MCP](../../mcp/README.md)。

## 现有端点

| GET 路径 | 输入与用途 |
| --- | --- |
| `/dde/meta/mcp-tools` | 必传 `topUnit`，可按 applicationId、moduleId、apiTag、taskType、keyword 筛选。默认返回 summary；支持 `full`、`input-only`、`output-only`。 |
| `/dde/meta/mcp-tools/{optApiId}` | 按原生接口 ID 返回单项详情，默认 full。应用调用传入所属租户和应用；浏览器会话可提供缺省租户。不可见或未授权的接口按不可用处理。 |
| `/dde/meta/mcp-tools/applications` | 输入 `topUnit`，返回当前用户有可见接口的应用与数量，供过滤目录。 |

用户由服务端会话确认。列表和详情均检查租户成员关系、角色对 API 的 A 类权限，以及接口的发布、启用和删除状态。列表默认 limit 为 50，范围 1 至 200。按返回的 `nextCursor` 继续相同筛选；`totalCount` 是该筛选的总数，`returnedCount` 是本页数量。读取失败、无权限和没有匹配是不同结果。列表与详情返回 `Cache-Control: private, no-store`。[控制器](../../../locode-platform-core/src/main/java/net/locode/platform/dde/controller/ApiMetaController.java) · [查询、过滤和分页](../../../locode-platform-core/src/main/java/net/locode/platform/dde/service/impl/ApiMetaDataServiceImpl.java)

## 工具名称、参数和结果

- **名称和身份。** 读取已有 `extProps.mcpToolName`。缺省时从应用、模块、任务类型和路径或名称中的 ASCII 信息派生 slug，并附上 optApiId 前 12 位。读取目录不会把派生名称回写数据库，名称或路由变更可能改变未显式保存的名称。调用按原生 optApiId 定位。[ToolNameResolver](../../../locode-platform-core/src/main/java/net/locode/platform/dde/utils/ToolNameResolver.java)
- **摘要。** 返回 name、可用的 title、description、行为提示和轻量 `_meta`。摘要元数据包含租户、应用、模块、接口 ID、definitionDigest、asyncRun 和 execution.effect，供目录检索与调用前重验。
- **输入。** 以 extProps.params 描述参数，服务端排除 header，并把声明了对象 schema 的 requestBody 放到独立的 `body` 参数。path 参数必填；普通参数的 required 与正文是否必填分别处理。正文与同名业务参数冲突时报告契约错误。full 的 `_meta.inputBindings` 给出参数位置。
- **返回。** full 或 output-only 从首个 2xx 响应读取已声明的对象 schema。没有可用的结构时省略 outputSchema，full 的 contractWarnings 可以提示 `MISSING_OUTPUT_SCHEMA`。实际接口响应以已发布 API 为准。
- **执行提示。** 显式 `x-agent.execution.effect` 的 read/write 决定元数据中的执行类型；缺失或未知时 summary 报 unknown。annotations 可以根据 HTTP 操作给出显示提示，也可以从显式执行契约取得幂等与开放网络提示。实际授权由业务接口执行。详细输出见 [McpToolBuilder](../../../locode-platform-core/src/main/java/net/locode/platform/dde/utils/McpToolBuilder.java)与[请求返回元数据](api-metadata.md)。

## 目录刷新与执行边界

浏览器目录缓存是按用户、租户、应用及登录状态隔离的授权视图。身份、权限或发布变化后重新读取；Node 在需要时复核定义，Java 在执行时检查实际权限。目录的 `definitionDigest` 覆盖正式接口描述和可执行图，保留显式 null。业务助手执行页面声明的查询时携带 `X-Locode-Expected-Api-Digest`。DDE 在此次实际执行使用的定义上验证摘要、同步 GET 和只读声明，期间发生重新发布会使旧提议失效。其他调用仍按正式定义及当前权限执行。异步接口受理与业务完成需要分别核对。[业务助手](../../business-assistant/README.md) · [工件合同](contracts.md)

授权目录的增量 diff 端点尚未实现。要支持增量同步，须能发现授权增加与撤回、资源停用与删除，并在版本不连续时恢复正确全量结果。该方向按实际目录同步需求决定是否立项。[DDE-09](../backlog.md#dde-09--授权工具目录的增量同步)
