# MCP 传输与工具架构

所属领域：mcp。状态：当前实现。更新：2026-11-05。真源：[server](../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/server.ts)、[tools](../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/toolDefinitions.ts)、[Bridge](../../../locode-www/vendor/claude-lib/packages/locode-bridge/README.md)。

## 四条链路

| 链路 | 实际传输与职责 |
| --- | --- |
| 外部开发MCP | 外部客户端启动公开CLI→MCP stdio→shared server→tool handler/services→JavaHTTP |
| 浏览器开发Runtime | Agent ToolRegistry→同源RuntimeTool/Locode Bridge→宿主命令或JavaHTTP；不是stdio代理 |
| DDE业务发现 | Java `/dde/meta/mcp-tools*` 将当前用户有权的已发布API投影为工具描述；权限与运行归Java |
| 应用业务助手 | applications AgentBubble→Node web-api编排→正式API/page/本人待办→Java鉴权执行；不成为外部开发MCP产品 |

`/api/agent/mcp/resources`是Skill资源facade，不转发到stdio server。编辑器MCP状态Hub只传连接/活动/工作区变化，前端不代理外部工具调用。

## 外部路径

配置弹窗读取当前origin/API前缀、登录身份/授权和statusScope，产生客户端JSON/TOML/npx命令；启动公开`@locode2/mcp serve`，server默认多应用runtime。应用无关工具按注册表执行，其它工具明确选择applicationId。

Server注册tools/resources/prompts，ListTools输出当前Schema与wire name，CallTool先校验输入再分发；本地大文件由明确local root载入，进度通知与structuredContent保留。Node/Browser用同一tool definition、handler、输入校验和领域services，运行端拥有自己的许可/存储/刷新合同。

## 代码职责

| 路径（vendor/claude-lib/packages/locode-mcp/src） | 职责 |
| --- | --- |
| server.ts/multiApplicationRuntime.ts | SDK/stdio、环境工厂、多应用上下文与分发 |
| toolDefinitions.ts/toolHandlers.ts/toolInputValidation.ts | tool真名/wire映射、Schema、Ajv诊断与调用分发 |
| artifactService.ts | 工件上下文、读取/diff/validate、stage/commit、原生workspace集成与发布 |
| client.ts | 认证头、HTTP/业务信封、结构化错误/Retry-After |
| databaseService.ts/menuService.ts/permissionService.ts | 资源/ER/数据、菜单与角色权限的原生合同 |
| stageRepository.ts/fileStageRepository.ts | stage持久化；Browser使用对应IndexedDB仓库 |
| gatewayDraft.ts/pageDraft.ts/flowDraft.ts/reactPageSource.ts | 编辑格式和原生草稿互转，元数据与unknown扩展保留 |
| gatewayRuntimeService.ts/flowRuntimeService.ts | 正式API执行与流程实例/图/日志读取 |
| activity.ts/outputSanitizer.ts | 活动/outbox/脱敏；不把best-effort状态上报当提交证明 |

真实清单以代码为准，不冻结早期23/61/70个工具数量。新增工具要同时修改definition、handler、实现、测试和Skill引用。

项目版本工具通过 shared 服务复用 Java `/app/git`、`/app/version` 的计划、执行和原操作查询，不实现另一套 Git、归档或服务端账本。单文件恢复生成已有 artifact stage，后续保存仍走 artifact_commit；浏览器与 stdio 使用相同工具合同，宿主缓存刷新留在浏览器边界。公开 wire 名称及范围见[项目 Git 与单文件版本](contracts.md#项目-git-与单文件版本)。

## 状态与持久化

连接、ListTools、CallTool及约30秒心跳发送best-effort状态，按应用/用户浏览器scope呈现。activity有去重/outbox与退避，commit后工作区变化通知刷新VFS；失败不能改变原提交回执。

旧`tableDesign.locodeIde.mcpConnections` manifest sink已移除。stage使用磁盘/IndexedDB持久化，菜单/权限用原生快照/fingerprint/generation与CAS，未知提交只读查原operation。存储stage不意味着拥有Java发布或DDL权限，也不保证跨工件原子事务。
