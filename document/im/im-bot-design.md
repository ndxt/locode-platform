# IM 智能助手（AI 机器人）开发方案

> 修订时间：2026-07-01（v2，修正定位与架构）  
> 关联文档：[im-bot-mcp-capability.md](./im-bot-mcp-capability.md)  
> 基于：现有 IM 模块、平台 Node agent 生态、OneTimePage、PageSchema 生成能力

---

## 一、目标概述

在低代码平台的 IM 系统中内置一个 AI 助手，服务两类场景。**两者本质相同**——都是"AI 助手 + 工具调用 + 一次性页面"，区别只在工具来源和接收对象：

| 场景 | 定位 | 工具来源 | 接收对象 | 举例 |
|---|---|---|---|---|
| **个人助理** | 用户在私聊中用自然语言完成业务操作 | 当前用户**权限范围内的业务 API**（动态，因人而异） | 单个用户 | "我明天要请假" → 找到请假接口 → 生成预填表单 → 确认即提交 |
| **群聊助手** | 群内调用平台**通用能力**协助群务 | 平台**预置的通用能力**（静态，可后台维护扩展） | 群全体成员 | "收集一下本周工作总结" → 调用 survey 能力 → 群成员填写 → 汇总通知管理员 |

**关键澄清：**
- 群聊助手的能力**不限于调查问卷**。问卷（`survey`）只是平台预置的通用能力之一，后续可继续添加签到、投票、任务分发等能力，无需改代码（见 [im-bot-mcp-capability.md](./im-bot-mcp-capability.md) 第二节）。
- 个人助理也不限于"请假"——任何用户有权调用的业务 API，都可以被助理发现并生成一次性操作页面。

---

## 二、现状分析

### 2.1 已有基础（可直接复用）

**IM 消息基础设施（完整，Java 后端）：**
- `ImMessage` / `ImGroup` / `ImGroupMember` / `ImConversation` 等 PO 已完备
- WebSocket（STOMP）推送链路：`ImWebSocketController` → `ImMessageSender` → `/user/{receiver}/queue/messages`
- `ImMessageManager` 提供完整的发送/查询/未读统计接口
- `contentType = "genPage"` 已在 `ImMessage.contentType` 的 `@Schema` 中预留枚举值——业务语义已定义，处理代码待实现

**一次性页面（表结构已建，Java 后端）：**
- `OneTimePage` PO 完备，字段设计完整（`pageId`、`relMsgId`、`relEntityId`、`isAccept`、`pageContent`、`creator`...）
- 与 `ImMessage.relMsgId` 的关联设计已明确
- DAO / Service / Controller **均未实现**，需全部新建

**Node agent 生态（TS，关键复用资产）：**
- `@local/claude-code-agent-runtime`（`vendor/claude-lib/packages/node`）——服务端 agent runtime，提供 `browser`/`node` 双入口，含模型 adapter、存储、MCP、记忆、附件等可注入能力
- `vendor/claude-lib/apps/web-api`（Hono 服务）——已有 LLM 代理端点 `/api/agent/model/stream`，密钥/baseURL/上游厂商均在服务端配置
- `@shenbi/ai-agents` ——agent 编排库，API 契约暴露了 `runAgent`、`pageBuilderOrchestrator`（页面构建编排器）、`chatOrchestrator`、工具注册、记忆、意图分类等能力（⚠️ 见 2.3 风险）
- `apps/ai-api/` ——空骨架（仅 node_modules），依赖指向 Hono + ai-agents + 文档解析，是"Node agent 服务"的预留落地点

**IM 前端（React，非 Vue）：**
- `apps/im/`（`@locode/im`）——独立 React 应用，React 19 + AntD 6 + zustand + STOMP，含 PC/移动两套 UI
- `packages/editor-plugins/im/`——编辑器插件形态的 IM，同样 React
- PageSchema 渲染引擎（`@shenbi/engine` 等）同属 React 生态，可嵌入 IM 消息气泡

### 2.2 缺口（需新建）

| 缺口 | 归属层 | 说明 |
|---|---|---|
| `OneTimePage` 的 DAO/Service/Controller | Java 后端 | 一次性页面的存储、查询、确认接口 |
| `genPage` 消息的后端处理逻辑 | Java 后端 | 发送 genPage 消息时同步创建 OneTimePage 记录 |
| `GET /im/meta/user-tools` 接口 | Java 后端 | 用户权限内业务 API 的 MCP 描述（详见 [im-bot-mcp-capability.md](./im-bot-mcp-capability.md) 第三节） |
| `GET /im/meta/capabilities` 接口 | Java 后端 | 平台通用能力列表的 MCP 描述（详见上文文档第二节） |
| 机器人消息触发入口 | Java 后端 | WebSocket 收到发给机器人的消息时，转发给 Node agent 服务 |
| IM agent 服务 | Node（落地 ai-api） | 消费 Java 的 MCP 描述、跑 runAgent/pageBuilderOrchestrator、回写消息 |
| 前端 genPage 渲染 | React 前端（apps/im） | 收到 contentType=genPage 时渲染一次性表单 |
| 通用能力（survey 等）实现 | Java 后端 | 平台预置能力的后端逻辑 |

### 2.3 ⚠️ 关键风险：ai-agents 源码不在本仓库

`@shenbi/ai-agents` 在本仓库**只有 `dist` 构建产物和 `.d.ts` 契约，没有 `package.json` 和 `src` 源码**，`pnpm-workspace.yaml` 也未声明它。其 API 契约暴露了完整能力（`pageBuilderOrchestrator` 等），但：

- 可能是 vendored 进来的产物或历史遗留
- 无法直接修改或重新构建

**落地前必须先确认：** 该包源码归属、能否纳入 workspace 重新构建。若不可用，则**参考其 orchestrator 的设计**在 Node agent 服务中自行实现页面构建编排器（核心逻辑：意图识别 → 调 user-tools 找接口 → 生成 PageSchema → 回写 genPage 消息），不阻塞整体方案。

---

## 三、架构设计

### 3.1 三层架构

```
┌──────────────────────────────────────────────────────────────────┐
│  React 前端（apps/im）                                            │
│  ┌──────────────┐  ┌──────────────────────────────────────────┐ │
│  │  聊天窗口    │  │  genPage 消息渲染器                       │ │
│  │  STOMP/WS    │  │  - 收到 contentType=genPage → 拉 PageSchema│ │
│  │  (existing)  │  │  - 复用 @shenbi/engine 渲染交互表单       │ │
│  │              │  │  - 提交 → 调接口（PageSchema 内已绑定）    │ │
│  └──────────────┘  └──────────────────────────────────────────┘ │
└────────────────────────────┬─────────────────────────────────────┘
                             │ WebSocket(STOMP)
┌────────────────────────────┴─────────────────────────────────────┐
│  Java 后端（IM 消息通道 + 业务能力，不跑 agent）                   │
│  ┌────────────────────────────────────────────────────────────┐ │
│  │  ImWebSocketController（扩展）                              │ │
│  │  收到发给 __im_bot__ 的消息 → 异步 HTTP 调 Node agent 服务  │ │
│  └────────────────────────────────────────────────────────────┘ │
│  ┌────────────────────────────────────────────────────────────┐ │
│  │  OneTimePage CRUD（新增）                                   │ │
│  │  ImMessageManager.sendBotMessage（新增）                   │ │
│  └────────────────────────────────────────────────────────────┘ │
│  ┌────────────────────────────────────────────────────────────┐ │
│  │  MCP 描述接口（新增，供 agent 消费）                        │ │
│  │  GET /im/meta/user-tools    — 用户权限内业务 API            │ │
│  │  GET /im/meta/capabilities  — 平台通用能力                  │ │
│  └────────────────────────────────────────────────────────────┘ │
└────────────────────────────┬─────────────────────────────────────┘
                             │ HTTP
┌────────────────────────────┴─────────────────────────────────────┐
│  Node agent 服务（落地 apps/ai-api，复用 runtime + web-api）       │
│  ┌────────────────────────────────────────────────────────────┐ │
│  │  IM Bot Agent                                               │ │
│  │  - 拉取工具：GET /im/meta/user-tools 或 /capabilities       │ │
│  │  - runAgent（复用 @local/claude-code-agent-runtime）        │ │
│  │  - pageBuilderOrchestrator（复用或参考 ai-agents 实现）     │ │
│  │  - LLM 走 web-api 的 /api/agent/model/stream                │ │
│  │  - 回写：调 Java 的 sendBotMessage + 创建 OneTimePage       │ │
│  └────────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────────┘
```

**职责划分原则：**
- **Java 后端**：持有所有业务数据（IM 消息、OneTimePage、权限、API 元数据），负责消息通道和权限校验，**不调 LLM、不跑 agent**
- **Node agent 服务**：纯粹的 AI 编排层，无状态，所有数据通过 Java 的 HTTP 接口获取和回写
- **React 前端**：聊天 + 渲染一次性页面，提交时直接调 PageSchema 内绑定的业务接口（与普通低代码页面一致）

### 3.2 个人助理流程

```
用户："我明天要请假"
   ↓ WebSocket → /chat/send/__im_bot__
Java ImWebSocketController：
   ↓ 检测接收方是机器人 → HTTP 调 Node agent 服务（携带 userCode/topUnit/消息内容）
Node agent 服务：
   1. GET /im/meta/user-tools?keyword=请假&detail=summary（Java 返回权限内匹配 API 摘要）
   2. LLM 意图匹配 → 命中 oa_leave_apply
   3. GET /im/meta/user-tools/oa_leave_apply?detail=full（取参数 schema）
   4. pageBuilderOrchestrator：根据 schema + "明天/年假" 生成 PageSchema（预填 startDate、leaveType）
   5. 回写 Java：创建 OneTimePage + sendBotMessage(contentType=genPage, content=pageId)
   ↓ Java WebSocket 推送给用户
用户前端：渲染请假表单（startDate/leaveType 已预填），补充 reason 确认
   ↓ 提交直接调 PageSchema 绑定的 /oa/leave/apply（走现有业务接口 + 现有权限）
Java：业务接口处理提交；可选回写 OneTimePage.isAccept=true
```

### 3.3 群聊助手流程

```
群内用户 "@机器人 收集一下本周工作总结"
   ↓ WebSocket → /chat/group/{groupId}
Java：检测 @机器人 → HTTP 调 Node agent 服务（携带 groupId/消息内容）
Node agent 服务：
   1. GET /im/meta/capabilities?scope=group（Java 返回平台通用能力列表）
   2. LLM 意图匹配 → 命中 survey 能力
   3. pageBuilderOrchestrator：按 survey.inputSchema 生成问卷 PageSchema
   4. 回写 Java：调 survey 能力端点 /im/capabilities/survey/create
      → Java 创建 OneTimePage（relEntityId=发起人 userCode）+ 批量发给群成员 genPage 消息
   ↓
群成员各自填写确认（提交走 PageSchema 绑定的问卷回收接口，由后台 DDE 能力处理）
   ↓
Java 问卷能力：由发起人确认 OneTimePage.isAccept（标记问卷任务完成）；多人填写明细由 DDE 业务接口自行记录
```

---

## 四、分模块实现计划

### 4.1 Java 后端 — OneTimePage 完整 CRUD

新建 `OneTimePageDao` / `OneTimePageManager` / `OneTimePageController`，路径 `/im/onetime`：

| 接口 | 说明 | 阶段 |
|---|---|---|
| `GET /im/onetime/{pageId}` | 获取一次性页面内容 | 一阶段 |
| `POST /im/onetime/{pageId}/accept` | 提交人确认（标记 isAccept，提交数据由 PageSchema 绑定的业务接口处理） | 一阶段 |
| `GET /im/onetime/list` | 当前用户发起的一次性页面列表（relEntityId=发起人） | 一阶段 |

> 注：`relEntityId` 统一为**发起人 userCode**（个人助理=用户本人；群助手=群内发起人）。群场景多人填写明细由后台 DDE 业务接口记录，不经 OneTimePage.accept；OneTimePage.isAccept 由发起人标记任务完成。无需"按 groupId 统计提交数"的接口。

### 4.2 Java 后端 — MCP 描述接口

详见 [im-bot-mcp-capability.md](./im-bot-mcp-capability.md)：
- `GET /im/meta/user-tools`（第三节）——用户权限内业务 API 的 MCP Tool 描述，独立 `ImUserToolDao` 关联查询，支持 applicationId/moduleId/apiTag/keyword 过滤 + summary/full 两级详略度
- `GET /im/meta/capabilities`（第二节）——平台通用能力的 MCP Tool 描述

### 4.3 Java 后端 — 机器人消息触发入口

扩展 `ImWebSocketController`：检测接收方是机器人（`__im_bot__`）或群内 @机器人 时，异步 HTTP 调用 Node agent 服务，不走原有消息持久化路径。`ImMessageManager` 新增 `sendBotMessage` 供 Node 服务回写。

### 4.4 Node agent 服务 — IM Bot Agent（落地 apps/ai-api）

复用 `@local/claude-code-agent-runtime` 的 `runAgent` + web-api 的 LLM 代理。核心编排器：
- 若 `@shenbi/ai-agents` 可用 → 直接用 `pageBuilderOrchestrator`
- 若不可用（见 2.3 风险）→ 参考 `.d.ts` 契约自行实现：意图识别 → 调 user-tools → 生成 PageSchema → 回写 genPage

### 4.5 React 前端 — genPage 消息渲染（apps/im）

对 `contentType = "genPage"` 的消息：拉取 OneTimePage 的 PageSchema → 复用 `@shenbi/engine` 渲染交互表单 → 提交调 PageSchema 内绑定的业务接口。

### 4.6 平台通用能力（survey 等，Java 后端）

`PlatformCapability` 数据模型 + 管理界面 + 预置 `survey` 能力实现（生成 OneTimePage + 群发 + 汇总通知）。详见 [im-bot-mcp-capability.md](./im-bot-mcp-capability.md) 第二节。

---

## 五、数据库变更

### 5.1 `F_ONE_TIME_PAGE` 表

`F_ONE_TIME_PAGE` 表结构**无需变更**，现有字段已足够。

**设计澄清：**
- **不记录 `SUBMIT_DATA`**：用户提交时直接调用 PageSchema 内绑定的后台接口（与普通低代码页面一致），表单数据由业务接口自行持久化，IM 层不重复存储
- **不存储 `BIND_API_ID`**：一次性页面的 `pageContent` 本身就是标准 PageSchema，已含数据源和操作按钮绑定的接口路径。复杂页面可能绑定多个接口，都是平台已有能力，权限由后台保证
- **不增加提交计数字段**：`isAccept` 标记当前用户已确认；群问卷多人提交通过统计 `isAccept=true` 的记录数得出

**建表 SQL（表本身需新建，仅 PO 已存在）：**

```sql
CREATE TABLE F_ONE_TIME_PAGE (
    PAGE_ID       VARCHAR(32)   NOT NULL PRIMARY KEY COMMENT '页面ID',
    TOP_UNIT      VARCHAR(32)   NOT NULL             COMMENT '租户机构',
    REL_MSG_ID    VARCHAR(32)                        COMMENT '关联消息ID',
    REL_ENTITY_ID VARCHAR(32)                        COMMENT '发起人 userCode（个人助理=用户本人；群助手=群内发起人）',
    IS_ACCEPT     CHAR(1)       DEFAULT 'F'          COMMENT '是否已确认，T/F',
    PAGE_NAME     VARCHAR(200)                       COMMENT '页面名称',
    PAGE_CONTENT  LONGTEXT                           COMMENT '页面内容（PageSchema JSON）',
    PAGE_DESC     VARCHAR(1000)                      COMMENT '页面描述',
    CREATE_TIME   DATETIME                           COMMENT '生成时间',
    CREATOR       VARCHAR(32)                        COMMENT '生成人员（userCode或__im_bot__）'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='IM一次性生成页面';
```

### 5.2 机器人账号

在 `F_USER_INFO` 中预置一条固定记录：

```sql
INSERT INTO F_USER_INFO(USER_CODE, USER_NAME, LOGIN_NAME, USER_TYPE, USER_STATUS)
VALUES ('__im_bot__', 'AI 助手', '__im_bot__', 'S', 'T');  -- 'S' = 系统内置
```

### 5.3 平台通用能力表（二阶段）

`F_PLATFORM_CAPABILITY`，详见 [im-bot-mcp-capability.md](./im-bot-mcp-capability.md) 第 2.2 节。

---

## 六、API 接口清单

### 新增后端接口（Java）

| HTTP | 路径 | 说明 |
|------|------|------|
| `GET` | `/im/onetime/{pageId}` | 获取一次性页面内容 |
| `POST` | `/im/onetime/{pageId}/accept` | 提交人确认一次性页面（标记 isAccept） |
| `GET` | `/im/onetime/list` | 当前用户发起的一次性页面列表 |
| `GET` | `/im/meta/user-tools` | 用户权限内业务 API 的 MCP 描述（一阶段） |
| `GET` | `/im/meta/user-tools/{optApiId}` | 单个 API 的完整 MCP 描述（一阶段） |
| `GET` | `/im/meta/user-tools/applications` | 用户可访问应用目录（一阶段） |
| `GET` | `/im/meta/capabilities` | 平台通用能力的 MCP 描述（二阶段） |
| `POST` | `/im/capabilities/{capabilityId}/execute` | 通用能力执行入口（二阶段，如 survey） |

### Node agent 服务内部接口

| HTTP | 路径 | 说明 |
|------|------|------|
| `POST` | `/api/im-bot/run` | Java 收到机器人消息后调用，触发 agent 编排 |

### 对现有接口的扩展

`ImWebSocketController.handleChatMessage` / `handleGroupMessage` 增加机器人路由判断（见 4.3）。

---

## 七、开发优先级与里程碑

整体分两阶段：**第一阶段=个人助理，第二阶段=群聊助手**，与 [im-bot-mcp-capability.md](./im-bot-mcp-capability.md) 第七节一致。

### 【第一阶段】个人助理

#### Phase 1：Java 基础设施（预计 2~3 周）

- [ ] `OneTimePageDao` / `OneTimePageManager` / `OneTimePageController`
- [ ] 建表 SQL（5.1 节）
- [ ] `ImMessageManager.sendBotMessage` + 机器人账号预置
- [ ] `GET /im/meta/user-tools` 及过滤参数、`ImUserToolDao`、`McpToolBuilder`（详见 capability.md 第三节）
- [ ] `ImWebSocketController` 机器人消息路由（先打日志，agent 服务未就绪前不真正触发）

#### Phase 2：Node agent 服务（预计 2~3 周）

- [ ] **前置：确认 `@shenbi/ai-agents` 源码归属**（见 2.3），决定复用还是自研编排器
- [ ] 在 `apps/ai-api` 落地 IM Bot Agent 服务（Hono），复用 `@local/claude-code-agent-runtime`
- [ ] LLM 接入复用 `web-api` 的 `/api/agent/model/stream`（确认其鉴权）
- [ ] 工具：调 Java 的 `/im/meta/user-tools`（两阶段 summary/full）+ 回写 sendBotMessage/OneTimePage
- [ ] pageBuilderOrchestrator：生成预填 PageSchema

#### Phase 3：前端 + 联调（预计 2 周）

- [ ] `apps/im` 增加 genPage 消息渲染（复用 `@shenbi/engine`）
- [ ] 联调：用户发消息 → agent 找接口 → 生成预填表单 → 用户确认 → 业务接口调用
- [ ] `extProps` 结构扩充（description/required/enumValues），覆盖联调示例接口

**第一阶段验收：** 用户私聊说"我明天要请假"，助理通过 `/im/meta/user-tools` 找到请假接口、生成预填表单、确认后成功提交。

### 【第二阶段】群聊助手

#### Phase 4：通用能力 + 群聊（预计 1~2 周）

- [ ] `PlatformCapability` 数据模型 + 管理界面（capability.md 第二节）
- [ ] `GET /im/meta/capabilities` + `POST /im/capabilities/{id}/execute`
- [ ] 预置 `survey` 能力实现（生成 OneTimePage + 群发 + 汇总通知）
- [ ] 群聊 @机器人 路由 + agent 群聊模式

**第二阶段验收：** 管理员可界面新增通用能力（无需改代码）被机器人识别；survey 走完"发起→填写→汇总→通知管理员"全流程。

---

## 八、关键依赖与风险

| 风险点 | 说明 | 缓解措施 |
|---|---|---|
| **ai-agents 源码缺失** | `@shenbi/ai-agents` 无 src/package.json，仅 dist 契约 | Phase 2 前确认归属；不可用则参考 .d.ts 自研编排器 |
| **web-api 鉴权** | `/api/agent/model/stream` 是否带鉴权未核实 | 复用前确认访问控制，避免被 IM 后端调用链旁路 |
| **LLM 网络访问** | Node 服务需访问 Anthropic/OpenAI，内网需代理 | 配置代理；或本地大模型（Ollama） |
| **PageSchema 嵌入渲染** | `@shenbi/engine` 能否嵌入 IM 气泡 | Phase 3 先验证可行性 |
| **机器人响应延迟** | agent 工具循环 5~15 秒 | 立即回"思考中..."占位消息 |
| **接口权限** | agent 可能越权 | `/im/meta/user-tools` 严格按 `F_ROLE_POWER` 过滤；提交时业务接口二次鉴权 |

---

## 九、与现有能力的关系

本方案**最大化复用**平台已有能力，不重复造轮子：

| 能力 | 复用对象 | 用途 |
|---|---|---|
| Agent runtime | `@local/claude-code-agent-runtime`（packages/node） | 服务端 agent 主循环 |
| 页面构建编排 | `@shenbi/ai-agents` 的 `pageBuilderOrchestrator` | 生成预填 PageSchema（或参考自研） |
| LLM 代理 | `web-api` 的 `/api/agent/model/stream` | 大模型调用，密钥在服务端 |
| PageSchema 渲染 | `@shenbi/engine` | 前端渲染一次性表单 |
| IM 消息通道 | `ImWebSocketController` / `ImMessageManager` | 消息收发 |
| 业务 API 描述 | `OptApiInfo`（optDesc/extProps） | 生成 MCP Tool 描述 |

**不复用浏览器端子系统 B**（`locode-bridge` 的 `createLocodeRuntimeHost`）：它绑定 IndexedDB 存储 + 编辑器 VFS，适合"在编辑器里操作工程"，不适合服务端 IM 场景。

---

## 十、参考文件

| 文件 | 用途 |
|---|---|
| [im-bot-mcp-capability.md](./im-bot-mcp-capability.md) | MCP 能力描述接口设计（user-tools + capabilities） |
| `document/mcp/01-architecture.md` | 子系统 B（应用内 Agent Runtime）架构参考 |
| `locode-www/vendor/claude-lib/packages/node` | 服务端 agent runtime |
| `locode-www/vendor/claude-lib/apps/web-api` | LLM 代理服务 |
| `locode-www/packages/ai-agents/dist` | agent 编排库契约（⚠️ 源码待确认） |
| `locode-www/apps/im` | IM React 前端 |
| `locode-platform-core/.../im/po/ImMessage.java` | IM 消息结构（contentType=genPage） |
| `locode-platform-core/.../page/po/OneTimePage.java` | 一次性页面 PO |
