# 02 · MCP 组成部分拆解

按子系统逐一拆解各代码模块的位置、职责与产出。

> 2026-09-16 按当前代码复核同步：工具清单（23→70，短 wire name）、文件清单与行数、
> 心跳机制、测试规模均已更新；首次分析时点 2026-06-27，行数为 2026-09-16 时点快照。

---

## A. 独立 MCP Server —— `vendor/claude-lib/packages/locode-mcp/`

包名 `@local/claude-code-agent-locode-mcp` v0.1.0，ESM，SDK `@modelcontextprotocol/sdk ^1.29.0`。这是**真正对外提供 MCP 服务的核心包**。

### A.1 入口与传输层

| 文件 | 行数 | 职责 |
|---|---|---|
| `bin/locode-mcp-server.mjs` | — | 启动脚本：dev 下用 `tsx` 跑 `src/server.ts`，否则 import `dist/server.js`（外部配置主路径已是 `npx --yes @locode2/mcp serve`） |
| `src/server.ts` | 303 | 构建 SDK `Server`（capabilities：**tools + resources + prompts**），注册 `ListTools`/`CallTool`/`ListResources`/`ReadResource`（`locode://skills/<name>/SKILL.md` 资源）/prompts handler，stdio transport，30s 心跳；`CallTool` 含 Ajv 输入校验、本地大文件注入（`hydrateLocodeLocalArtifactFiles`）、进度通知（`notifications/progress`）与 `structuredContent` 返回 |
| `src/index.ts` | 230 | 包导出 |
| `src/runtimeTools.ts` | 588 | 把同一套工具定义包装成应用内 `RuntimeTool`（逐工具权限确认闸门：commit/run/save 类工具 + `db__update_metadata_columns`/dictionary 写入的双闸门） |

`server.ts` 流程：`ListTools` → 记录心跳 → 返回 `LOCODE_ARTIFACT_TOOLS`（经 wire name 转换）；`CallTool` → `validateLocodeToolInput` 校验 → 记录带工具名的心跳 → `executeLocodeArtifactTool` 分发 → 结果包装为 `{ content:[text], structuredContent? }`，异常则 `{ isError:true }`（含结构化 diagnostic）。

### A.2 工具定义与分发

| 文件 | 行数 | 职责 |
|---|---|---|
| `src/toolDefinitions.ts` | 1633 | **70 个工具**的名称常量 + JSON Schema（`LOCODE_ARTIFACT_TOOLS`）；wire name 转换（`legacyToolNameToWireName`、`EXACT_PUBLIC_TOOL_NAMES`、`LOCODE_TOOL_NAME_REGISTRY`，双轨解析兼容旧全名）；`APPLICATION_INDEPENDENT_TOOL_NAMES` 应用无关集（其余工具 schema 自动附 `applicationId` 选择参数） |
| `src/toolHandlers.ts` | 1295 | `executeLocodeArtifactTool`：分发到服务方法 |
| `src/toolInputValidation.ts` | 224 | Ajv 按 `LOCODE_ARTIFACT_TOOLS` 的 inputSchema 校验 CallTool 入参，错误为含 sha256 指纹与 issue 列表的结构化 diagnostic |

**工具定义模式**：工具名为导出常量（部分常量为多行声明，统计时须按 `*_TOOL_NAME` 全量匹配）；schema 为内联手写 JSON Schema；批处理 schema 抽成 helper。**无 schema→handler 注册表**，schema、分发、逻辑分散三处，纯手工接线（2026-06 分析的这一判断仍成立），但输入校验已由 Ajv 层统一兜底。

### A.3 后端通信

| 文件 | 行数 | 职责 |
|---|---|---|
| `src/client.ts` | 175 | `LocodeBackendClient`：URL 拼装、`x-auth-token`、Centit 响应信封解包（`code:0` 取 `data`，非零抛错）、token 脱敏 |

### A.4 服务层

| 文件 | 行数 | 职责 |
|---|---|---|
| `src/artifactService.ts` | **7638** | 核心枢纽：公共门面 + 暂存引擎 + artifact 写入/发布 + 共享文件树 VFS 引擎 + 心跳/状态上报 + 应用地图基线校验（`validateArtifactsAgainstApplicationMap`） |
| `src/menuService.ts` | 775 | 菜单 CRUD/校验/暂存/提交（提交已重写为 delete→create→update 平铺循环，走通用 `/app/module` 端点，不再是 2026-06 分析的深度级联） |
| `src/databaseService.ts` | 2702 | DB 资源列举、ER 上下文读取、表数据读取/写入（insert/update/delete rows、seed mock） |
| `src/flowRuntimeService.ts` | — | 工作流实例/图/日志查询 |
| `src/gatewayRuntimeService.ts` | — | Gateway API 执行 |
| `src/pageDraft.ts` / `flowDraft.ts` / `gatewayDraft.ts` | — | 后端格式 ↔ 编辑器 JSON 适配 |
| `src/types.ts` / `utils.ts` / `debugLog.ts` | 1433/—/— | 类型、工具函数、调试日志 |

**2026-06 后新增的关键模块**（`src/` 现共 38 个 ts 文件）：`multiApplicationRuntime.ts`（516，多应用运行时默认路径）、`activity.ts`（501，activity 事件系统：去重/outbox/指数退避）、`stageRepository.ts`/`fileStageRepository.ts`（stage 磁盘持久化，menu/file_operation stage 自称 "durable stage"）、`toolInputValidation.ts`（224）、`gatewaySwaggerInference.ts`（1125）、`localArtifactFiles.ts`（209，localFiles 大文件模式）、`skillAssets.ts`（103）、`outputSanitizer.ts`、`sha256.ts`、`browser.ts`、`partialWrite.ts`、`reactPageSource.ts`、ontology 系列（草稿/选择/对账 8 个模块）。

### A.5 完整工具清单（70 个，2026-09-16 时点）

按领域分组列出**对外短 wire name**（`<domain>_<tool>`；内部常量与旧客户端仍可用 `mcp__locode_<domain>__<tool>` 全名，双轨解析。仅 5 个工具——`db__update_metadata_columns` 与 dictionary 四个——保留全名作为对外名称）。权威来源 `toolDefinitions.ts` 的 `LOCODE_*_TOOL_NAME` 常量（注意部分常量为多行声明，统计须全量匹配）。

**上下文/应用 (2)**：`context_get`（应用上下文/模块/引用/skill 列表）、`application_list`（跨应用列举，应用无关）

**数据库 (14)**：`db_list_resources`、`db_read_context`（ER 元数据）、`db_read_table_data`、`db_create_draft_table`、`db_save_draft_table_columns`、`db_preview_publish_table_sql`、`db_publish_table`、`db_sync_metadata`、`db_save_metadata_relation`、`db_update_metadata_columns`（全名例外）、`db_insert_table_rows`、`db_update_table_rows`、`db_delete_table_rows`、`db_seed_mock_data`

**文件读取/搜索 (2)**：`file_read`、`file_search`

**Artifact 生命周期 (4)**：`artifact_diff` / `artifact_validate` / `artifact_stage`（durable stage） / `artifact_commit`（权限闸门）

**Gateway 运行 (1)**：`gateway_run`（经 `/dde/run/{fileId}`，权限闸门）

**Flow 运行 (3)**：`flow_list_instances`、`flow_get_instance_graph`、`flow_list_logs`

**菜单 (4)**：`menu_list` / `menu_validate` / `menu_stage`（durable stage） / `menu_commit`

**文件树操作 (4)**：`file_tree_list`、`file_operation_validate` / `file_operation_stage`（durable stage） / `file_operation_commit`

**字典 (4)**：`dictionary_list` / `dictionary_read` / `dictionary_create` / `dictionary_update`（四个均为全名例外）

**本体 ontology (11)**：`ontology_schema`、`ontology_full`、`ontology_query_draft`、`ontology_approval_draft`、`ontology_transition_draft`、`ontology_candidates`、`ontology_neighborhood`、`ontology_scope`、`ontology_summary`、`ontology_drift`、`ontology_validate`

**应用地图 application_map (9)**：`application_map_get`、`application_map_plan_begin` / `plan_get` / `plan_stage` / `plan_apply_patch` / `plan_control`、`application_map_stage`、`application_map_validate`、`application_map_commit`

**测试 test (7)**：`test_read_api_test_context`、`test_read_page_test_context`、`test_save_api_test_cases`、`test_save_page_test_cases`、`test_run_saved_test_cases`、`test_validate_api_static`、`test_validate_page_static`

**Swagger 文档 (2)**：`swagger_read_api_context`、`swagger_save_api_document`

**Skill (2)**：`skill_list`、`skill_read`

**标识 (1)**：`id_generate`（应用无关）

### A.6 心跳/状态上报

`recordMcpHeartbeat`（`artifactService.ts`）经 `Promise.allSettled` 分发 best-effort sink。**2026-06 分析时的"后端 manifest 心跳 `writeMcpHeartbeat`（写 `tableDesign.locodeIde.mcpConnections`）"sink 已整体删除**，现为：

- **实时状态 Hub** `writeMcpStatus` —— POST `{ applicationId, statusScope, clientId, connected, active, lastToolName, ... }` 到 `mcpStatusUrl`（工具名为 wire name），错误吞掉。
- **工作区变更 ping** `writeMcpWorkspaceChange` —— commit 更新文件树后通知 shell 热重载 VFS。
- **activity 事件系统**（`activity.ts`）`recordMcpActivity`/`sendMcpActivity` —— 工具调用等活动事件：去重、outbox、指数退避重试。

节奏：连接时 1 次 + 每次 CallTool（带工具名）+ 每次 ListTools + 30s 定时。

### A.7 测试

`test/` 目录 41 个文件（2026-09-16 时点）：`artifactService.test.ts` 约 60 个用例（注入 `fetchImpl`，覆盖 DB/搜索/diff/gateway-run/flow/菜单 CRUD/文件树/心跳保留/状态 POST/发布失败保留 stage 等）；另有 `multiApplicationRuntime`、`ontology`、`applicationMap`、`artifactInputGuard`、`gatewayTransactionPolicy`、`localArtifactFiles` 等专项测试文件。

---

## B. 应用内桥接 —— `vendor/claude-lib/packages/locode-bridge/src/`

浏览器内把 Locode 编辑器适配到 Claude Code Agent Runtime 的桥接层。

| 文件 | 行数 | 职责 |
|---|---|---|
| `runtimeHost.ts` | 911 | 组装整个 Runtime；`createLocodeRuntimeToolRegistry` 聚合所有工具来源（内置工具池 + db + menu + artifact + page + test，按名去重）；design 模式工具白名单 |
| `locodeDatabaseMcpTools.ts` | 1145 | **主 MCP 工具提供方**：6 个 `mcp__locode_db__*` 工具 |
| `locodeMenuMcpTools.ts` | 156 | 2 个 `mcp__locode_menu__*` 工具 |
| `locodePageRuntimeTools.ts` | 1376 | 6 个 `mcp__locode_page__*` 工具（2026-06 后新增） |
| `locodeTestRuntimeTools.ts` | 122 | 1 个 `mcp__locode_test__*` 工具（新增） |
| `locodeWorkspaceAdapter.ts` | 1107 | VFS↔Agent 桥：内置 Read/Write/Edit/Glob/Grep/Move/Delete 的底层 |
| `locodeDatabaseAutoHydrate.ts` | — | 自动选中并打开 DB 资源草稿，为 DB 工具提供默认 fileId |
| `indexedDbStageRepository.ts` | 131 | stage 的 IndexedDB 持久化（新增） |
| `permissions.ts` | — | 工具名→权限作用域映射（delete/write/tool） |
| `agentApi.ts` / `plugin.tsx` / `index.ts` | — | 路径解析 / 编辑器插件清单 / barrel 导出 |

另有约 16 个 2026-06 后新增的桥接/宿主文件（`LocodeAgentPanel.tsx`、`MobileAgentPairingControl.tsx`、`applicationMapPlanBridge.ts`、`runtimeIdentity.ts`、`permissionEvents.ts`、`workspaceAttachmentPruning.ts`、`workspaceRefresh.ts`、`composeBridge.ts`、`dictionaryWriteRefresh.ts`、`locodePageModelBasis.ts`、`locodePageWriterAgent.ts`、`pageWorkflowMigration.ts`、`agentDebugCommands.ts`、`mobileRemoteTypes.ts`、`pendingResourceOpen.ts`、`subagentRunView.ts`），`src/` 现共 29 个文件。

### B.1 locode-bridge 暴露的本地工具（16 个）

**数据库 (`createLocodeDatabaseMcpTools`，6 个)**：
- `mcp__locode_db__sync_metadata` —— 物理表反向同步为平台元数据
- `mcp__locode_db__create_draft_table` —— 创建 ER 表结构草稿
- `mcp__locode_db__save_draft_table_columns` —— 替换草稿列
- `mcp__locode_db__preview_publish_table_sql` —— 只读 SQL 预览
- `mcp__locode_db__publish_table` —— 发布草稿为真实物理表（**破坏性**）
- `mcp__locode_db__save_metadata_relation` —— 保存表关系元数据（2026-06 后新增）

**菜单 (`createLocodeMenuMcpTools`，2 个)**：
- `mcp__locode_menu__get_sync_context` —— 读后端菜单同步上下文
- `mcp__locode_menu__sync_generated_menus` —— upsert 生成的菜单到 ModuleInfo + RolePower

**页面 (`locodePageRuntimeTools`，6 个，新增)**：`mcp__locode_page__context` / `__delegate` / `__diff` / `__read_target` / `__submit` / `__validate` —— 页面草稿上下文、委托生成、diff、读取、提交与校验

**测试 (`locodeTestRuntimeTools`，1 个，新增)**：`mcp__locode_test__run_saved_test_cases` —— 运行已保存测试用例

另有 `mcp__locode_file__read` 引用。定义模式与 locode-mcp 一致：对象字面量 + 手写 JSON Schema + async-generator `execute`（permission → command → refresh → result）。

---

## C. Runtime 核心 —— `vendor/claude-lib/packages/core/src/`

| 文件 | 职责 |
|---|---|
| `tools/mcp/createListMcpResourcesTool.ts` | `ListMcpResources` 工具，消费 `McpAdapter` 列资源 |
| `tools/mcp/createReadMcpResourceTool.ts` | `ReadMcpResource` 工具，按 uri 读资源 |
| `tools/createToolPool.ts` | 工具注册/能力闸门，仅在有 `McpAdapter` 时注册上述两工具 |
| `tools/types.ts` | `RuntimeTool` / `ToolServices.mcp?` / `toolResult`/`toolError` |
| `runtime/RuntimeContainer.ts` | 把 `adapters.mcp` 注入工具构建上下文 |
| `runtime/ClaudeCodeRuntime.ts` | 每会话构建工具；MCP 严格 opt-in（无默认 adapter） |

这两个工具只代理 MCP **资源（resources）**，不代理 MCP 工具调用。

---

## D. Web API —— `vendor/claude-lib/apps/web-api/src/`

| 文件 | 职责 |
|---|---|
| `server.ts` | `/api/mcp/*` 为空 stub；`/api/agent/mcp/*` 由 skill 注册表 facade 支撑（虚拟 server `locode-skills`，`skill://` 资源）；`POST /api/agent/mcp/status` 与 `GET /api/agent/mcp/status/ws`（WS）委托给 `mcpStatusHub`；另含 agentTrace / mobilePairing / modelAdmissionScheduler / modelOptions / runtimeAgent / sessionTitle / webSkillRegistry 等模块（2026-06 后新增） |
| `mcpStatusHub.ts` | 内存态连接存在性/心跳追踪；TTL：`connected` 75s、`active` 5s；**手写 WebSocket 协议**（RFC6455 握手 + 帧编码）——已补入站帧解析（`readClientFrame`）、close 帧处理与状态限流窗口 |

---

## E. 配置向导 —— `apps/preview/src/locode/`

| 文件 | 职责 |
|---|---|
| `codex-mcp-setup.ts` | 配置字符串构建器（TOML/PowerShell/JSON，生成 `npx --yes @locode2/mcp@<version> serve` 与 `@locode2/skills install/doctor` 命令、Node 最低版本检查）+ localStorage statusScope 管理；服务 Codex/Claude Code/OpenCode 三客户端（`Codex*` 命名为历史遗留别名）；现约 785 行 |
| `CodexMcpSetupDialog.tsx` | Antd 弹窗：分客户端 tab + 复制按钮 + token 掩码 + 连接徽标；现约 940 行 |

`LOCODE_*` 环境变量组（清单见 01"认证与配置"）正是 `artifactService.ts` / `multiApplicationRuntime.ts` 读取的契约生产端。
