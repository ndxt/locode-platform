# Locode MCP 服务分析文档

> 本目录用于沉淀对 `locode-www` 中 MCP（Model Context Protocol）相关代码的分析，作为后续讨论改进方案的基线。
>
> 首次分析：2026-06-27 · 最近一次复核同步：2026-09-16（01/02 已按当前代码就地修正；方案类文档 10/11/12 附状态横幅）。

## 文档索引

现状（Description/）：

- [01-architecture.md](./Description/01-architecture.md) —— 整体架构：两套 MCP 子系统 + 后端第三条能力线，端到端数据流
- [02-components.md](./Description/02-components.md) —— 组成部分逐一拆解（代码位置、职责、70 个工具清单）
- [11-knowledge-architecture.md](./Description/11-knowledge-architecture.md) —— AI 知识供给的三层架构现状与差距（核心结论仍有效，路径细节已修订）
- [10-generation-capability-proposal.md](./Description/10-generation-capability-proposal.md) —— 生成能力提升方案（**未实施**，部分目标由相邻路线承接）
- [architecture-analysis.md](./Description/architecture-analysis.md) —— **历史快照（2026-06-27）**，数据已过期，仅存档

过程（process/）：

- [03-improvements.md](./process/03-improvements.md) —— 可提升点与改进建议（含 2026-09-16 状态复核）
- [12-execution-plan.md](./process/12-execution-plan.md) —— 分阶段执行计划（**P0–P5 均未启动**；附录规范仍长期有效）
- [todolist.md](./process/todolist.md) —— 原始需求记录（任务已完成，2026-06-29 产出 10/11/12）

## 一句话结论

`locode-www` 里的 "MCP" 是**三条能力线**（2026-06 首次分析时为两条，第三条 2026-07 起出现）：

1. **独立 MCP Server**：`vendor/claude-lib/packages/locode-mcp/` —— Node stdio 服务（配置主路径 `npx --yes @locode2/mcp@<version> serve` 启动、默认多应用运行时、session/bearer 双模式认证），对外暴露 **70 个工具**（短 wire name，如 `db_list_resources`；仅 5 个保留全名），供外部 AI CLI（Codex / Claude Code / OpenCode）连接，经 HTTP 调用 Java 后端。
2. **应用内 Agent Runtime**：`vendor/claude-lib/packages/locode-bridge/` + `core/` —— 浏览器内的 Claude Code Agent 运行时，把数据库/菜单/页面/测试等能力以 `mcp__*` 命名的本地 `RuntimeTool`（16 个）提供给内置 LLM。
3. **后端 DDE 工具描述**：Java 后端 `/dde/meta/mcp-tools*`（`ApiMetaController` + `McpToolBuilder`）——把用户权限内已发布 DDE API 生成 MCP 工具描述（含 outputSchema、持久化工具名），供 AI 客户端发现/调用。规范见 `document/dde/Description/doc-mcp/`。

前两者共用一套工具定义（`locode-mcp` 的 `LOCODE_ARTIFACT_TOOLS`），但运行路径完全不同；第三条独立于前两者，与子系统 A 仅在状态端点 `/api/agent/mcp/status`（POST + `/status/ws`）处交汇。

## 关键代码位置速查

| 能力线 | 路径 | 角色 |
|---|---|---|
| 独立 MCP Server | `vendor/claude-lib/packages/locode-mcp/src/` | stdio MCP 服务（**核心提供方**，70 工具） |
| 应用内桥接 | `vendor/claude-lib/packages/locode-bridge/src/` | 把后端能力包装成本地 MCP 工具（16 个） |
| 后端工具描述 | `locode-platform-core/.../dde/controller/ApiMetaController.java` | `/dde/meta/mcp-tools*`（DDE API → MCP 工具描述） |
| Runtime 核心 | `vendor/claude-lib/packages/core/src/tools/mcp/` | `ListMcpResources`/`ReadMcpResource` 工具 |
| Web API | `vendor/claude-lib/apps/web-api/src/` | 状态 Hub + skill 资源 facade |
| 配置向导 | `apps/preview/src/locode/codex-mcp-setup.ts` | 生成外部 CLI 接入配置（npx 启动 + skills 安装） |
| 状态可视化 | `apps/preview/src/locode/CodexMcpSetupDialog.tsx` | 接入配置弹窗 + 连接徽标 |
