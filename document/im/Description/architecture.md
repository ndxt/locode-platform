# IM 与私人Agent会话架构

所属领域：im。状态：当前实现。更新/代码核验：2026-10-14，基线 `b9177d40d`。真源：[后端](../../../locode-platform-core/src/main/java/net/locode/platform/im)、[共享前端](../../../locode-www/packages/im/README.md)。

Spring WebSocket/STOMP+SockJS提供实时收发，REST提供群组、历史消息、已读、未读与会话列表。SimpMessagingTemplate按认证用户发queue；WebSocket Controller从Principal取sender，客户端sender不授予身份，未认证拒绝。群发送验证成员身份，每成员消息/已读状态独立。部署具备阿里云移动推送适配并不表示每条通知已外部送达。

ImMessage/ImGroup/ImGroupMember与对应DAO/Manager维护消息、群关系及历史。ImConversation/ImAgentConversationDAO提供会话查询；业务助手私人状态复用f_im_message的agent-session/agent-part，由专门会话Manager在同事务内维护meta/part与版本。普通群消息与个人参数/回执不互投；会话持久化不成为业务权限或执行账本。

前端有效入口是applications的新IM和编辑器IM插件，复用packages/im；不启动旧5180门户、不恢复其Agent Surface。两篇旧im-bot方案所述群问卷/消息分享/IM助手集成是历史或候选，不能推当前产品能力；当前参数办理细节归[业务助手](../../business-assistant/Description/contracts.md)。

消息规模增长的查询/留存/归档属于独立IM基础能力优化。历史总会话额度已从业务助手移除，不能用新建上限替代存储治理；已有消息/审计不由文档清理自动删除。实际待研究范围与验收在[唯一遗留](../backlog.md)。
