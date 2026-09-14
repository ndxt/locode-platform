# Locode MCP 服务分析文档

> 本目录用于沉淀对 `locode-www` 中 MCP（Model Context Protocol）相关代码的分析，作为后续讨论改进方案的基线。
>
> 分析时间：2026-06-27 · 分析范围：`locode-www` 工作区

## 文档索引

- [01-architecture.md](./Description/01-architecture.md) —— 整体架构：两套 MCP 子系统及端到端数据流
- [02-components.md](./Description/02-components.md) —— 组成部分逐一拆解（代码位置、职责、工具清单）
- [03-improvements.md](./process/03-improvements.md) —— 可提升点与改进建议（按优先级）

## 一句话结论

`locode-www` 里的 "MCP" 实际上是**两套松耦合的子系统**，仅在一个 HTTP 状态端点 `/api/agent/mcp/status` 处交汇：

1. **真正的 MCP Server**：`vendor/claude-lib/packages/locode-mcp/` —— 一个独立的 Node stdio 服务，对外暴露 23 个工具，供外部 AI CLI（Codex / Claude Code / OpenCode）连接，通过 HTTP 调用 Java 后端。
2. **应用内 Agent Runtime**：`vendor/claude-lib/packages/locode-bridge/` + `core/` —— 浏览器内的 Claude Code Agent 运行时，把数据库/菜单等能力以 `mcp__*` 命名的本地 `RuntimeTool` 形式提供给内置 LLM。

两者共用一套工具定义（`locode-mcp` 的 `LOCODE_ARTIFACT_TOOLS`），但运行路径完全不同。

## 关键代码位置速查

| 子系统 | 路径 | 角色 |
|---|---|---|
| 独立 MCP Server | `vendor/claude-lib/packages/locode-mcp/src/` | stdio MCP 服务（**核心提供方**） |
| 应用内桥接 | `vendor/claude-lib/packages/locode-bridge/src/` | 把后端能力包装成本地 MCP 工具 |
| Runtime 核心 | `vendor/claude-lib/packages/core/src/tools/mcp/` | `ListMcpResources`/`ReadMcpResource` 工具 |
| Web API | `vendor/claude-lib/apps/web-api/src/` | 状态 Hub + skill 资源 facade |
| 配置向导 | `apps/preview/src/locode/codex-mcp-setup.ts` | 生成外部 CLI 接入配置 |
| 状态可视化 | `apps/preview/src/locode/CodexMcpSetupDialog.tsx` | 接入配置弹窗 + 连接徽标 |
