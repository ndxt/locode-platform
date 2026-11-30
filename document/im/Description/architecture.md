# IM 与私人Agent会话架构

所属领域为 IM。本文描述当前源码实现。[后端](../../../locode-platform-core/src/main/java/net/locode/platform/im) · [共享前端](../../../locode-www/packages/im/README.md)

Spring WebSocket/STOMP+SockJS提供实时收发，REST提供群组、历史消息、已读、未读与会话列表。SimpMessagingTemplate按认证用户发queue；WebSocket Controller从Principal取sender，客户端sender不授予身份，未认证拒绝。群发送验证成员身份，每成员消息/已读状态独立。部署具备阿里云移动推送适配并不表示每条通知已外部送达。

普通私聊和群聊的消息写入 `f_im_message`，会话摘要及未读数由 `f_im_conversation` 维护。AgentBubble 通过独立的私人会话接口读取原有历史、已同步的办理卡和回执，底层复用消息表的 A 类型。新普通问答的文字保存在同一用户、应用及助手的本机范围。IDE 开发者与 ShenBi 的聊天由开发助手另行恢复。[普通会话模型](../../../locode-platform-core/src/main/java/net/locode/platform/im/po/ImConversation.java) · [私人会话的存储类型与事务](contracts.md#业务助手私人会话) · [IDE 开发会话](../../shenbi/Description/contracts.md#ide-开发会话的保存与恢复)

应用运行端和编辑器共用 `packages/im` 的「IM 即时通讯」窗口和消息通知。「消息」按认证账号分页加载私聊、群聊和未读摘要，覆盖账号在各租户的会话。通讯人员候选和「组织/机构」使用目标应用的租户。用户也可输入精确的对方账号建立跨租户私聊。机构树展开时加载直属人员，点击人员在右侧打开私聊，左侧保持机构树及已展开节点。会话摘要在首次发送消息时写入，显式「新建会话」仍可立即加入消息列表。[共享 IM 包](../../../locode-www/packages/im/README.md)

项目的模板申请详情和模板中心的维护详情共用同一个 IM 窗口。点击联系人后，「消息」选中对应账号的会话。项目内「联系审核人」提供「消息」「工作组」「组织/机构」，组织目录使用来源应用所属租户。全局模板中心的「联系申请人」和领域中心的 IM 侧栏均显示「消息」和「工作组」。各入口的工作组均来自项目管理的成员关系，覆盖登录用户在各租户加入的项目。[模板审核沟通](../../template/Description/contracts.md#申请和审核)

编辑器的「组员交流」启用「工作组」，并用当前应用 ID 精确定位对应项目群（`W`）。运行端的「消息」和通知也可以打开已有工作组会话。两端读取应用的 `appSetUp.im.unitAsImGroup`。启用时，直属机构成员可以从组织树打开机构群（`U`），首次打开按机构 ID 创建群。项目成员在项目设置中维护。[应用设置](../../../locode-www/packages/editor-plugins/app-settings/README.md)

普通群（`G`）的群主和初始成员在同一事务内加入。创建提示作为群消息保存并建立各初始成员的会话摘要，发送服务在事务返回后投递已保存消息。后续邀请在写入群成员时建立相应摘要。原生移动端与 Web 共用 IM API 和传输模块，原生界面由移动壳提供。[接口合同](contracts.md)

群问卷、受权结果分享及历史消息的归档与恢复分别在 [IM 待办](../backlog.md) 跟踪。应用用户的查询、补参与办理属于[业务助手合同](../../business-assistant/Description/contracts.md)。
