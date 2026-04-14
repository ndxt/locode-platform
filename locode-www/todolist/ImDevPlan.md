# IM 即时通讯前端研发方案

> 版本：2.0 | 日期：2026-04-14

---

## 1. 背景与目标

基于已有的 IM 后端 API（WebSocket STOMP + REST），开发一套 Web H5 即时通讯前端，满足：

- **PC 浏览器**：嵌入低代码平台管理后台（admin）
- **移动端**：Flutter 通过 WebView 内嵌，JavascriptChannel 传递 token/userCode
- **消息类型丰富**：text / markdown / image / file / audio / video / form（表单）/ html 多种渲染
- **表单消息**：可填写提交 + 只读展示两种模式

---

## 2. 技术选型

| 维度 | 选型 | 理由 |
|---|---|---|
| 框架 | React 19 + TypeScript | 与 preview 应用对齐，最大化复用 |
| 构建 | Vite 6 | 与 preview 一致 |
| 样式 | Tailwind CSS 4 | 与 preview 一致，移动端适配方便 |
| UI 组件 | Ant Design 6 | 与 preview 一致 |
| 状态管理 | Zustand | 轻量，适合会话列表/未读数全局状态 |
| WebSocket | @stomp/stompjs + sockjs-client | 后端指定协议 |
| Markdown 渲染 | react-markdown + remark-gfm | 轻量，支持 GFM |
| 音频播放 | 原生 `<audio>` | 无需额外依赖 |
| 视频播放 | 原生 `<video>` | 无需额外依赖 |
| 表单渲染 | 自研 JSON Schema 渲染器 | 对接平台 DDE 表单结构 |
| XSS 防护 | DOMPurify | html 类型消息过滤 |
| 虚拟滚动 | @tanstack/react-virtual | 消息列表性能保障 |
| 共享依赖 | @locode/api-client、@locode/ui | workspace 内部包 |

---

## 3. 应用目录结构

应用路径：`locode-www/apps/im/`，包名：`@locode/im`

```
apps/im/
├── src/
│   ├── api/           # REST API 封装（/im/message、/im/group）
│   ├── ws/            # WebSocket STOMP 客户端
│   ├── store/         # Zustand 全局状态（会话列表、未读数、在线状态）
│   ├── components/    # 通用组件（MessageBubble、MessageInput、MessageList）
│   ├── renderers/     # 消息内容渲染器（text/markdown/image/file/audio/video/form/html）
│   ├── pages/
│   │   ├── ConversationList/   # 会话列表
│   │   ├── ChatWindow/         # 聊天窗口
│   │   └── GroupManage/        # 群组管理
│   ├── hooks/         # useImClient、useMessages
│   ├── types/         # im.ts 类型定义
│   ├── App.tsx
│   └── main.tsx
├── index.html
├── vite.config.ts
├── tsconfig.json
└── package.json
```

---

## 4. 核心模块设计

### 4.1 类型定义（types/im.ts）

```typescript
export interface ImMessage {
  msgId?: string;
  msgType: 'C' | 'G' | 'S' | 'E' | 'R' | 'O' | 'F';
  groupId?: string;
  sender?: string;
  senderName?: string;
  receiver?: string;
  sendTime?: string;
  msgState?: 'U' | 'R';
  readTime?: string;
  contentType?: 'text' | 'json' | 'html' | 'image' | 'file' | 'video' | 'audio' | 'markdown' | 'form';
  content?: string;
  extraParams?: string;
}

export interface ImGroup {
  groupId: string;
  topUnit: string;
  groupType: 'G' | 'W' | 'U';
  groupName: string;
  creator: string;
  createTime: string;
  groupNotice?: string;
}

export interface ImGroupMember {
  groupId: string;
  userCode: string;
  groupMemo?: string;
  roleCode: 'O' | 'M' | 'U';
  groupAlias?: string;
  joinTime: string;
  lastReadTime?: string;
}

// 会话（私聊或群聊的统一抽象）
export interface Conversation {
  id: string;                  // 私聊：对方 userCode；群聊：groupId
  type: 'chat' | 'group';
  name: string;
  avatar?: string;
  lastMessage?: ImMessage;
  unreadCount: number;
  updatedAt: string;
}
```

### 4.2 WebSocket 客户端（ws/imClient.ts）

封装 STOMP 客户端，对外暴露事件回调接口：

```typescript
export interface ImClientOptions {
  baseUrl: string;
  onMessage: (msg: ImMessage) => void;
  onReceipt: (msg: ImMessage) => void;
  onOnlineStatus: (msg: ImMessage) => void;
  onError: (msg: ImMessage) => void;
  onConnect?: () => void;
  onDisconnect?: () => void;
}

export class ImClient {
  connect(): void
  disconnect(): void
  sendChat(receiver: string, content: string, contentType?: string): void
  sendGroup(groupId: string, content: string, contentType?: string): void
  markChatRead(senderUserCode: string): void
  markGroupRead(groupId: string): void
}
```

**重连策略**：`reconnectDelay: 5000`，最大重试 10 次，超出后提示用户手动刷新。

### 4.3 Zustand 状态（store/imStore.ts）

```typescript
interface ImStore {
  conversations: Conversation[];
  activeConversationId: string | null;
  messages: Record<string, ImMessage[]>;
  onlineUsers: Set<string>;
  totalUnread: number;

  setActiveConversation(id: string): void;
  receiveMessage(msg: ImMessage): void;
  receiveReceipt(msg: ImMessage): void;
  markRead(conversationId: string): void;
  updateOnlineStatus(userCode: string, online: boolean): void;
  prependMessages(conversationId: string, msgs: ImMessage[]): void;
}
```

### 4.4 消息渲染器（renderers/）

每种 `contentType` 对应一个独立渲染组件，统一接口：

```typescript
interface RendererProps {
  content: string;
  isSelf: boolean;
}
```

| contentType | 渲染组件 | 说明 |
|---|---|---|
| `text` | TextRenderer | 纯文本，支持 URL 自动链接 |
| `markdown` | MarkdownRenderer | react-markdown + remark-gfm |
| `image` | ImageRenderer | `<img>` + 点击放大预览 |
| `file` | FileRenderer | 文件图标 + 文件名 + 下载链接 |
| `audio` | AudioRenderer | 原生 `<audio controls>` |
| `video` | VideoRenderer | 原生 `<video controls>` |
| `form` | FormRenderer | JSON Schema 表单，支持填写/只读两种模式 |
| `html` | HtmlRenderer | DOMPurify 过滤后 dangerouslySetInnerHTML |

### 4.5 表单消息（FormRenderer）

`content` 字段存储 JSON 字符串，结构：

```typescript
interface FormMessageContent {
  formId: string;
  title: string;
  fields: FormField[];
  submitUrl?: string;
  readonly?: boolean;
  values?: Record<string, unknown>;
}

interface FormField {
  key: string;
  label: string;
  type: 'text' | 'number' | 'select' | 'date' | 'textarea' | 'checkbox';
  required?: boolean;
  options?: { label: string; value: string }[];
  placeholder?: string;
}
```

渲染逻辑：
- `readonly=false`：渲染 Ant Design Form，提交后调用 `submitUrl`，成功后本地切换为只读
- `readonly=true`：渲染只读 Descriptions 组件展示已填值

---

## 5. 分步开发计划

> 每一步都能独立运行和验证，不依赖后续步骤。

---

### Step 1：基础骨架 + 文本聊天（约 5 天）

**目标**：应用能跑起来，两个用户可以互发文本消息。

#### 交付物

- `apps/im` 项目骨架（Vite + React + TS + Tailwind + Antd + Zustand）
- `types/im.ts`：完整类型定义
- `ws/imClient.ts`：STOMP 连接、订阅 `/user/queue/messages`、发送上线通知
- `store/imStore.ts`：基础 store（activeConversation、messages）
- `pages/ChatWindow/`：单一聊天窗口（无会话列表，直接指定对方 userCode）
- `components/MessageBubble/`：纯文本气泡（左/右对齐）
- `components/MessageInput/`：文本输入框 + 发送按钮
- Flutter 桥接：`window.__FLUTTER_BRIDGE__.setAuth()` 接口预留

#### 任务清单

- [ ] 创建 `apps/im`，配置 Vite + TypeScript + Tailwind CSS 4 + Ant Design 6
- [ ] 定义 `types/im.ts` 完整类型
- [ ] 实现 `ws/imClient.ts`：STOMP 连接、断线重连（最多 10 次）
- [ ] 实现基础 `store/imStore.ts`
- [ ] 实现 `components/MessageBubble/`：左/右气泡，仅支持 text
- [ ] 实现 `components/MessageInput/`：文本输入 + 发送
- [ ] 实现 `pages/ChatWindow/`：直接指定 userCode，无会话列表
- [ ] `main.tsx` 预留 `window.__FLUTTER_BRIDGE__.setAuth()` 接口
- [ ] 配置 Vite 代理 `/apis` → 后端

#### 验收标准

打开页面，输入对方 userCode，能实时收发文本消息，断线后自动重连。

---

### Step 2：会话管理 + 历史消息 + 已读状态（约 4 天）

**目标**：完整的私聊体验，有会话列表，有历史消息，有已读状态。

#### 交付物

- `api/imApi.ts`：getChatMessages、markChatRead、getUnreadCount、getLastMessage
- `pages/ConversationList/`：私聊会话列表（未读数红点、最后一条消息预览）
- 历史消息分页加载（滚动到顶部触发，每页 20 条）
- 进入会话自动标记已读（WebSocket + REST 双路）
- 在线状态展示（订阅 `/topic/online`）
- Zustand store 完善：conversations、unreadCount、onlineUsers

#### 任务清单

- [ ] 实现 `api/imApi.ts`（私聊相关接口）
- [ ] 实现 `pages/ConversationList/`：按 updatedAt 倒序，未读数红点
- [ ] 路由配置：会话列表 ↔ 聊天窗口
- [ ] 历史消息分页：滚动到顶部触发加载，保持滚动位置
- [ ] 进入会话自动调用 markRead（REST + WebSocket 双路）
- [ ] 订阅 `/topic/online`，展示在线状态
- [ ] 应用启动时调用 `GET /im/message/unread/count` 初始化未读数
- [ ] store 完善：conversations、unreadCount、onlineUsers

#### 验收标准

会话列表正确显示未读数，进入会话后未读清零，历史消息可上拉加载，在线用户有状态标识。

---

### Step 3：群组功能（约 3 天）

**目标**：群组聊天完整可用。

#### 交付物

- `api/imApi.ts` 补充群组 API（createGroup、getMyGroups、addMember 等）
- `pages/GroupManage/`：群信息、成员列表、邀请/移除/退出
- 会话列表支持群聊（私聊 + 群聊混合排列）
- 群聊消息收发（统一走 `/user/queue/messages`，msgType=G）
- 群未读数统计

#### 任务清单

- [ ] `api/imApi.ts` 补充群组接口：createGroup、updateGroup、deleteGroup、getMyGroups、searchGroups
- [ ] `api/imApi.ts` 补充成员接口：addMember、batchAddMembers、removeMember、leaveGroup、getMembers
- [ ] `pages/GroupManage/`：群信息编辑（群主）、成员列表、邀请/移除/退出
- [ ] 会话列表混合展示私聊和群聊
- [ ] 群聊消息收发（msgType=G，groupId 路由）
- [ ] 群未读数统计与清零

#### 验收标准

能创建群、邀请成员、群内收发消息、群未读数正确显示和清零。

---

### Step 4：富媒体消息（约 4 天）

**目标**：所有消息类型正确渲染，表单可填写提交，HTML 消息无 XSS 风险。

#### 交付物

- `renderers/ImageRenderer.tsx`：图片 + 点击放大（Ant Design Image 组件）
- `renderers/FileRenderer.tsx`：文件图标 + 文件名 + 下载
- `renderers/AudioRenderer.tsx`：原生 `<audio controls>`
- `renderers/VideoRenderer.tsx`：原生 `<video controls>`
- `renderers/MarkdownRenderer.tsx`：react-markdown + remark-gfm
- `renderers/FormRenderer.tsx`：JSON Schema 表单（填写/只读两种模式）
- `renderers/HtmlRenderer.tsx`：DOMPurify 过滤后渲染
- 消息输入区：图片/文件上传按钮（调用平台文件 API）
- 消息列表虚拟滚动（@tanstack/react-virtual）

#### 任务清单

- [ ] 实现 `renderers/ImageRenderer.tsx`：图片预览，点击放大
- [ ] 实现 `renderers/FileRenderer.tsx`：文件图标映射，下载链接
- [ ] 实现 `renderers/AudioRenderer.tsx`
- [ ] 实现 `renderers/VideoRenderer.tsx`
- [ ] 实现 `renderers/MarkdownRenderer.tsx`
- [ ] 实现 `renderers/FormRenderer.tsx`：填写模式 + 只读模式，防重复提交
- [ ] 实现 `renderers/HtmlRenderer.tsx`：DOMPurify 过滤，禁止 `<script>`、`onerror`
- [ ] `MessageInput` 增加图片/文件上传按钮，对接平台文件 API
- [ ] 消息列表接入 `@tanstack/react-virtual` 虚拟滚动
- [ ] 移动端样式适配（安全区、键盘弹出）

#### 验收标准

各类型消息正确渲染，表单可填写提交且提交后切换为只读，HTML 消息无 XSS 风险，大量消息时滚动流畅。

---

## 6. 关键技术决策

### 6.1 消息列表性能

消息量大时使用 `@tanstack/react-virtual` 实现虚拟滚动，避免 DOM 节点过多。Step 4 引入。

### 6.2 历史消息加载

采用"上拉加载更多"模式：
1. 初始加载最新 20 条（`currentPage=1`，倒序）
2. 滚动到顶部触发加载下一页
3. 新消息追加到列表末尾，历史消息插入到列表头部，保持滚动位置

### 6.3 未读数同步

- 进入会话时：调用 `markRead` API + WebSocket 标记
- 收到新消息时：若当前会话不是该消息来源，则 `unreadCount++`
- 应用启动时：调用 `GET /im/message/unread/count` 初始化总未读数

### 6.4 表单消息安全

- 表单提交前做客户端校验（required 字段）
- 提交成功后本地立即切换为只读，防止重复提交
- `submitUrl` 必须是相对路径或白名单域名，防止 SSRF

### 6.5 HTML 消息 XSS 防护

`contentType=html` 的消息内容在渲染前使用 `DOMPurify` 过滤，禁止 `<script>`、`onerror` 等危险属性。

---

## 7. Flutter 集成

Flutter WebView 加载 IM H5 时，通过 `JavascriptChannel` 注入认证信息：

```dart
// Flutter 端
webViewController.addJavaScriptChannel(
  'FlutterBridge',
  onMessageReceived: (msg) { /* 处理 H5 回调 */ },
);
webViewController.runJavaScript(
  'window.__FLUTTER_BRIDGE__?.setAuth("$token", "$userCode")'
);
```

```typescript
// H5 端 main.tsx
declare global {
  interface Window {
    __FLUTTER_BRIDGE__?: {
      setAuth: (token: string, userCode: string) => void;
    };
    FlutterBridge?: { postMessage: (msg: string) => void };
  }
}

window.__FLUTTER_BRIDGE__ = {
  setAuth(token, userCode) {
    useImStore.getState().setAuth(token, userCode);
    imClient.connect();
  }
};
```

Step 1 预留接口，Step 4 完整适配移动端样式。

---

## 8. 与平台集成点

| 集成点 | 方式 |
|---|---|
| 嵌入 admin 管理后台 | iframe 或 micro-frontend（qiankun/wujie） |
| 认证 | 共享 Session Cookie（同域），Flutter 通过 JavascriptChannel 注入 |
| 用户信息 | 调用平台 `/apis/system/user` 接口获取头像、姓名 |
| 表单提交 | 对接平台 DDE 接口（`submitUrl` 指向 `/apis/dde/...`） |
| 系统通知跳转 | 解析 `extraParams.moduleId + optMethod + optTag`，路由到对应功能页 |
| 文件上传 | 调用平台文件 API（`/apis/file/...`） |

---

## 9. 依赖清单

```json
{
  "dependencies": {
    "@stomp/stompjs": "^7.x",
    "sockjs-client": "^1.x",
    "zustand": "^5.x",
    "react-markdown": "^9.x",
    "remark-gfm": "^4.x",
    "dompurify": "^3.x",
    "@tanstack/react-virtual": "^3.x",
    "antd": "^6.x",
    "react": "^19.x",
    "react-router-dom": "^7.x",
    "@locode/api-client": "workspace:*",
    "@locode/ui": "workspace:*"
  },
  "devDependencies": {
    "tailwindcss": "^4.x",
    "vite": "^6.x",
    "typescript": "^5.x",
    "@types/sockjs-client": "^1.x",
    "@types/dompurify": "^3.x"
  }
}
```

---

## 10. 研发时间安排

### 团队构成

- **1 名开发者**：负责架构决策、代码审查、联调测试、验收
- **N 个 Agent**：负责代码生成、样板代码、类型定义、渲染器实现等可并行任务

### 各步骤工时估算

| 步骤 | 总工时 | 开发者工时 | Agent 工时（并行） | 说明 |
|---|---|---|---|---|
| Step 1：基础骨架 + 文本聊天 | 3 天 | 1.5 天 | 1.5 天 | Agent 生成骨架/类型/组件，开发者负责 WS 连接逻辑和联调 |
| Step 2：会话管理 + 历史消息 | 2.5 天 | 1 天 | 1.5 天 | Agent 生成 API 封装和列表组件，开发者负责状态逻辑和验收 |
| Step 3：群组功能 | 2 天 | 1 天 | 1 天 | Agent 生成群组 API 和管理页，开发者负责权限逻辑和联调 |
| Step 4：富媒体消息 | 2.5 天 | 1 天 | 1.5 天 | Agent 并行生成各 renderer，开发者负责安全审查和集成 |
| **合计** | **10 天** | **4.5 天** | **5.5 天** | 相比纯人工（16 天）节省约 37% |

> 工时说明：Agent 并行处理多个独立任务（如同时生成多个 renderer），开发者串行审查和集成。

### 各步骤内部并行策略

**Step 1（3 天）**

```
开发者：搭建项目骨架 → 实现 ws/imClient.ts → 联调测试
Agent A：生成 types/im.ts
Agent B：生成 store/imStore.ts 基础结构
Agent C：生成 MessageBubble + MessageInput 组件
```

**Step 2（2.5 天）**

```
开发者：路由配置 → 状态逻辑完善 → 联调验收
Agent A：生成 api/imApi.ts（私聊接口）
Agent B：生成 ConversationList 页面
Agent C：实现历史消息分页逻辑
```

**Step 3（2 天）**

```
开发者：群聊消息路由逻辑 → 权限判断 → 联调验收
Agent A：生成群组 API 接口
Agent B：生成 GroupManage 页面（群信息 + 成员列表）
```

**Step 4（2.5 天）**

```
开发者：安全审查（XSS/SSRF）→ 虚拟滚动集成 → 移动端适配 → 验收
Agent A：生成 ImageRenderer + FileRenderer
Agent B：生成 AudioRenderer + VideoRenderer + MarkdownRenderer
Agent C：生成 FormRenderer（填写/只读模式）
Agent D：生成 HtmlRenderer（DOMPurify 集成）
```

### 里程碑

| 里程碑 | 累计工时 | 可验证状态 |
|---|---|---|
| M1：文本聊天可用 | 第 3 天末 | 两用户可实时收发文本消息 |
| M2：完整私聊体验 | 第 5.5 天末 | 会话列表、历史消息、已读状态全部可用 |
| M3：群组协作可用 | 第 7.5 天末 | 群组创建、群聊、群未读数全部可用 |
| M4：全功能上线 | 第 10 天末 | 富媒体消息、表单、移动端适配全部完成 |
