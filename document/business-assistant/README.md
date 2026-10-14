# 应用业务助手

所属领域：business-assistant。范围：applications的AgentBubble、Node业务编排、Java鉴权/执行和私人会话。状态：当前实现与独立覆盖边界。更新/代码核验：2026-10-14，基线 `b9177d40d`。

业务助手是与正式页面协作的第二个业务入口：解释、查询、补参数、选择真实对象、一次提交、导航和展示实际结果。开发期工件生成归[ShenBi](../shenbi/README.md)，外部开发工具归[MCP](../mcp/README.md)，普通聊天/共享会话归[IM](../im/README.md)。

阅读：[架构](Description/architecture.md) → [交互与执行合同](Description/contracts.md) → [开发入口](Description/development.md) → [验证与范围](Description/testing.md)。独立未完成事项在[唯一backlog](backlog.md)，不能由ShenBi当期B15收口代为关闭。

代码入口：[AgentBubble](../../locode-www/apps/applications/src/runtime/agent/AgentBubble.tsx)、[Node](../../locode-www/vendor/claude-lib/apps/web-api/README.md)、[会话Manager](../../locode-platform-core/src/main/java/net/locode/platform/im/service/impl/ImAgentConversationManagerImpl.java)。旧im/process/optAgent材料通过`b9177d40d`原路径检索。
