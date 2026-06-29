# 02 · MCP 组成部分拆解

按子系统逐一拆解各代码模块的位置、职责与产出。

---

## A. 独立 MCP Server —— `vendor/claude-lib/packages/locode-mcp/`

包名 `@local/claude-code-agent-locode-mcp` v0.1.0，ESM，SDK `@modelcontextprotocol/sdk ^1.29.0`。这是**真正对外提供 MCP 服务的核心包**。

### A.1 入口与传输层

| 文件 | 行数 | 职责 |
|---|---|---|
| `bin/locode-mcp-server.mjs` | — | 启动脚本：dev 下用 `tsx` 跑 `src/server.ts`，否则 import `dist/server.js` |
| `src/server.ts` | 94 | 构建 SDK `Server`，注册 `ListTools`/`CallTool` handler，stdio transport，30s 心跳 |
| `src/index.ts` | 86 | 包导出 |
| `src/runtimeTools.ts` | 69 | 把同一套工具定义包装成应用内 `RuntimeTool`（含 `commit`/`gateway__run` 权限闸门） |

`server.ts` 流程：`ListTools` → 记录心跳 → 返回 `LOCODE_ARTIFACT_TOOLS`；`CallTool` → 记录带工具名的心跳 → `executeLocodeArtifactTool` 分发 → 结果包装为 `{ content:[text] }`，异常则 `{ isError:true }`。

### A.2 工具定义与分发

| 文件 | 行数 | 职责 |
|---|---|---|
| `src/toolDefinitions.ts` | 338 | 23 个工具的名称常量 + JSON Schema（`LOCODE_ARTIFACT_TOOLS`，`satisfies` 校验形状） |
| `src/toolHandlers.ts` | 220 | `executeLocodeArtifactTool`：扁平 `if (name===...)` 链，手工解析参数转发到服务方法 |

**工具定义模式**：工具名为导出常量；schema 为内联手写 JSON Schema；三类批处理 schema 抽成 helper（`artifactBatchInputSchema` / `fileOperationBatchInputSchema` / `menuBatchInputSchema`）。**无 schema→handler 注册表**，schema、分发、逻辑分散三处，纯手工接线。

### A.3 后端通信

| 文件 | 行数 | 职责 |
|---|---|---|
| `src/client.ts` | 175 | `LocodeBackendClient`：URL 拼装、`x-auth-token`、Centit 响应信封解包（`code:0` 取 `data`，非零抛错）、token 脱敏 |

### A.4 服务层

| 文件 | 行数 | 职责 |
|---|---|---|
| `src/artifactService.ts` | **2191** | 核心枢纽：公共门面 + 暂存引擎 + artifact 写入/发布 + 共享文件树 VFS 引擎 + 心跳/状态上报 |
| `src/menuService.ts` | **1009** | 菜单 CRUD/校验/暂存/提交，含破坏性级联提交 |
| `src/databaseService.ts` | 256 | DB 资源列举、ER 上下文读取、表数据读取 |
| `src/flowRuntimeService.ts` | 96 | 工作流实例/图/日志查询 |
| `src/gatewayRuntimeService.ts` | 48 | Gateway API 执行 |
| `src/pageDraft.ts` / `flowDraft.ts` / `gatewayDraft.ts` | 104/75/245 | 后端格式 ↔ 编辑器 JSON 适配 |
| `src/types.ts` / `utils.ts` / `debugLog.ts` | 359/80/87 | 类型、工具函数、调试日志 |

### A.5 完整工具清单（23 个）

按领域分组（名称见 `toolDefinitions.ts:1-22`）：

**上下文 (1)**
- `mcp__locode_context__get` —— 应用上下文、模块、页面/API/flow 引用、默认模块 id、skill 列表

**数据库 (3)**
- `mcp__locode_db__list_resources` —— 应用绑定的 + 可引用的 DB 资源
- `mcp__locode_db__read_context` —— ER 元数据（可聚焦单表）
- `mcp__locode_db__read_table_data` —— 按 tableId 读取真实表数据小分页

**文件读取/搜索 (2)**
- `mcp__locode_file__read` —— 按 fileId/path 读取 page/api/flow 草稿为编辑器 JSON
- `mcp__locode_file__search` —— 按 id/name/path/route/module/type 搜索草稿

**Artifact 生命周期 (4)**
- `mcp__locode_artifact__diff` —— 生成 JSON 与后端草稿 diff（不写）
- `mcp__locode_artifact__validate` —— schema 校验（不写）
- `mcp__locode_artifact__stage` —— 校验 + 内存暂存
- `mcp__locode_artifact__commit` —— 写草稿 + 发布 + 同步文件树（需 stageId，应用内有权限闸门）

**Gateway 运行 (1)**
- `mcp__locode_gateway__run` —— 经 `/dde/run/{fileId}` 执行已发布 Gateway API（需 fileId，权限闸门）

**Flow 运行 (3)**
- `mcp__locode_flow__list_instances` —— 列工作流实例（`additionalProperties:true`）
- `mcp__locode_flow__get_instance_graph` —— 单实例详情 + 图 + 节点（需 flowInstId）
- `mcp__locode_flow__list_logs` —— 日志/告警/节点/用户日志

**菜单 (4)**
- `mcp__locode_menu__list` —— 当前菜单树
- `mcp__locode_menu__validate` —— 校验 create/update/delete/move/sort 批
- `mcp__locode_menu__stage` —— 校验 + 暂存菜单批
- `mcp__locode_menu__commit` —— 提交已暂存菜单批（需 stageId）

**文件树操作 (4)**
- `mcp__locode_file_tree__list` —— 共享文件树节点
- `mcp__locode_file_operation__validate` —— 校验 rename/move/copy 批
- `mcp__locode_file_operation__stage` —— 暂存文件操作批
- `mcp__locode_file_operation__commit` —— 提交文件操作到草稿 + manifest（需 stageId）

### A.6 心跳/状态上报

`recordMcpHeartbeat`（`artifactService.ts:547`）经 `Promise.allSettled` 分发到三个 best-effort sink：

- **A. 后端 manifest 心跳** `writeMcpHeartbeat`（1022）—— 读 `tableDesign`，合并 `locodeIde.mcpConnections.clients[id]`，整体 PUT 回去；普通定时心跳只刷新 `lastSeenAt`。
- **B. 实时状态 Hub** `writeMcpStatus`（1069）—— 若设置 `mcpStatusUrl`，POST `{ applicationId, statusScope, clientId, connected:true, active, lastToolName, ... }`，错误吞掉。
- **C. 工作区变更 ping** `writeMcpWorkspaceChange`（1101）—— commit 更新文件树后通知 shell 热重载 VFS。

节奏：连接时 1 次 + 每次 CallTool（带工具名）+ 每次 ListTools + 30s 定时。

### A.7 测试

`test/artifactService.test.ts`（16 个用例，注入 `fetchImpl`，覆盖 DB/搜索/diff/gateway-run/flow/菜单 CRUD/文件树 rename/心跳保留/状态 POST/发布失败保留 stage）；`test/server.test.ts` 仅覆盖 `recordMcpToolListActivity`。

---

## B. 应用内桥接 —— `vendor/claude-lib/packages/locode-bridge/src/`

浏览器内把 Locode 编辑器适配到 Claude Code Agent Runtime 的桥接层。

| 文件 | 行数 | 职责 |
|---|---|---|
| `runtimeHost.ts` | ~440 | 组装整个 Runtime；`createLocodeRuntimeToolRegistry` 聚合所有工具来源；design 模式工具白名单 |
| `locodeDatabaseMcpTools.ts` | ~820 | **主 MCP 工具提供方**：5 个 `mcp__locode_db__*` 工具 |
| `locodeMenuMcpTools.ts` | 157 | 2 个 `mcp__locode_menu__*` 工具 |
| `locodeWorkspaceAdapter.ts` | ~810 | VFS↔Agent 桥：内置 Read/Write/Edit/Glob/Grep/Move/Delete 的底层 |
| `locodeDatabaseAutoHydrate.ts` | ~170 | 自动选中并打开 DB 资源草稿，为 DB 工具提供默认 fileId |
| `permissions.ts` | — | 工具名→权限作用域映射（delete/write/tool） |
| `agentApi.ts` | — | `resolveAgentApiPath`：部署路径前缀解析 |
| `plugin.tsx` | — | 编辑器插件清单 |
| `index.ts` | — | barrel 导出（不导出 DB/菜单工具工厂，内部消费） |

### B.1 locode-bridge 暴露的工具（7 个）

**数据库 (`createLocodeDatabaseMcpTools`，5 个)**：
- `mcp__locode_db__sync_metadata` —— 物理表反向同步为平台元数据
- `mcp__locode_db__create_draft_table` —— 创建 ER 表结构草稿
- `mcp__locode_db__save_draft_table_columns` —— 替换草稿列
- `mcp__locode_db__preview_publish_table_sql` —— 只读 SQL 预览
- `mcp__locode_db__publish_table` —— 发布草稿为真实物理表（**破坏性**）

**菜单 (`createLocodeMenuMcpTools`，2 个)**：
- `mcp__locode_menu__get_sync_context` —— 读后端菜单同步上下文
- `mcp__locode_menu__sync_generated_menus` —— upsert 生成的菜单到 ModuleInfo + RolePower

定义模式与 locode-mcp 一致：对象字面量 + 手写 JSON Schema + async-generator `execute`（permission → command → refresh → result）。

---

## C. Runtime 核心 —— `vendor/claude-lib/packages/core/src/`

| 文件 | 职责 |
|---|---|
| `tools/mcp/createListMcpResourcesTool.ts` | `ListMcpResources` 工具，消费 `McpAdapter` 列资源 |
| `tools/mcp/createReadMcpResourceTool.ts` | `ReadMcpResource` 工具，按 uri 读资源 |
| `tools/createToolPool.ts` | 工具注册/能力闸门，`:68` 仅在有 `McpAdapter` 时注册上述两工具 |
| `tools/types.ts` | `RuntimeTool` / `ToolServices.mcp?` / `toolResult`/`toolError` |
| `runtime/RuntimeContainer.ts` | `:61` 把 `adapters.mcp` 注入工具构建上下文 |
| `runtime/ClaudeCodeRuntime.ts` | `:143` 每会话构建工具；MCP 严格 opt-in（无默认 adapter） |

这两个工具只代理 MCP **资源（resources）**，不代理 MCP 工具调用。

---

## D. Web API —— `vendor/claude-lib/apps/web-api/src/`

| 文件 | 职责 |
|---|---|
| `server.ts` | `/api/mcp/*` 为空 stub；`/api/agent/mcp/*` 由 skill 注册表 facade 支撑（虚拟 server `locode-skills`，`skill://` 资源）；`POST /api/agent/mcp/status` + WS 升级委托给 `mcpStatusHub` |
| `mcpStatusHub.ts` | 内存态连接存在性/心跳追踪；TTL：`connected` 75s、`active` 5s；**手写 WebSocket 协议**（RFC6455 握手 + 帧编码） |

---

## E. 配置向导 —— `apps/preview/src/locode/`

| 文件 | 职责 |
|---|---|
| `codex-mcp-setup.ts` | 纯配置字符串构建器（TOML/PowerShell/JSON）+ localStorage statusScope 管理；服务 Codex/Claude Code/OpenCode 三客户端（`Codex*` 命名为历史遗留别名） |
| `CodexMcpSetupDialog.tsx` | Antd 弹窗：分客户端 tab + 复制按钮 + token 掩码 + 连接徽标 |

7 个 `LOCODE_*` 环境变量正是 `artifactService.ts` 读取的契约生产端。
