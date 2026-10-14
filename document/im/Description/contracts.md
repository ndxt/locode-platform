# IM 消息与接口合同

所属领域：im。状态：当前源码合同，按基线旧ImApiDoc提炼并复核路径/认证，删除退役门户与Flutter示例。更新/代码核验：2026-10-14，基线 `b9177d40d`。

真源：[WebSocketController](../../../locode-platform-core/src/main/java/net/locode/platform/im/controller/ImWebSocketController.java)、[MessageController](../../../locode-platform-core/src/main/java/net/locode/platform/im/controller/ImMessageController.java)、[GroupController](../../../locode-platform-core/src/main/java/net/locode/platform/im/controller/ImGroupController.java)、[AgentConversationController](../../../locode-platform-core/src/main/java/net/locode/platform/im/controller/ImAgentConversationController.java)。实际部署统一加API前缀。

## WebSocket

握手`/ws`，应用destination前缀`/im`，user前缀`/user/`，simple broker`/topic`与`/queue`。class mapping`/chat`与method共同构成：

| 客户端destination | 行为 |
| --- | --- |
| /im/chat/send/{receiver} | 私聊，sender取Principal，receiver取目标 |
| /im/chat/group/{groupId} | 群聊，认证并重验当前成员 |
| /im/chat/read | 已读；body sender/groupId选择私聊或群，reader取Principal |
| /im/chat/online、/offline | 认证用户上下线通知，不能相信body sender |

订阅`/user/queue/messages`消息/通知，`/user/queue/receipts`已读回执，`/user/queue/errors`错误，`/topic/online`在线广播。认证、租户及成员边界取实际后端，不沿用旧“任意用户无需权限”概述为跨租户承诺。握手身份来源与代理部署见WebSocketConfig。

## 消息与群模型

ImMessage含msgId/msgType/groupId/sender/senderName/receiver/sendTime/msgState/readTime/contentType/content/extraParams。服务端生成真实ID和发送人，显示名不是身份。msgType：C私聊、G群聊、S通知、E错误、R回执、O上线、F下线；msgState U未读/R已读。文本/markdown/json/html/form/image/file/video/audio是内容类型，前端按合同显示；URL或content不能自动当用户授权代码执行。

ImGroup含groupId/topUnit/groupType/groupName/creator/createTime/groupNotice/isDeleted/lastUpdator/lastUpdateTime；groupType G普通/W工作组/U机构。ImGroupMember以groupId+userCode联合身份，成员角色/群昵称按当前PO和Manager核验。租户、所有者、成员角色来自服务端校验，不接受body自报资格。

## REST

群组`/im/group`：POST创建；`/{groupId}`GET/PUT/DELETE；`/my`本人群、`/search`搜索；`/{groupId}/members`GET/POST、`/members/batch`POST、`/members/{userCode}`DELETE、`/leave`POST。创建/列表topUnit、成员/owner/master资格按Controller与Manager逐操作核验，不能仅从页面隐藏判断授权。

消息`/im/message`：

| 路径/方法 | 参数/结果 |
| --- | --- |
| POST /registerDevice | MsgPushDevice绑定当前用户推送设备 |
| GET /chat | otherUser与PageDesc，当前用户双向历史 |
| GET /group/{groupId} | PageDesc，当前群成员历史 |
| POST /chat/read | sender；标记当前reader的未读 |
| POST /group/{groupId}/read | 当前成员已读 |
| GET /unread/count | sender/groupId或总数；chatUnreadCount/groupUnreadCount/totalUnreadCount |
| GET /last | otherUser/groupId；lastChatMessage/lastGroupMessage |
| GET /conversations | PageDesc；本人私聊+群列表及最后消息/未读 |

普通会话投影conversationType C/G、targetId/targetName、lastMsgContent/lastMsgTime/lastMsgType/unreadCount；分页objList/pageDesc，不以消息最后时间替代权限。REST使用@WrapUpResponseBody原统一业务信封，核业务code；旧接口说明的固定code200示例不作为当前成功值合同。

私人Agent会话`/im/agent/conversations`：GET有界摘要（applicationId/assistantConfigId/游标/pageSize等以Controller为准），`/{sessionId}`GET/PUT/DELETE。认证用户、topUnit/应用与版本/策略/租约边界强制；元数据和part同事务保存，PUT/DELETE重验CAS。摘要与完整历史分别获取，分页按updatedTime+sessionId稳定游标。未知或活动执行禁止删除/重派，业务交互详见[业务助手](../../business-assistant/Description/contracts.md)。
