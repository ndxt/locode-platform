# MCP 传输与工具架构

所属领域为 MCP。本文记录当前实现和领域知识二期接入边界，更新于 2026-11-23。[Server](../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/server.ts) · [项目开发工具](../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/toolDefinitions.ts) · [领域知识工具](../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/specialtyTools.ts) · [Bridge](../../../locode-www/vendor/claude-lib/packages/locode-bridge/README.md)

## 四条链路

| 链路 | 实际传输与职责 |
| --- | --- |
| 外部 Locode MCP | Codex 等客户端按连接配置启动 `@locode2/mcp serve` stdio 进程。项目开发与领域知识维护使用同一工具包，分别调用 8080 Java 主 API 的项目接口和全局知识接口 |
| 浏览器开发Runtime | Agent ToolRegistry→同源RuntimeTool/Locode Bridge→宿主命令或JavaHTTP；不是stdio代理 |
| DDE业务发现 | Java `/dde/meta/mcp-tools*` 将当前用户有权的已发布API投影为工具描述；权限与运行归Java |
| 应用业务助手 | applications AgentBubble→Node web-api编排→正式API/page/本人待办→Java鉴权执行；不成为外部开发MCP产品 |

`/api/agent/mcp/resources`是Skill资源facade，不转发到stdio server。编辑器MCP状态Hub只传连接/活动/工作区变化，前端不代理外部工具调用。现行 IDE 只为 Max 注入同一 web-api 的资源和 Skills 适配器；编辑器中的通用第三方 MCP 工具调用仍缺该宿主的执行入口。[宿主组装](../../../locode-www/vendor/claude-lib/packages/locode-bridge/src/runtimeHost.ts) · [资源代理](../../../locode-www/vendor/claude-lib/packages/web/src/proxyMcp.ts)

## 外部路径

配置弹窗读取当前 origin、API 前缀、登录身份和状态上报范围，生成客户端配置。`@locode2/mcp serve` 默认运行多应用运行时。Codex 配置一份 Locode MCP，按当前身份发现项目开发和领域知识工具。涉及项目的调用明确选择 `applicationId`，全局知识工具直接访问 8080 的 `/apis/specialty/*`。[Codex 配置与验证](development.md#codex-配置与验证)

知识工具与 5173 门户共用 Java 领域服务、候选和发行状态。领域中心与模板中心使用相同的 `system` 租户维护角色。具名 Web 维护者与获委托的外部客户端均可编修、删除未发布候选或按准确修订及摘要直接发布。已发行版本在 `/specialty/manage` 具名撤回。二期审核仅面向项目开发者提交的当前项目材料。[领域知识合同](contracts.md#全局领域知识)

3100 的 ShenBi 在进程内注册运行时工具，IDE 浏览器中的工具由 ToolRegistry 与 Bridge 提供。Max 和 Mini 已在 IDE 运行时接入同一套 8080 公开检索与精读接口。[ShenBi 运行架构](../../shenbi/Description/architecture.md) · [知识二期设计](../../domain-knowledge/Description/domain-knowledge-design.md#7-第二期-shenbi-如何生成三类项目产物)

Server 注册 tools、resources 和 prompts。ListTools 输出当前 Schema 和协议工具名，CallTool 校验输入后分发。本地大文件通过显式配置的根目录载入，保留进度通知和 structuredContent。已有项目开发工具在 Node 与浏览器间共用定义、处理器、输入校验和领域服务，运行端分别管理许可、存储和刷新。

## 代码职责

| 路径（vendor/claude-lib/packages/locode-mcp/src） | 职责 |
| --- | --- |
| server.ts/multiApplicationRuntime.ts | SDK/stdio、环境工厂、多应用上下文与分发 |
| toolDefinitions.ts/toolHandlers.ts/toolInputValidation.ts | tool真名/wire映射、Schema、Ajv诊断与调用分发 |
| specialtyTools.ts | 全局知识工具的 Schema、能力发现与 HTTP 分发 |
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
