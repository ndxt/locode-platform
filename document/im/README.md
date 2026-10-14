# 共享即时消息与会话

所属领域：im。状态：当前实现。更新/代码核验：2026-10-14，基线 `b9177d40d`。

当前IM由applications与编辑器项目组员/IM插件消费共享packages/im及Java后端，提供私聊、群组、消息/已读/通知与会话存储。旧apps/im和5180入口已退役。应用内参数办理和AgentBubble属于[业务助手](../business-assistant/README.md)。

阅读：[架构](Description/architecture.md)、[协议](Description/contracts.md)、[开发与验证](Description/development.md)。历史消息存储优化只登记在[backlog](backlog.md)。

代码：[shared IM](../../locode-www/packages/im/README.md)、[编辑器IM](../../locode-www/packages/editor-plugins/im/README.md)、[Java](../../locode-platform-core/src/main/java/net/locode/platform/im)、[WebSocket配置](../../locode-background-apis/src/main/java/net/locode/platform/config/WebSocketConfig.java)。
