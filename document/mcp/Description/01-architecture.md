# 01 · MCP 整体架构

> 2026-09-16 按当前代码复核同步：工具数（23→70）、对外名称（短 wire name）、启动方式（npx npm 包）、
> 运行时形态（默认多应用）、心跳机制（manifest sink 已删）、认证（双模式）均已就地修正；
> 首次分析时点为 2026-06-27。与 `document/platform/Description/architecture.md` 的三条 MCP
> 能力线口径一致。

## 全景：两套 MCP 子系统（+后端第三条能力线）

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
                              ▲ 交汇点：状态端点（POST /api/agent/mcp/status + GET .../status/ws）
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
- **第三条能力线（后端 DDE，2026-07 起）**：Java 后端 `/dde/meta/mcp-tools*`（`ApiMetaController` + `McpToolBuilder`）把用户权限内已发布 DDE API 直接生成 MCP 工具描述（含 outputSchema，工具名经 `ToolNameResolver` 持久化），与子系统 A 的"编辑器工件工具"互补。规范见 `document/dde/Description/doc-mcp/`。

---

## 子系统 A：独立 MCP Server 端到端流程

这是产品主路径（外部 CLI 驱动）：

1. 开发者在 Locode shell 打开应用，点击工具栏 `Locode MCP` 钥匙按钮，弹出 `CodexMcpSetupDialog`。
2. `codex-mcp-setup.ts` 根据当前 origin、API 前缀、登录 token、应用 id、localStorage 中的 `statusScope`，生成客户端配置（TOML / JSON / 命令行）。
3. 配置指向 `npx --yes @locode2/mcp@<version> serve`（`codex-mcp-setup.ts` 同时生成 `@locode2/skills install/doctor` 命令并检查 Node 最低版本；`bin/locode-mcp-server.mjs` 仍存在供 dev 用 tsx 启动，但不再是配置主路径），注入一组 `LOCODE_*` 环境变量（契约见文末"认证与配置"）。
4. 外部 CLI 通过 stdio 拉起该 server。`server.ts` 默认以 `LocodeMultiApplicationRuntime` **多应用运行时**启动（`getEnvRuntime()`；单应用 `LocodeArtifactService` 为备选分支，需 `LOCODE_APPLICATION_ID`），应用无关工具（`APPLICATION_INDEPENDENT_TOOL_NAMES`：application/skill/id/ontology schema/artifact validate 等）可跨应用执行，其余工具的 inputSchema 自动附加 `applicationId` 选择参数。`ListTools` 返回 `LOCODE_ARTIFACT_TOOLS`（**70 个工具**），对外名称经 `legacyToolNameToWireName` 转换为**短 wire name**（如 `mcp__locode_db__list_resources` → `db_list_resources`；仅 5 个 `EXACT_PUBLIC_TOOL_NAMES`——db__update_metadata_columns 与 dictionary 四个——保留全名），双轨解析支持旧全名回查。`CallTool` 首行经 `validateLocodeToolInput`（Ajv 按 inputSchema 校验，错误含 sha256 指纹的结构化 diagnostic）再分发到服务层，经 `LocodeBackendClient` 用 HTTP 调用 Java 后端 `/apis/locode/...`。
5. 连接时、每次工具调用/列举时、以及每 30s，server 调用 `recordMcpHeartbeat`：**best-effort POST 到 `LOCODE_MCP_STATUS_URL`**（2026-06 分析时的"写入应用 `tableDesign.locodeIde.mcpConnections` manifest"旧 sink 已整体删除，全仓无 `mcpConnections` 残留）；另有 activity 事件系统（`recordMcpActivity`/`sendMcpActivity`：去重、outbox、指数退避重试）与 commit 后的工作区变更 ping（`writeMcpWorkspaceChange`）。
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

`locode-mcp/src/toolDefinitions.ts` 的 `LOCODE_ARTIFACT_TOOLS` 数组（70 个工具，2026-09-16 时点）同时：

- 喂给 stdio server 的 `ListTools` 响应（`server.ts`，经 wire name 转换）；
- 经 `runtimeTools.ts` 的 `createLocodeArtifactRuntimeTools` 包装成应用内 `RuntimeTool`（含对 `commit`/`gateway__run` 等写操作的逐工具权限确认闸门）。

而 `locode-bridge` 的数据库/菜单工具（`mcp__locode_db__*` / `mcp__locode_menu__*`）是**另一组**、仅服务于子系统 B 的本地工具，与 `locode-mcp` 的同名领域工具实现不同、用途侧重不同（bridge 偏编辑器内联动，locode-mcp 偏外部 CLI 上下文/暂存/提交）。

---

## 认证与配置

所有配置经环境变量注入（单应用工厂 `artifactService.ts` 的 `createLocodeArtifactServiceFromEnv`；默认多应用运行时走 `multiApplicationRuntime.ts` 的 `createLocodeMultiApplicationRuntimeFromEnv`）：

| 环境变量 | 必填 | 说明 |
|---|---|---|
| `LOCODE_AUTH_MODE` | 是 | `session` 或 `bearer`，非法值直接抛错（`client.ts`）；session 走 `x-auth-token`，bearer 走 `Authorization: Bearer`（token/accessToken/authToken/x-auth-token 多键回退兼容） |
| `LOCODE_APPLICATION_ID` | 仅单应用工厂必填 | 默认多应用运行时不要求 |
| `LOCODE_BASE_URL` | 否 | 默认 `http://127.0.0.1` |
| `LOCODE_API_PREFIX` | 否 | 默认 `/apis/locode` |
| `LOCODE_AUTH_TOKEN` | 否 | 会话 token（AUTH_MODE=session 时使用，从登录会话复制） |
| `LOCODE_MCP_STATUS_URL` / `LOCODE_MCP_STATUS_TOKEN` / `LOCODE_MCP_STATUS_SCOPE` | 否 | 实时状态上报端点 / 上报令牌 / 每用户·应用·浏览器的状态作用域 |
| `LOCODE_MCP_CLIENT_NAME` | 否 | 默认 `Codex` |
| `LOCODE_MCP_NPM_PACKAGE` / `LOCODE_MCP_SERVER_VERSION` / `LOCODE_SKILLS_NPM_PACKAGE` / `LOCODE_SKILLS_VERSION` / `LOCODE_AGENT_PREFIX` | 否 | npx 启动的包名与版本 / 服务版本标识 / skills 包 / agent 前缀 |
| `LOCODE_MCP_LOCAL_ARTIFACT_ROOT` | 否 | 本地大文件根目录（external stdio 客户端可用 localFiles 模式替代 artifacts 传大文件，与 artifacts 二选一） |
| `LOCODE_MCP_DEBUG` / `LOCODE_MCP_LOG_FILE` | 否 | 调试日志 |

认证为**双模式**（session/bearer），不再是 2026-06 分析时的单一静态 token；token 在调试日志中会被脱敏，在配置弹窗中显示为掩码但复制时为真实值（属产品有意决策，UI 有提示）。
