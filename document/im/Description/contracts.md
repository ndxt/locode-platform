# IM 消息与接口合同

所属领域为 IM。本文描述当前源码中的消息、会话和群组接口。

真源：[WebSocketController](../../../locode-platform-core/src/main/java/net/locode/platform/im/controller/ImWebSocketController.java)、[MessageController](../../../locode-platform-core/src/main/java/net/locode/platform/im/controller/ImMessageController.java)、[GroupController](../../../locode-platform-core/src/main/java/net/locode/platform/im/controller/ImGroupController.java)、[AgentConversationController](../../../locode-platform-core/src/main/java/net/locode/platform/im/controller/ImAgentConversationController.java)。实际部署统一加API前缀。

## WebSocket

握手`/ws`，应用destination前缀`/im`，user前缀`/user/`，simple broker`/topic`与`/queue`。class mapping`/chat`与method共同构成：

| 客户端destination         | 行为                                                                       |
| ------------------------- | -------------------------------------------------------------------------- |
| /im/chat/send/{receiver}  | 私聊，sender取Principal，receiver取目标                                    |
| /im/chat/group/{groupId}  | 群聊。发送人取认证主体，群 ID 取 destination。按群类型校验并投递给真实成员 |
| /im/chat/read             | 已读；body sender/groupId选择私聊或群，reader取Principal                   |
| /im/chat/online、/offline | 认证用户上下线通知，不能相信body sender                                    |

订阅`/user/queue/messages`消息/通知，`/user/queue/receipts`发送与已读回执，`/user/queue/errors`错误，`/topic/online`在线广播。认证、租户及成员边界取实际后端，不沿用旧“任意用户无需权限”概述为跨租户承诺。握手身份来源与代理部署见WebSocketConfig。

客户端可在 `extraParams.clientMsgId` 提供本次发送的关联 ID。发送成功后，服务端在 `/user/queue/receipts` 返回带持久化 `msgId` 的 `R` 消息。发送失败时，`/user/queue/errors` 上的 `E` 消息带回 `clientMsgId` 与目标群 `groupId` 或私聊对方 `receiver`。客户端可据此更新对应的待确认消息。

## 消息与群模型

`ImMessage` 的 `msgType` 区分私聊 C、群聊 G、系统通知 S、错误 E、回执 R、上线 O、下线 F 和助手存储 A。普通消息有发送者、接收者或群组、发送与读取时间、内容类型和消息正文。`contentType` 描述正文格式，例如 text、markdown、json、image、file 或 url。服务端确定真实消息 ID 和发送人，`msgState` 用 U/R 表示未读/已读。助手存储 A 有单独的读取路径，详情见本页下文。[消息模型](../../../locode-platform-core/src/main/java/net/locode/platform/im/po/ImMessage.java)

ImGroup含groupId/topUnit/groupType/groupName/creator/createTime/groupNotice/isDeleted/lastUpdator/lastUpdateTime；groupType G普通/W工作组/U机构。ImGroupMember以groupId+userCode联合身份，成员角色/群昵称按当前PO和Manager核验。租户、所有者、成员角色来自服务端校验，不接受body自报资格。

群发按群类型从对应关系读取成员，校验发送者并为各成员生成消息记录和会话摘要。

| 群类型     | 群成员来源          | 关系维护                                        |
| ---------- | ------------------- | ----------------------------------------------- |
| 普通群 `G` | `f_im_group_member` | IM 群操作。群主 `O`、群管理员 `M`、普通成员 `U` |
| 工作组 `W` | `f_work_group`      | 项目工作组。项目群 ID 等于应用 ID               |
| 机构群 `U` | `f_user_unit`       | 机构直属成员。机构群 ID 等于机构编码            |

## REST

群组接口使用 `/im/group` 前缀。

| 方法及后缀                               | 参数与服务端行为                                                                                                                                                                             |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| POST 根路径                              | 创建普通群。请求含 `topUnit`、`groupName`、可选 `groupNotice` 和 `userCodes`。创建者取认证账号并自动成为群主，初始成员须是该租户的有效成员。群、初始成员、创建提示和会话摘要在同一事务内保存 |
| POST `/unit/{unitCode}/open`             | 请求含 `applicationId`。服务端读取有效应用的租户及 `appSetUp.im.unitAsImGroup`，校验操作者在目标机构的直属关系，按机构编码查找或创建 `U` 群并返回群信息。并发首次打开复用同一个群            |
| GET `/{groupId}`                         | 当前群成员读取群信息                                                                                                                                                                         |
| PUT `/{groupId}`                         | 普通群群主或管理员更新群名或公告，请求租户与群租户一致                                                                                                                                       |
| DELETE `/{groupId}`                      | 普通群群主解散群聊                                                                                                                                                                           |
| GET `/my` | 项目工作组（`W`）请求只传 `groupType=W`。按登录账号查 `F_WORK_GROUP` 成员关系，通过项目 ID 关联有效应用（`APP_STATUS=T`）和有效项目群，覆盖所有租户。普通群（`G`）和机构群（`U`）另传 `topUnit` 限定租户。 |
| GET `/search` | 按租户和群名称搜索。 |
| GET `/{groupId}/members`                 | 当前群成员按群类型读取群员                                                                                                                                                                   |
| POST `/{groupId}/members`                | 普通群的任何有效成员可邀请同租户有效用户。请求含 `userCode`，可选 `groupAlias`。受邀人以普通成员加入并建立会话摘要                                                                           |
| POST `/{groupId}/members/batch`          | 普通群群主或管理员以 `userCodes` 批量邀请。响应列出实际添加的成员                                                                                                                            |
| PUT `/{groupId}/members/{userCode}/role` | 群主或管理员可以把普通成员设为管理员。仅群主可以取消其他成员的管理员角色。请求 `roleCode` 为 `M` 或 `U`，群主角色受保护                                                                      |
| DELETE `/{groupId}/members/{userCode}`   | 普通群群主或管理员可移除其他成员，包括其他管理员。群主受保护                                                                                                                                 |
| POST `/{groupId}/leave`                  | 普通群成员主动退出。群主离开时优先交接给仍有效的管理员。仅剩群主时解散                                                                                                                       |

创建普通群时，服务端为所有初始成员持久化「某某创建了一个群聊」并建立会话摘要。创建提示以普通群消息投递给在线成员。Web 邀请多选调用单人邀请接口，并在请求前后读取成员列表，显示需要重试的人。工作组和机构群的成员关系由原业务关系维护。

消息`/im/message`：

| 路径/方法                  | 参数/结果                                                               |
| -------------------------- | ----------------------------------------------------------------------- |
| POST /registerDevice       | MsgPushDevice绑定当前用户推送设备                                       |
| GET /chat                  | otherUser与PageDesc，当前用户双向历史                                   |
| POST /chat/conversation    | otherUser，按用户账号将私聊加入当前用户的最近聊天                       |
| GET /group/{groupId}       | PageDesc，当前群成员历史                                                |
| POST /chat/read            | sender；标记当前reader的未读                                            |
| POST /group/{groupId}/read | 当前成员已读                                                            |
| GET /unread/count          | sender/groupId或总数；chatUnreadCount/groupUnreadCount/totalUnreadCount |
| GET /last                  | otherUser/groupId；lastChatMessage/lastGroupMessage                     |
| GET /conversations         | PageDesc，按认证账号分页读取私聊及群会话摘要，覆盖该账号各租户的会话    |

普通会话投影包含 `conversationType`（`C/G`）、`targetId`、`targetName`、`lastMsgContent`、`lastMsgTime`、`lastMsgType` 和 `unreadCount`。分页结果使用 `objList/pageDesc`。读取群详情或群消息仍校验当前成员身份。`GET /last` 按当前接收者读取群消息。REST 使用 `@WrapUpResponseBody` 的统一业务信封，调用方检查业务 `code`。

打开私聊时，服务端以认证账号和精确匹配的对方账号确定会话，可以联系其他租户的账号。重复打开沿用当前用户已有的会话摘要。真实消息在发送后进入双方的会话历史。

## 业务助手私人会话

AgentBubble 通过业务助手 Node 服务读写 Java 的 `/im/agent/conversations`。Java 从认证会话取得账号，从 `ApplicationInfo` 取得目标应用的租户并核验租户成员资格。列表作用域包含应用、租户和所有者，Node 为当前助手按 Profile 筛选。读取详情时，Java 依据本人的会话元数据重新核对应用归属。普通私聊和群聊按 C/G 查询，助手使用私人会话接口，写入时标记为已读，因此不会出现在普通 IM 聊天列表或增加其未读数。[Node 存储适配器](../../../locode-www/vendor/claude-lib/apps/web-api/src/runtimeConversation.ts) · [Java 范围校验及事务](../../../locode-platform-core/src/main/java/net/locode/platform/im/service/impl/ImAgentConversationManagerImpl.java)

| Java 接口 | 输入与结果 |
| --- | --- |
| `GET /im/agent/conversations` | 必填 `applicationId`，可选 `limit`（默认 21，范围 1–51）。下一页同时传上一条的 `cursorTime` 和 `sessionId`，请求参数名为 `beforeTime`、`beforeId`。按发送时间、会话 ID 降序返回摘要，含 `profileId`、`revision` 及有界的事项摘要 `work`。 |
| `GET /im/agent/conversations/{sessionId}` | 读取元数据，按分片序号恢复 `state.session` 与 `state.messages`，校验分片数量、顺序和同一修订号。 |
| `PUT /im/agent/conversations/{sessionId}` | 请求含 `applicationId`、`state`，更新时传上次保存的 `revision`。Java 校验字段和大小，填入可信身份，在同一事务更新元数据和全部分片，返回新修订号。 |
| `DELETE /im/agent/conversations/{sessionId}?revision=…` | 按本人身份和原修订号删除元数据与分片。旧修订号返回业务错误 409。 |

这些记录存入 `f_im_message`，`MSG_TYPE='A'`，发送者和接收者均为本人，初始标记为已读。一条 `CONTENT_TYPE='agent-session'` 记录保存会话 ID、标题、版本、分片数等摘要，其 `GROUP_ID` 是应用、租户、账号构成的范围键。多条 `CONTENT_TYPE='agent-part'` 以会话 ID 作为 `GROUP_ID`，`CONTENT` 保存序列化状态的文本片段，`EXTRA_PARAMS` 保存分片版本及序号。应通过会话接口恢复状态，底层分片数与用户看到的问答条数无对应关系。[会话控制器](../../../locode-platform-core/src/main/java/net/locode/platform/im/controller/ImAgentConversationController.java) · [存储与游标查询](../../../locode-platform-core/src/main/java/net/locode/platform/im/dao/ImAgentConversationDao.java)

新建的普通问答会话在服务端保留会话元数据和通用标题。新普通问答的正文与首问摘要保存在当前浏览器。后续提问可随请求携带本机最近的 `role/content` 文本用于理解上下文，最多 12 条、每条 2,000 个 UTF-16 码元、合计 12,000 个。工具执行、提交确认和权限校验均由服务端按正式契约处理。原先已经存入 IM 的历史正文仍随会话详情原样读取。[Node 正文与办理记录投影](../../../locode-www/vendor/claude-lib/apps/web-api/src/runtimeConversation.ts) · [本机保存与清理](../../platform/Description/browser-storage-isolation.md#运行态-agentbubble业务助手)

API 补参草稿、修订及办理回执保存在原会话，服务端也可保留实际签发的导航卡和有权来源引用。另一台设备上的同一用户在目标租户、应用和 Profile 中可打开原卡，核对最新状态，再明确提交。会话管理中的“清除本机文字”只处理当前浏览器，单独确认删除服务端会话时才调用上表的 DELETE。[事项与恢复](../../business-assistant/Description/contracts.md)

工作区页面查询把动作提议保存在原会话消息的 `navigation[].pageAction`。完成时，Node 按会话修订号更新同一条导航卡，`receipt` 记录状态（`success`、`partial`、`failed` 或 `stale`）、完成时间及可选的来源 API 标识。完整业务响应和本次可展示的查询值只在实时交互中使用。刷新后可查看历史卡片及回执，获取当前数值需要重新发起受权查询。[工作区页面查询](../../business-assistant/Description/contracts.md#工作区页面查询) · [页面动作与回执结构](../../../locode-www/vendor/claude-lib/apps/web-api/src/runtimePageActions.ts)

业务助手 Node 服务处理 Profile、运行策略、未结束操作及表单版本等交互条件。浏览器里的未发送文字、导航参数编辑和模型偏好分别按运行端规则保存。IDE 里的 ShenBi Max/Mini 开发对话使用浏览器项目数据库恢复。[业务助手事项与恢复](../../business-assistant/Description/contracts.md) · [浏览器隔离与寿命](../../platform/Description/browser-storage-isolation.md) · [IDE 开发会话的保存与恢复](../../shenbi/Description/contracts.md#ide-开发会话的保存与恢复)
