# IM 即时通讯前端研发方案

> 2026-09-22 归档说明：本文保留旧独立门户的历史设计。`apps/im`（`@locode/im`、5180 端口）及其专属测试已删除，文中的启动、构建和 Flutter WebView 集成方案不再作为当前操作指引。现有 IM 由 applications 和编辑器承载，复用 `packages/im`；后台接口和聊天数据继续保留。

> 版本：3.0 | 日期：2026-04-15

---

## 1. 背景与目标

基于已有的 IM 后端 API（WebSocket STOMP + REST），开发一套 Web H5 即时通讯前端，满足：

- **PC 浏览器**：最终嵌入 `apps/admin`（React 19 重写的管理后台，方案二）
- **移动端**：Flutter 通过 WebView 内嵌，JavascriptChannel 传递 token/userCode
- **消息类型丰富**：text / markdown / image / file / audio / video / form（表单）/ html 多种渲染
- **表单消息**：可填写提交 + 只读展示两种模式

### 开发顺序

```
阶段 1（当前）：开发 apps/im —— 独立运行，功能完整
阶段 2：开发 apps/admin —— React 19 重写 base_vue（方案二）
阶段 3：集成 —— im 嵌入 admin，三个应用（admin + im + preview）合并为一个服务
```

IM 在阶段 1 独立开发，不依赖 admin 存在。阶段 3 集成时，IM 作为 admin 的一个路由模块嵌入，**无需重写**，只需调整入口和路由。

---

## 2. 技术选型

与 `apps/preview` 和未来 `apps/admin` 保持完全一致，为阶段 3 集成零成本做准备。

| 维度 | 选型 | 理由 |
|---|---|---|
| 框架 | React 19 + TypeScript | 与 preview / admin 对齐，集成时直接复用 |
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
| 路由 | react-router-dom v7 | 与 admin 集成时共享路由树 |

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
│   ├── App.tsx        # 独立运行时的根组件（含认证读取逻辑）
│   └── main.tsx       # 独立运行时的入口（含 Flutter Bridge）
├── index.html
├── vite.config.ts
├── tsconfig.json
└── package.json
```

**集成设计原则**：`pages/`、`components/`、`store/`、`ws/`、`api/` 等核心模块不依赖 `App.tsx` 和 `main.tsx`，阶段 3 集成时 admin 可直接 import 这些模块，`App.tsx` 仅作为独立运行的壳。

---

## 4. 核心模块设计

### 4.1 类型定义（types/im.ts）

```typescript
export interface ImMessage {
  msgId?: string;
  msgType: 'C' | 'G' | 'S' | 'E' | 'R' | 'O' | 'F'; // C chat  G Group S 系统通知，E error， R 回执 O online  F offline 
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
  token?: string;
  onMessage: (msg: ImMessage) => void;
  onReceipt: (msg: ImMessage) => void;
  onOnlineStatus: (msg: ImMessage) => void;
  onError: (msg: ImMessage) => void;
  onConnect?: () => void;
  onDisconnect?: () => void;
}

export function createImClient(token?: string): ImClient
```

**重连策略**：指数退避，最大重试 10 次，超出后提示用户手动刷新。

**token 传递**：SockJS URL 附加 `?accessToken=<token>`，后端 `SmartHttpSessionResolver` 支持此方式解析 Session。

### 4.3 Zustand 状态（store/imStore.ts）

```typescript
interface ImStore {
  conversations: Conversation[];
  activeConversationId: string | null;
  messages: Record<string, ImMessage[]>;
  onlineUsers: Set<string>;
  totalUnread: number;
  currentUser: string | null;
  authToken: string | null;

  setAuth(token: string, userCode: string): void;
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

### Step 1：基础骨架 + 文本聊天（约 3 天）✅ 已完成

**目标**：应用能跑起来，两个用户可以互发文本消息。

#### 已交付

- `apps/im` 项目骨架（Vite + React + TS + Tailwind + Antd + Zustand）
- `types/im.ts`：完整类型定义
- `ws/imClient.ts`：STOMP 连接、指数退避断线重连（最多 10 次）、token 附加到 SockJS URL
- `store/imStore.ts`：基础 store（currentUser、authToken、messages）
- `pages/ChatWindow/`：单一聊天窗口（无会话列表，直接指定对方 userCode）
- `components/MessageBubble/`：纯文本气泡（左/右对齐）
- `components/MessageInput/`：文本输入框 + 发送按钮（Enter 发送，Shift+Enter 换行）
- `App.tsx`：优先从 `localStorage['locode2_store']` 读取认证信息，降级到 URL 参数
- `main.tsx`：预留 `window.__FLUTTER_BRIDGE__.setAuth()` 接口

#### 认证机制（已确认）

- 认证信息优先级：`localStorage['locode2_store']` > URL 参数 `?token=&userCode=` > `__FLUTTER_BRIDGE__.setAuth()`
- SockJS 连接 URL 附加 `?accessToken=<token>`，后端从 Session 中提取 `principal`（= userCode）
- 后端 `SessionDataUtils` 已修复：`PRINCIPAL_NAME_INDEX_NAME` 存储 `userCode`（非 `loginName`）

---

### Step 2：会话管理 + 历史消息 + 已读状态（约 2.5 天）✅ 已完成

**目标**：完整的私聊体验，有会话列表，有历史消息，有已读状态。

#### 交付物

- `api/imApi.ts`：getChatMessages、markChatRead、getUnreadCount、getLastMessage
- `pages/ConversationList/`：私聊会话列表（未读数红点、最后一条消息预览）
- 历史消息分页加载（滚动到顶部触发，每页 20 条）
- 进入会话自动标记已读（WebSocket + REST 双路）
- 在线状态展示（订阅 `/topic/online`）
- Zustand store 完善：conversations、unreadCount、onlineUsers
- react-router-dom v7 路由：会话列表 ↔ 聊天窗口

#### 任务清单

- [x] 实现 `api/imApi.ts`（私聊相关接口）
- [x] 实现 `pages/ConversationList/`：按 updatedAt 倒序，未读数红点
- [x] 路由配置（react-router-dom v7）：`/` → 会话列表，`/chat/:userCode` → 聊天窗口
- [x] 历史消息分页：滚动到顶部触发加载，保持滚动位置
- [x] 进入会话自动调用 markRead（REST 双路：进入时 + 收到新消息时）
- [x] 订阅 `/topic/online`，展示在线状态
- [x] 应用启动时调用 `GET /im/message/unread/count` 初始化未读数
- [x] store 完善：conversations、unreadCount、onlineUsers

#### 验收标准

会话列表正确显示未读数，进入会话后未读清零，历史消息可上拉加载，在线用户有状态标识。

#### 遗留问题（Step 3 修复）

- `handleSend` 每次发消息新建并立即断开 ImClient，应复用 useEffect 中的长连接实例

---

### Step 3：群组功能（约 2 天）

**目标**：群组聊天完整可用。

#### 交付物

- `api/imApi.ts` 补充群组 API（createGroup、getMyGroups、addMember 等）
- `pages/GroupManage/`：群信息、成员列表、邀请/移除/退出
- 会话列表支持群聊（私聊 + 群聊混合排列）
- 群聊消息收发（统一走 `/user/queue/messages`，msgType=G）
- 群未读数统计
- 路由：`/group/:groupId` → 群聊窗口，`/group/:groupId/manage` → 群管理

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

### Step 4：富媒体消息（约 2.5 天）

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
- 移动端样式适配（安全区、键盘弹出）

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

### Step 5：与 admin 集成（阶段 3，admin 完成后执行）

**目标**：im 作为 admin 的一个路由模块嵌入，三个应用（admin + im + preview）合并为一个服务。

#### 集成方式

与 `locode-shell` 集成 `preview` 的方式相同——**编译时集成**，admin 直接 import im 的核心组件：

```typescript
// apps/admin/vite.config.ts
resolve: {
  alias: {
    '@locode/im': path.resolve(__dirname, '../../apps/im/src'),
  }
}

// apps/admin/src/router.tsx
{
  path: '/im',
  lazy: () => import('@locode/im/pages/ConversationList'),
}
```

#### 集成前提（IM 开发时需遵守的约束）

1. **核心模块不依赖 `App.tsx`**：`pages/`、`components/`、`store/`、`ws/`、`api/` 只依赖 React 和内部模块，不 import `App.tsx` 或 `main.tsx`
2. **认证通过 store 注入**：`useImStore().setAuth(token, userCode)` 是唯一的认证入口，admin 集成时调用此方法即可，无需修改 IM 内部逻辑
3. **路由可插拔**：`pages/ConversationList`、`pages/ChatWindow` 等页面组件可直接作为 React Router 路由组件使用

#### 部署变化

集成后，三个应用合并为一个构建产物，Nginx 只需一条规则：

```nginx
location / {
  root /dist/admin;
  try_files $uri $uri/ /index.html;
}
```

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
// H5 端 main.tsx（已实现）
window.__FLUTTER_BRIDGE__ = {
  setAuth(token, userCode) {
    useImStore.getState().setAuth(token, userCode);
  }
};
```

Step 1 已预留接口，Step 4 完整适配移动端样式。

---

## 8. 与平台集成点

| 集成点 | 方式 |
|---|---|
| 嵌入 admin 管理后台 | 编译时集成（admin 直接 import im 核心组件），Step 5 执行 |
| 认证 | 共享 Session Cookie（同域）或 `localStorage['locode2_store'].accessToken`，Flutter 通过 JavascriptChannel 注入 |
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
    "@ant-design/icons": "^5.x",
    "sockjs-client": "^1.x",
    "zustand": "^5.x",
    "react-router-dom": "^7.x",
    "react-markdown": "^9.x",
    "remark-gfm": "^4.x",
    "dompurify": "^3.x",
    "@tanstack/react-virtual": "^3.x",
    "antd": "^6.x",
    "react": "^19.x",
    "react-dom": "^19.x"
  },
  "devDependencies": {
    "tailwindcss": "^4.x",
    "@tailwindcss/vite": "^4.x",
    "vite": "^6.x",
    "typescript": "^5.x",
    "@vitejs/plugin-react": "^4.x",
    "@types/react": "^19.x",
    "@types/react-dom": "^19.x",
    "@types/sockjs-client": "^1.x",
    "@types/dompurify": "^3.x",
    "@types/node": "^22.x"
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
| Step 1：基础骨架 + 文本聊天 | 3 天 | 1.5 天 | 1.5 天 | ✅ 已完成 |
| Step 2：会话管理 + 历史消息 | 2.5 天 | 1 天 | 1.5 天 | Agent 生成 API 封装和列表组件，开发者负责状态逻辑和验收 |
| Step 3：群组功能 | 2 天 | 1 天 | 1 天 | Agent 生成群组 API 和管理页，开发者负责权限逻辑和联调 |
| Step 4：富媒体消息 | 2.5 天 | 1 天 | 1.5 天 | Agent 并行生成各 renderer，开发者负责安全审查和集成 |
| Step 5：与 admin 集成 | 1 天 | 1 天 | — | admin 完成后执行，主要是路由接入和构建配置调整 |
| **合计** | **11 天** | **5.5 天** | **5.5 天** | Step 5 依赖 admin 完成 |

### 里程碑

| 里程碑 | 累计工时 | 可验证状态 |
|---|---|---|
| M1：文本聊天可用 | 第 3 天末 | ✅ 已达成：两用户可实时收发文本消息 |
| M2：完整私聊体验 | 第 5.5 天末 | ✅ 已达成：会话列表、历史消息、已读状态全部可用 |
| M3：群组协作可用 | 第 7.5 天末 | 群组创建、群聊、群未读数全部可用 |
| M4：全功能上线 | 第 10 天末 | 富媒体消息、表单、移动端适配全部完成 |
| M5：集成上线 | admin 完成后 +1 天 | im 嵌入 admin，三应用合并为一个服务 |
