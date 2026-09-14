# 01 · MCP 整体架构

## 全景：两套 MCP 子系统

代码库中 "MCP" 一词指向**两个不同的世界**，理解这一点是后续讨论的前提。

```
┌─────────────────────────────────────────────────────────────────────┐
│  子系统 A —— 独立 MCP Server (locode-mcp)                              │
│                                                                       │
│  外部 CLI (Codex/Claude Code/OpenCode)                                │
│        │  MCP over stdio                                              │
│        ▼                                                              │
│  locode-mcp-server.mjs ──> server.ts ──> toolHandlers ──> 服务层      │
│        │                                                  (HTTP)      │
│        │  心跳/状态 POST                                     │         │
│        ▼                                                     ▼         │
│  /api/agent/mcp/status (状态 Hub)                      Java 后端 /apis  │
└─────────────────────────────────────────────────────────────────────┘
                              ▲ 唯一交汇点：状态端点
┌─────────────────────────────────────────────────────────────────────┐
│  子系统 B —— 应用内 Agent Runtime (locode-bridge + core)              │
│                                                                       │
│  内置 LLM (浏览器内 Claude Code Runtime)                              │
│        │  本地 RuntimeTool 调用                                       │
│        ▼                                                              │
│  locode-bridge MCP 工具 ──> bridge.executeCommand ──> 编辑器命令      │
│        │                                              ──> /apis/locode │
│        │  McpAdapter (resources/skills)                               │
│        ▼                                                              │
│  /api/agent/mcp/resources (skill facade，非真实 MCP)                  │
└─────────────────────────────────────────────────────────────────────┘
```

要点：

- **子系统 A** 是真正的 MCP 协议实现（stdio transport，SDK `@modelcontextprotocol/sdk`）。`locode-www` 只负责**生成接入配置**和**可视化连接状态**，并不代理工具流量。
- **子系统 B** 中的工具并非通过 MCP 协议传输，而是直接注册在 Runtime 的 `ToolRegistry` 里的本地 `RuntimeTool`，只是刻意采用 `mcp__<server>__<tool>` 命名，让 LLM 与权限/白名单机制把它们当作 MCP 工具对待。
- Web API 的 `/api/agent/mcp/resources` **不是**到 `locode-mcp` 的桥接，而是把文件系统里的 skill 文件包装成 `skill://` 资源的 **facade**。容易与子系统 A 混淆。

---

## 子系统 A：独立 MCP Server 端到端流程

这是产品主路径（外部 CLI 驱动）：

1. 开发者在 Locode shell 打开应用，点击工具栏 `Locode MCP` 钥匙按钮，弹出 `CodexMcpSetupDialog`。
2. `codex-mcp-setup.ts` 根据当前 origin、API 前缀、登录 token、应用 id、localStorage 中的 `statusScope`，生成客户端配置（TOML / JSON / 命令行）。
3. 配置指向启动 `node vendor/claude-lib/packages/locode-mcp/bin/locode-mcp-server.mjs`，并注入 7 个 `LOCODE_*` 环境变量。
4. 外部 CLI 通过 stdio 拉起该 server。`server.ts` 在 `ListTools` 时返回 `LOCODE_ARTIFACT_TOOLS`（23 个工具），在 `CallTool` 时经 `executeLocodeArtifactTool` 分发到 `LocodeArtifactService` 的方法，方法再经 `LocodeBackendClient` 用 HTTP 调用 Java 后端 `/apis/locode/...`。
5. 连接时、每次工具调用/列举时、以及每 30s，server 调用 `recordMcpHeartbeat`：既把连接状态写入应用的 `tableDesign.locodeIde.mcpConnections`，又（best-effort）POST 到 `LOCODE_MCP_STATUS_URL`。
6. `mcpStatusHub.update` 记录客户端并通过 WebSocket 广播给订阅了该 `applicationId`+`statusScope` 的浏览器 → 编辑器实时显示 "Codex 已连接 / 正在执行工具 X" 徽标。

**关键事实**：在此路径下，LLM 的工具来自外部 CLI 与 `locode-mcp` 之间的 MCP-over-stdio 通信，`locode-www` 既不承载 LLM 也不代理工具调用。

---

## 子系统 B：应用内 Runtime 工具流程

1. `runtimeHost.ts` 的 `createLocodeRuntimeHost` 组装整个 Agent Runtime（IndexedDB 存储、proxy model adapter、proxy MCP adapter、LSP、内存、工具注册表）。
2. `createLocodeRuntimeToolRegistry`（`runtimeHost.ts:266`）聚合工具来源：内置工具池 + `createLocodeDatabaseMcpTools` + `createLocodeMenuMcpTools` + `createLocodeArtifactRuntimeTools`。
3. 每个工具是 `RuntimeTool { name, description, inputSchema, execute }`，`execute` 是 async generator：先经 `permissionChannel.request` 弹出权限确认，再 `await bridge.executeCommand(commandId, payload)`，最后 `refreshWorkspace`。
4. `bridge.executeCommand` → 编辑器命令注册表（`admin-command-bindings.ts`）→ `fetch('/apis/locode/...')` → Java 后端。
5. 另一条线：`core` 的 `createToolPool` 在检测到 `McpAdapter` 存在时（`createToolPool.ts:68`）注册 `ListMcpResources`/`ReadMcpResource`，运行时通过 `context.services.mcp` 读取 skill/资源；在 web-api 部署里该 adapter 由 skill 注册表 facade 实现。

---

## 同一套工具定义，两条路径

`locode-mcp/src/toolDefinitions.ts` 的 `LOCODE_ARTIFACT_TOOLS` 数组同时：

- 喂给 stdio server 的 `ListTools` 响应（`server.ts:37`）；
- 经 `runtimeTools.ts` 的 `createLocodeArtifactRuntimeTools` 包装成应用内 `RuntimeTool`（含对 `commit`/`gateway__run` 的权限闸门）。

而 `locode-bridge` 的数据库/菜单工具（`mcp__locode_db__*` / `mcp__locode_menu__*`）是**另一组**、仅服务于子系统 B 的本地工具，与 `locode-mcp` 的同名领域工具实现不同、用途侧重不同（bridge 偏编辑器内联动，locode-mcp 偏外部 CLI 上下文/暂存/提交）。

---

## 认证与配置

所有配置经环境变量注入（`artifactService.ts:1137` `createLocodeArtifactServiceFromEnv`）：

| 环境变量 | 必填 | 说明 |
|---|---|---|
| `LOCODE_APPLICATION_ID` | 是 | 缺失即抛错 |
| `LOCODE_BASE_URL` | 否 | 默认 `http://127.0.0.1` |
| `LOCODE_API_PREFIX` | 否 | 默认 `/apis/locode` |
| `LOCODE_AUTH_TOKEN` | 否 | 静态 `x-auth-token`，从登录会话复制 |
| `LOCODE_MCP_STATUS_URL` | 否 | 实时状态上报端点 |
| `LOCODE_MCP_STATUS_SCOPE` | 否 | 每用户/应用/浏览器的状态作用域 |
| `LOCODE_MCP_CLIENT_NAME` | 否 | 默认 `Codex` |
| `LOCODE_MCP_DEBUG` / `LOCODE_MCP_LOG_FILE` | 否 | 调试日志 |

认证是**单一静态 token**（`client.ts:50`），无刷新/过期处理；token 在调试日志中会被脱敏，在配置弹窗中显示为掩码但复制时为真实值（属产品有意决策，UI 有提示）。
