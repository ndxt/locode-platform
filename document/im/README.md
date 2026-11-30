# 共享即时消息与私人会话

应用门户和 IDE 的 IM 插件共用消息包，支持私聊、群聊、未读与已读通知。消息通过 WebSocket/STOMP 实时收发，群组、历史、已读和会话列表可由 REST 查询。应用内业务助手在本机保存新普通问答，服务端私人会话保存已同步的办理草稿、状态及回执，并可读取原有服务端历史。IDE 开发者与 ShenBi 的对话由开发助手在本地项目数据库保存。[IM 架构](Description/architecture.md) · [业务助手](../business-assistant/README.md)

| 问题 | 阅读入口 |
| --- | --- |
| 客户端订阅什么、用户和群成员的身份如何核对 | [WebSocket、消息模型与 REST 合同](Description/contracts.md) |
| AgentBubble 的历史如何保存，和 ShenBi 开发会话有何区别 | [业务助手私人会话](Description/contracts.md#业务助手私人会话) · [IDE 开发会话的保存与恢复](../shenbi/Description/contracts.md#ide-开发会话的保存与恢复) |
| 排查握手、后端存储、宿主集成或私人会话保存 | [实现与复验入口](Description/development.md)、[共享 IM 包](../../locode-www/packages/im/README.md)、[IDE 插件](../../locode-www/packages/editor-plugins/im/README.md) |
| 如何调整 IDE 和应用运行端的导航、组织树和发起群聊入口 | [IM 交互重构方案与执行计划](process/2026-11-19-im-interaction-plan.md)（功能已实现） |
| 下一步需要解决哪些问题 | [历史消息留存与恢复、群协作候选](backlog.md) |

历史消息定期归档与恢复仍待设计。群问卷、任务收集及受权结果分享是暂缓方向。现行消息接口由 [Java IM](../../locode-platform-core/src/main/java/net/locode/platform/im) 提供，WebSocket 部署入口见[服务端配置](../../locode-background-apis/src/main/java/net/locode/platform/config/WebSocketConfig.java)。
