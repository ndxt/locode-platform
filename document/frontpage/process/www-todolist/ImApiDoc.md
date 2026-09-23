# IM 即时通讯接口文档

> 2026-09-22 前端入口更新：旧 `apps/im`（5180）源码已删除；现有前端使用 applications、编辑器 IM 插件和共享 `packages/im`。本文保留后端接口参考，其中旧门户及 Flutter Bridge 接入示例仅供历史参考。本次清理未变更后台 REST API、WebSocket 协议或聊天数据。

> 版本：1.1 | 更新日期：2026-04-15 | 供前端集成使用

---

## 1. 概述

IM 模块提供基于 WebSocket（STOMP over SockJS）的实时通讯能力，以及基于 HTTP 的群组管理和消息查询 REST API。

**设计约束**
- 不需要注册好友，同一租户（`topUnit`）下的用户可直接发起聊天
- 不涉及权限和好友可见性，任意用户之间均可通信
- 群聊消息为每位群成员单独存储一条记录，支持独立的已读状态跟踪

**技术栈**
- 传输层：SockJS（自动降级到 HTTP 长轮询）
- 协议层：STOMP 1.2
- 服务端框架：Spring WebSocket + Spring Messaging
- 离线推送：阿里云移动推送（针对 Android/iOS App，WebSocket 断开时使用）

**基础路径**
- WebSocket 握手端点：`/ws`
- REST API 基础路径：`/im`

---

## 2. WebSocket 接口

### 2.1 建立连接

```typescript
import SockJS from 'sockjs-client';
import { Client } from '@stomp/stompjs';

const client = new Client({
  webSocketFactory: () => new SockJS('/ws'),
  connectHeaders: {
    // 如果服务端通过 HTTP Session 认证，此处可留空
    // 如果需要 token 认证，在此传入
  },
  onConnect: () => {
    console.log('WebSocket 连接成功');
    // 连接成功后订阅频道
  },
  onDisconnect: () => {
    console.log('WebSocket 连接断开');
  },
});

client.activate();
```

### 2.2 订阅频道

连接成功后，客户端需要订阅以下频道接收消息：

| 频道地址 | 说明 | 消息类型 |
|---|---|---|
| `/user/queue/messages` | 接收私聊消息、群聊消息、系统通知 | `ImMessage` |
| `/user/queue/receipts` | 接收已读回执 | `ImMessage`（msgType=R） |
| `/user/queue/errors` | 接收错误通知 | `ImMessage`（msgType=E） |
| `/topic/online` | 接收用户上线/下线广播 | `ImMessage`（msgType=O/F） |

```typescript
// 订阅私聊和群聊消息
client.subscribe('/user/queue/messages', (frame) => {
  const message: ImMessage = JSON.parse(frame.body);
  handleIncomingMessage(message);
});

// 订阅已读回执
client.subscribe('/user/queue/receipts', (frame) => {
  const receipt: ImMessage = JSON.parse(frame.body);
  handleReadReceipt(receipt);
});

// 订阅在线状态广播
client.subscribe('/topic/online', (frame) => {
  const status: ImMessage = JSON.parse(frame.body);
  handleOnlineStatus(status);
});
```

### 2.3 发送消息

所有客户端发送的消息目标地址均以 `/im` 为前缀（对应服务端 `@MessageMapping` 注解路径）。

#### 2.3.1 发送私聊消息

**目标地址**：`/im/chat/send/{receiver}`

```typescript
client.publish({
  destination: `/im/chat/send/${receiverUserCode}`,
  body: JSON.stringify({
    msgType: 'C',
    contentType: 'text',
    content: '你好！',
    // sender 由服务端从认证信息中获取，无需客户端填写
  }),
});
```

#### 2.3.2 发送群聊消息

**目标地址**：`/im/chat/group/{groupId}`

```typescript
client.publish({
  destination: `/im/chat/group/${groupId}`,
  body: JSON.stringify({
    msgType: 'G',
    contentType: 'text',
    content: '大家好！',
  }),
});
```

#### 2.3.3 标记消息已读（WebSocket 方式）

**目标地址**：`/im/chat/read`

```typescript
// 标记私聊消息已读
client.publish({
  destination: '/im/chat/read',
  body: JSON.stringify({
    sender: 'otherUserCode',   // 对方的 userCode（消息发送方）
    groupId: null,             // 私聊时为 null
  }),
});

// 标记群聊消息已读
client.publish({
  destination: '/im/chat/read',
  body: JSON.stringify({
    sender: null,
    groupId: 'groupId123',
  }),
});
```

> **注意**：也可使用 REST API 标记已读，见第 4 节。

#### 2.3.4 上线通知

**目标地址**：`/im/chat/online`

连接成功后发送，广播给所有订阅 `/topic/online` 的用户。

```typescript
client.publish({
  destination: '/im/chat/online',
  body: JSON.stringify({ msgType: 'O' }),
});
```

#### 2.3.5 下线通知

**目标地址**：`/im/chat/offline`

断开连接前发送。

```typescript
client.publish({
  destination: '/im/chat/offline',
  body: JSON.stringify({ msgType: 'F' }),
});
```

---

## 3. 消息格式说明

### 3.1 ImMessage 完整字段

```typescript
interface ImMessage {
  msgId?: string;        // 消息ID（UUID22，服务端生成）
  msgType: string;       // 消息类型，见 3.2
  groupId?: string;      // 群ID（群聊时必填，私聊时为空）
  sender?: string;       // 发送人 userCode
  senderName?: string;   // 发送人名称（显示用）
  receiver?: string;     // 接收人 userCode（私聊时必填）
  sendTime?: string;     // 发送时间（ISO 8601）
  msgState?: string;     // 阅读状态：U=未读，R=已读
  readTime?: string;     // 阅读时间
  contentType?: string;  // 内容类型，见 3.3
  content?: string;      // 消息内容
  extraParams?: string;  // 扩展参数（JSON 字符串，系统通知时使用）
}
```

### 3.2 消息类型枚举（msgType）

| 值 | 含义 | 说明 |
|---|---|---|
| `C` | 私聊消息 | Chat，点对点消息 |
| `G` | 群聊消息 | Group，群组消息 |
| `S` | 系统通知 | System，由系统推送 |
| `E` | 错误消息 | Error，操作失败通知 |
| `R` | 已读回执 | Receipt，消息已读通知 |
| `O` | 用户上线 | Online |
| `F` | 用户下线 | Offline（Farewell） |

### 3.3 内容类型枚举（contentType）

| 值 | 含义 |
|---|---|
| `text` | 纯文本 |
| `markdown` | Markdown 文本（前端自行渲染，后端透传） |
| `json` | JSON 数据 |
| `html` | HTML 富文本 |
| `form` | 表单消息（前端自行渲染，后端透传） |
| `image` | 图片（content 为图片 URL 或 Base64） |
| `file` | 文件（content 为文件 URL） |
| `video` | 视频 |
| `audio` | 音频 |

### 3.4 各类型消息示例

**私聊文本消息（接收方收到）**
```json
{
  "msgId": "A1B2C3D4E5F6G7H8I9J0K1",
  "msgType": "C",
  "sender": "user001",
  "senderName": "张三",
  "receiver": "user002",
  "sendTime": "2026-04-13T10:30:00.000+08:00",
  "msgState": "U",
  "contentType": "text",
  "content": "你好！"
}
```

**群聊消息（群成员收到）**
```json
{
  "msgId": "B2C3D4E5F6G7H8I9J0K1L2",
  "msgType": "G",
  "groupId": "GRP001",
  "sender": "user001",
  "senderName": "张三",
  "receiver": "user002",
  "sendTime": "2026-04-13T10:31:00.000+08:00",
  "msgState": "U",
  "contentType": "text",
  "content": "大家好！"
}
```

**系统通知**
```json
{
  "msgId": "C3D4E5F6G7H8I9J0K1L2M3",
  "msgType": "S",
  "sender": "system",
  "senderName": "系统通知",
  "receiver": "user002",
  "sendTime": "2026-04-13T10:32:00.000+08:00",
  "msgState": "U",
  "contentType": "text",
  "content": "您有一条新的审批任务",
  "extraParams": "{\"moduleId\":\"workflow\",\"optMethod\":\"approve\",\"optTag\":\"TASK001\"}"
}
```

**用户上线广播**
```json
{
  "msgType": "O",
  "sender": "user001",
  "content": "用户上线",
  "sendTime": "2026-04-13T10:33:00.000+08:00"
}
```

---

## 4. REST API 接口

所有 REST 接口需要登录认证（通过 Session Cookie 或 Token）。

### 4.1 群组管理（/im/group）

#### 创建群组

```
POST /im/group
```

**请求体**
```json
{
  "groupName": "项目讨论群",
  "topUnit": "租户ID",
  "groupNotice": "群公告内容（可选）"
}
```

**响应**：返回创建的 `ImGroup` 对象。

---

#### 更新群组信息

```
PUT /im/group/{groupId}
```

仅群主（owner）可操作。

**请求体**
```json
{
  "groupName": "新群名",
  "groupNotice": "新公告"
}
```

---

#### 删除群组

```
DELETE /im/group/{groupId}
```

---

#### 获取群组信息

```
GET /im/group/{groupId}
```

需要是群成员。

**响应**：返回 `ImGroup` 对象。

---

#### 获取我加入的群组列表

```
GET /im/group/my?topUnit={topUnit}&pageSize={pageSize}&currentPage={currentPage}
```

**查询参数**

| 参数 | 必填 | 说明 |
|---|---|---|
| topUnit | 是 | 租户ID |
| pageSize | 否 | 每页条数，默认 15 |
| currentPage | 否 | 当前页码，默认 1 |

**响应**：分页结果，包含 `ImGroup` 列表。

---

#### 搜索群组

```
GET /im/group/search?topUnit={topUnit}&groupName={groupName}&pageSize={pageSize}&currentPage={currentPage}
```

---

#### 添加群成员（单个）

```
POST /im/group/{groupId}/members
```

需要是群成员才能邀请他人。

**请求体**
```json
{
  "userCode": "被邀请用户的 userCode",
  "groupAlias": "该用户在群中的昵称（可选）"
}
```

---

#### 批量添加群成员

```
POST /im/group/{groupId}/members/batch
```

需要是群主（owner/master）。

**请求体**
```json
{
  "userCodes": ["user001", "user002", "user003"]
}
```

---

#### 移除群成员

```
DELETE /im/group/{groupId}/members/{userCode}
```

---

#### 退出群组

```
POST /im/group/{groupId}/leave
```

---

#### 获取群成员列表

```
GET /im/group/{groupId}/members?pageSize={pageSize}&currentPage={currentPage}
```

需要是群成员。

**响应**：分页结果，包含 `ImGroupMember` 列表。

---

### 4.2 消息管理（/im/message）

#### 注册推送设备

```
POST /im/message/registerDevice
```

**请求体**：`MsgPushDevice` 对象（设备 token 等信息）。

---

#### 获取私聊消息列表

```
GET /im/message/chat?otherUser={userCode}&pageSize={pageSize}&currentPage={currentPage}
```

获取当前用户与 `otherUser` 之间的历史消息，按时间倒序。

---

#### 获取群聊消息列表

```
GET /im/message/group/{groupId}?pageSize={pageSize}&currentPage={currentPage}
```

需要是群成员。

---

#### 标记私聊消息为已读（REST 方式）

```
POST /im/message/chat/read
```

**请求体**
```json
{
  "sender": "对方的 userCode"
}
```

将当前用户收到的来自 `sender` 的所有未读消息标记为已读。

---

#### 标记群聊消息为已读（REST 方式）

```
POST /im/message/group/{groupId}/read
```

将当前用户在该群的所有未读消息标记为已读。

---

#### 获取未读消息统计

```
GET /im/message/unread/count
```

**查询参数**（三选一或不传）

| 参数 | 说明 |
|---|---|
| sender | 获取与指定用户的未读数，返回 `chatUnreadCount` |
| groupId | 获取指定群的未读数，返回 `groupUnreadCount` |
| （不传） | 获取全部未读总数，返回 `totalUnreadCount` |

**响应示例**
```json
{ "chatUnreadCount": 3 }
// 或
{ "groupUnreadCount": 10 }
// 或
{ "totalUnreadCount": 13 }
```

---

#### 获取最后一条消息

```
GET /im/message/last?otherUser={userCode}&groupId={groupId}
```

`otherUser` 和 `groupId` 可同时传，分别返回对应的最后一条消息。

**响应示例**
```json
{
  "lastChatMessage": { ... },
  "lastGroupMessage": { ... }
}
```

---

#### 获取会话列表

```
GET /im/message/conversations?pageSize={pageSize}&currentPage={currentPage}
```

获取当前用户的所有会话（私聊 + 群聊），按最后消息时间倒序排列。每条会话包含对方信息、最后一条消息预览和未读数。

**查询参数**

| 参数 | 必填 | 说明 |
|---|---|---|
| pageSize | 否 | 每页条数，默认 15 |
| currentPage | 否 | 当前页码，默认 1 |

**响应示例**
```json
{
  "objList": [
    {
      "conversationType": "C",
      "targetId": "user002",
      "targetName": "张三",
      "lastMsgContent": "你好！",
      "lastMsgTime": "2026-04-15T10:30:00.000+08:00",
      "lastMsgType": "text",
      "unreadCount": 3
    },
    {
      "conversationType": "G",
      "targetId": "GRP001",
      "targetName": "项目讨论群",
      "lastMsgContent": "大家好！",
      "lastMsgTime": "2026-04-15T10:28:00.000+08:00",
      "lastMsgType": "text",
      "unreadCount": 0
    }
  ],
  "pageDesc": { "pageSize": 15, "currentPage": 1, "totalRows": 5 }
}
```

**字段说明**

| 字段 | 类型 | 说明 |
|---|---|---|
| conversationType | string | 会话类型：C=私聊，G=群聊 |
| targetId | string | 对方 userCode（私聊）或 groupId（群聊） |
| targetName | string | 对方用户名（私聊）或群名称（群聊） |
| lastMsgContent | string | 最后一条消息内容 |
| lastMsgTime | string | 最后一条消息时间（ISO 8601） |
| lastMsgType | string | 最后一条消息的 contentType |
| unreadCount | number | 该会话的未读消息数 |

---

## 5. 统一响应格式

所有 REST 接口使用 `@WrapUpResponseBody` 统一包装响应：

```json
{
  "code": 200,
  "message": "OK",
  "data": { ... }
}
```

分页接口响应格式：

```json
{
  "code": 200,
  "data": {
    "objList": [ ... ],
    "pageDesc": {
      "pageSize": 15,
      "currentPage": 1,
      "totalRows": 100
    }
  }
}
```

---

## 6. 数据模型

### ImGroup（群组）

| 字段 | 类型 | 说明 |
|---|---|---|
| groupId | string | 群ID（UUID22） |
| topUnit | string | 所属租户 |
| groupType | string | 群类型：G=普通群，W=工作组群，U=组织架构群 |
| groupName | string | 群名称 |
| creator | string | 创建人 userCode |
| createTime | Date | 创建时间 |
| groupNotice | string | 群公告/描述 |
| isDeleted | boolean | 是否已删除 |
| lastUpdator | string | 最后修改人 |
| lastUpdateTime | Date | 最后修改时间 |

### ImGroupMember（群成员）

| 字段 | 类型 | 说明 |
|---|---|---|
| groupId | string | 群ID（联合主键） |
| userCode | string | 用户 userCode（联合主键） |
| groupMemo | string | 用户对群的备注 |
| roleCode | string | 角色：O=群主，M=管理员，U=普通成员 |
| groupAlias | string | 用户在群中的昵称 |
| joinTime | Date | 加入时间 |
| lastReadTime | Date | 最后阅读时间 |

---

## 7. 前端集成完整示例（TypeScript）

```typescript
import SockJS from 'sockjs-client';
import { Client, IMessage } from '@stomp/stompjs';

interface ImMessage {
  msgId?: string;
  msgType: string;
  groupId?: string;
  sender?: string;
  senderName?: string;
  receiver?: string;
  sendTime?: string;
  msgState?: string;
  readTime?: string;
  contentType?: string;
  content?: string;
  extraParams?: string;
}

class ImClient {
  private client: Client;

  constructor(private baseUrl: string) {
    this.client = new Client({
      webSocketFactory: () => new SockJS(`${baseUrl}/ws`),
      reconnectDelay: 5000,
      onConnect: this.onConnected.bind(this),
      onDisconnect: this.onDisconnected.bind(this),
      onStompError: (frame) => {
        console.error('STOMP error:', frame);
      },
    });
  }

  connect() {
    this.client.activate();
  }

  disconnect() {
    this.sendOffline();
    this.client.deactivate();
  }

  private onConnected() {
    // 订阅私聊/群聊消息
    this.client.subscribe('/user/queue/messages', this.handleMessage.bind(this));
    // 订阅已读回执
    this.client.subscribe('/user/queue/receipts', this.handleReceipt.bind(this));
    // 订阅在线状态
    this.client.subscribe('/topic/online', this.handleOnlineStatus.bind(this));
    // 发送上线通知
    this.sendOnline();
  }

  private onDisconnected() {
    console.log('IM 连接断开');
  }

  private handleMessage(frame: IMessage) {
    const msg: ImMessage = JSON.parse(frame.body);
    console.log('收到消息:', msg);
    // 根据 msgType 分发处理
    switch (msg.msgType) {
      case 'C': /* 私聊消息 */ break;
      case 'G': /* 群聊消息 */ break;
      case 'S': /* 系统通知 */ break;
    }
  }

  private handleReceipt(frame: IMessage) {
    const receipt: ImMessage = JSON.parse(frame.body);
    console.log('已读回执:', receipt);
  }

  private handleOnlineStatus(frame: IMessage) {
    const status: ImMessage = JSON.parse(frame.body);
    console.log(`用户 ${status.sender} ${status.msgType === 'O' ? '上线' : '下线'}`);
  }

  sendChatMessage(receiver: string, content: string, contentType = 'text') {
    this.client.publish({
      destination: `/im/chat/send/${receiver}`,
      body: JSON.stringify({ msgType: 'C', contentType, content }),
    });
  }

  sendGroupMessage(groupId: string, content: string, contentType = 'text') {
    this.client.publish({
      destination: `/im/chat/group/${groupId}`,
      body: JSON.stringify({ msgType: 'G', contentType, content }),
    });
  }

  markChatRead(senderUserCode: string) {
    this.client.publish({
      destination: '/im/chat/read',
      body: JSON.stringify({ sender: senderUserCode }),
    });
  }

  markGroupRead(groupId: string) {
    this.client.publish({
      destination: '/im/chat/read',
      body: JSON.stringify({ groupId }),
    });
  }

  private sendOnline() {
    this.client.publish({
      destination: '/im/chat/online',
      body: JSON.stringify({ msgType: 'O' }),
    });
  }

  private sendOffline() {
    this.client.publish({
      destination: '/im/chat/offline',
      body: JSON.stringify({ msgType: 'F' }),
    });
  }
}

export default ImClient;
```

---

## 8. 注意事项

### 8.1 身份认证（已修复）

~~当 WebSocket 连接的 `principal` 为 null 时，服务端会使用消息体中的 `sender` 字段作为发送者身份，允许客户端伪造发送者。~~

**已修复**：`principal == null` 时服务端直接拒绝处理，不再降级使用客户端传入的 `sender`。

**前端须知**：WebSocket 连接必须携带有效的认证信息（Session Cookie），否则所有消息将被静默丢弃。消息体中无需填写 `sender` 字段，服务端从认证信息中自动获取。

### 8.2 群消息推送方式（有意设计）

群聊消息通过逐个推送到 `/user/{userCode}/queue/messages` 实现，而非广播到 `/topic/group/{groupId}`。这是有意为之的设计，目的是为每位群成员保存独立的消息记录，支持已读状态跟踪。

**前端须知**：不需要订阅 `/topic/group/{groupId}`，统一订阅 `/user/queue/messages` 即可收到私聊和群聊消息。

### 8.3 错误通知（已完善）

~~`/user/queue/errors` 频道当前未推送任何错误消息，操作失败时客户端无法通过 WebSocket 感知。~~

**已完善**：以下情况均会推送错误消息到 `/user/queue/errors`：
- 发送私聊消息时 sender 或 receiver 为空
- 发送群聊消息时 sender 或 groupId 为空
- 发送群聊消息时用户不是群成员
- 服务端处理消息时发生异常

**前端订阅示例**：
```typescript
client.subscribe('/user/queue/errors', (frame) => {
  const err: ImMessage = JSON.parse(frame.body);
  // err.msgType === 'E'，err.content 为错误描述
  console.error('IM 操作失败:', err.content);
});
```

### 8.4 断线下线广播（已修复）

~~服务端未监听 `SessionDisconnectEvent`，用户异常断线（如网络中断）不会自动广播下线通知。~~

**已修复**：服务端现在通过 `WebSocketEventListener` 监听 `SessionDisconnectEvent`，用户异常断线时也会自动广播 `msgType=F` 的下线消息到 `/topic/online`。

主动下线（调用 `/im/chat/offline`）和被动断线均会触发下线广播。

### 8.5 已读接口的 sender 字段语义

`/im/chat/read` 接口（WebSocket 和 REST 两种方式）中，`sender` 字段的含义是**消息的原始发送方（对方的 userCode）**，而非当前操作用户。当前用户（reader）由服务端从认证信息中自动获取。

| 字段 | 含义 | 填写方 |
|---|---|---|
| `sender` | 对方的 userCode（消息来源方） | 客户端填写 |
| `groupId` | 群ID（标记群消息已读时填写） | 客户端填写 |
| reader（内部） | 当前登录用户 userCode | 服务端从认证信息获取 |

私聊已读：填 `sender`（对方 userCode），`groupId` 为 null。
群聊已读：填 `groupId`，`sender` 为 null。

### 8.6 Principal 与 userCode 的映射关系（重要）

**后端实现**：`SessionDataUtils.setSessionUser()` 在登录时将 Session 的 `PRINCIPAL_NAME_INDEX_NAME` 设置为用户的某个标识字段，Spring Security 用此字段构建 WebSocket 的 `Principal`。`ImWebSocketController` 通过 `principal.getName()` 获取发送者身份，并将其作为 `userCode` 使用。

**要求**：`PRINCIPAL_NAME_INDEX_NAME` 必须设置为 `userInfo.getUserCode()`，而非 `userInfo.getLoginName()`，否则 IM 系统中的发送者/接收者身份将错误。

```java
// SessionDataUtils.java — 正确写法
request.getSession().setAttribute(
    FindByIndexNameSessionRepository.PRINCIPAL_NAME_INDEX_NAME,
    userInfo.getUserCode());  // ← 必须是 userCode，不能是 loginName
```

### 8.7 前端认证信息来源与 WebSocket token 传递

**认证信息存储**：`base_vue` 登录成功后，将以下信息存入 `localStorage['locode2_store']`：

| 字段 | 说明 |
|---|---|
| `accessToken` | Session ID，等同于 `x-auth-token` 响应头的值 |
| `userInfo.userCode` | 当前用户的 userCode |
| `userInfo.loginName` | 当前用户的登录名 |

读取方式：
```typescript
const store = JSON.parse(localStorage.getItem('locode2_store') ?? '{}')
const token: string = store.accessToken
const userCode: string = store.userInfo?.userCode
```

**WebSocket 连接携带 token**：SockJS 握手是 HTTP 请求，不支持自定义 Header，但后端 `SmartHttpSessionResolver` 支持通过 URL 参数 `accessToken` 解析 Session。前端应将 token 附加到 SockJS 连接 URL：

```typescript
const wsUrl = token
  ? `/apis/im/ws?accessToken=${encodeURIComponent(token)}`
  : `/apis/im/ws`;
new SockJS(wsUrl)
```

**认证信息读取优先级**（IM 应用）：
1. `localStorage['locode2_store']`（与 base_vue 同源时自动可用，无需额外操作）
2. URL 参数 `?token=&userCode=`（Flutter WebView 场景，由宿主 App 拼接）
3. `window.__FLUTTER_BRIDGE__.setAuth(token, userCode)`（Flutter 主动注入）

