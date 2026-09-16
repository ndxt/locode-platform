# IM 智能助手（AI 机器人）开发方案

> 修订时间：2026-09-16（v4，应用业务助手统一使用 Node Runtime 编排；IM 接线分阶段实施）
> 关联文档：[im-bot-mcp-capability.md](./im-bot-mcp-capability.md)、[../../mcp/Description/01-architecture.md](../../mcp/Description/01-architecture.md)  
> 基于：现有 IM 模块、平台前端 agent runtime（`@local/claude-code-agent-*`）、OneTimePage、PageSchema 渲染引擎

> **状态复核（2026-09-16，已按代码核实）**：
> ① **端点已迁移**——v3 标 ✅ 的 `GET /im/meta/user-tools*` 已随 974d61c83（2026-07-03）删除，
> 现行实现为 DDE 域 `ApiMetaController`（`/dde/meta/mcp-tools`、`/dde/meta/mcp-tools/{optApiId}`、
> `/dde/meta/mcp-tools/applications`，`locode-platform-core/.../dde/controller/ApiMetaController.java`）；
> OneTimePage 控制器现挂 **`/page/onetime`**（`page/controller/OneTimePageController.java:29`，不再在 /im 下）。
> ② **类已删/迁移**——`ImBotConstants` 已删（`BOT_USER_CODE`/`BOT_DISPLAY_NAME` 内联在
> `im/service/impl/ImMessageManagerImpl.java:34,39`）；`McpToolBuilder` 迁至 `dde/utils/`。
> ③ **有效架构已修订**——[process/optAgent/](../process/optAgent/README.md) 的 P0 已采用路线 A：应用业务助手由
> Node Runtime 统一编排，Java 负责身份、权限与正式业务执行。下文 v3 浏览器编排示例保留为历史设计，
> 不再作为业务助手的新实现要求；以 2.0 节及 optAgent 阶段计划为准。IM 的 Agent/genPage 接线尚未完成。
> STOMP 推送（`/user/{receiver}/queue/messages`）、`sendBotMessage`/`sendBotGroupMessage`、
> `/api/agent/model/stream` 代理等基础设施描述仍与代码一致。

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

### 2.0 有效架构定位（v4）

应用业务助手复用 `AgentBubble → /api/agent/runtime → Node → Java DDE`。Node 是唯一业务编排所有者：

- **前端**负责输入、消息展示、导航和受限交互渲染；IM 后续复用同一会话及 Surface/Action/Result 契约。
- **Node**负责模型工具循环，每次业务请求先通过 Java 验证登录身份、应用租户和助手配置；发现与执行均核对用户授权和已发布接口摘要。客户端身份头不作为身份依据。
- **Java**提供授权工具目录并执行正式 DDE/流程，拥有最终权限和业务状态判断。Node 不直连业务数据库。
- P0 默认关闭助手，TestOnt01 仅准入已绑定摘要的只读接口；写操作的确认、幂等和持久回执在 P2 完成。Node 当前会话仍在进程内存中，重启不能恢复。
- 原有设计期浏览器 Agent 与模型代理继续服务设计场景；不将设计侧建表、草稿执行或 SQL 权限带入业务助手。

> 这一修订复用现有 Node 服务，不新增第二套 Agent 服务或 Java WebSocket 中转。IM 普通消息、STOMP 和机器人消息存储保持既有职责；业务卡片与群场景按 P2/P5 接入。

### 2.1 已有基础（可直接复用）

**IM 消息基础设施（完整，Java 后端）：**
- `ImMessage` / `ImGroup` / `ImGroupMember` / `ImConversation` 等 PO 已完备
- WebSocket（STOMP）推送链路：`ImWebSocketController` → `ImMessageSender` → `/user/{receiver}/queue/messages`
- `ImMessageManager` 提供完整的发送/查询/未读统计接口，**已含 `sendBotMessage`/`sendBotGroupMessage`**（P1 落地）
- `contentType = "genPage"` 已在 `ImMessage.contentType` 的 `@Schema` 中预留枚举值

**一次性页面 + MCP 描述接口（P1 已落地，端点后迁移，Java 后端）：**
- `OneTimePage` PO + DAO + Manager + Controller 完整（控制器现挂 `/page/onetime/*`，2026-09-16 核实）
- `GET /im/meta/user-tools`（用户权限内业务 API 的 MCP Tool 描述）+ `McpToolBuilder` + `ImUserToolDao`（~~im/meta 包已删~~，现行为 `/dde/meta/mcp-tools*` + `dde/utils/McpToolBuilder`，见文首状态复核①）
- `ImBotConstants`（BOT_USER_CODE=`__im_bot__`、CONTENT_TYPE_GEN_PAGE=`genPage`）——类已删，常量内联至 `ImMessageManagerImpl`

**前端 agent runtime（TS，关键复用资产）：**
- `@local/claude-code-agent-core`（`vendor/claude-lib/packages/core`，browser 入口）——agent 主循环，导出 `createClaudeCodeAgentRuntime`、`createModelAdapter`、`createToolPool`、`createMemoryStorageAdapter`、`createManualPermissionAdapter` 等，**可脱离 editor VFS 组装**
- `@local/claude-code-agent-web`（`vendor/claude-lib/packages/web`）——`createProxyModelAdapter`（headers 可注入鉴权凭证）、IndexedDB workspace adapter 等浏览器适配器
- `vendor/claude-lib/apps/web-api`（Hono 服务）——LLM 代理端点 `/api/agent/model/stream`，密钥/上游在服务端
- `web-ui/chat`——整套现成聊天 UI（本方案按用户决策**不整套引入**，嵌入 apps/im 现有 UI）

**IM 前端（React）：**
- `apps/im/`（`@locode/im`）——React 19 + AntD 6 + zustand + STOMP，含 PC/移动两套 UI；`MessageBubble` 当前只渲染 `contentType==='text'`
- PageSchema 渲染引擎 `@shenbi/engine` + `@shenbi/schema`（preview app 同款），可嵌入 IM 消息气泡渲染 genPage 表单
- **编辑器侧 IM 插件**（2026-09-16 补记）：`locode-www/packages/editor-plugins/im`（`@shenbi/editor-plugin-im`，注册于 locode-shell）——活动栏"项目组员"入口（Users 图标 + 未读数徽标）+ 聊天 Modal/Panel（`@chatui/core` + antd），`core/stomp-client.ts` 经 SockJS 连后端 `/apis/ws`，与 apps/im 同用后端 IM 基础设施。它是编辑器内的 IM 沟通入口，**不是**机器人助手或二阶段"能力管理界面"的载体

> ⚠️ **不复用** `createLocodeRuntimeHost`（`locode-bridge`）：它强制依赖 `@shenbi/editor-core` 的 VirtualFileSystemAdapter（编辑器工程文件系统），IM 场景无工程文件概念。改用 core 底层单元 + 极简 stub workspace 组装。

### 2.2 缺口（需新建）

| 缺口 | 归属层 | 说明 |
|---|---|---|
| 前端 agent runtime 组装 | React 前端（apps/im） | 用 core 底层 + stub workspace 组装，不依赖 editor VFS |
| IM 专用工具集 | React 前端 | searchUserTools / getApiSchema / generateOneTimePage 等 RuntimeTool |
| 聊天面板接入 agent | React 前端 | 对话方是机器人时，用户消息喂本地 agent 而非直发 STOMP |
| genPage 消息渲染 | React 前端 | 收到 contentType=genPage 时用 @shenbi/engine 渲染表单 |
| `GET /im/meta/capabilities` 接口 | Java 后端 | 平台通用能力列表的 MCP 描述（第二阶段/群聊助手） |
| 通用能力（survey 等）实现 | Java 后端 | 平台预置能力的后端逻辑（第二阶段） |
| agent 凭证签发（可选） | Java 后端 | 鉴权加固阶段：签发短期凭证供前端注入 model 代理请求头 |


### 2.3 风险与注意事项

- **`@shenbi/ai-agents` 源码不在本仓库**：只有 `dist` 产物和 `.d.ts` 契约。本方案**不依赖它**（前端 agent 用 core 底层 + LLM 直接生成 PageSchema，经 system prompt 注入规范即可），仅作为未来可选的页面构建编排器参考。
- **agent runtime 的 workspace 硬依赖**：`createClaudeCodeAgentRuntime` 会无条件调 `workspace.cwd()`。本方案不注册文件工具，提供极简 stub workspace（cwd 返回 `/`，其余方法抛"不支持"）即可绕开，不引入 editor VFS。
- **web-api 无应用层鉴权**：`/api/agent/model/stream` 靠同源 + 网关代理（与子系统B 一致）。多用户/公网部署时需鉴权加固（Java 签发短期凭证 → 前端注入 model 代理请求头 → web-api 校验），作为可选的后续阶段。

---

## 三、架构设计

### 3.1 三层架构

```
┌──────────────────────────────────────────────────────────────────┐
│  React 前端（apps/im）—— Agent 在此运行                          │
│  ┌────────────────────────────────────────────────────────────┐ │
│  │  IM Agent Runtime（core 底层组装）                          │ │
│  │  - createClaudeCodeAgentRuntime（浏览器入口）               │ │
│  │  - createProxyModelAdapter → /api/agent/model/stream        │ │
│  │  - 极简 stub workspace（cwd=/，不依赖 editor VFS）          │ │
│  │  - IM 专用工具集：searchUserTools/getApiSchema/             │ │
│  │    generateOneTimePage（execute 内 fetch Java 接口）        │ │
│  └────────────────────────────────────────────────────────────┘ │
│  ┌──────────────┐  ┌──────────────────────────────────────────┐ │
│  │  聊天窗口    │  │  genPage 消息渲染器                       │ │
│  │  (existing)  │  │  - 收到 contentType=genPage → 拉 PageSchema│ │
│  │  对话方=机器人│  │  - 复用 @shenbi/engine 渲染交互表单       │ │
│  │  时走本地agent│  │  - 提交 → 调接口（PageSchema 内已绑定）    │ │
│  └──────────────┘  └──────────────────────────────────────────┘ │
└─────────┬───────────────────────────────┬────────────────────────┘
          │ HTTP (LLM 流式)               │ HTTP + WebSocket(STOMP)
          ▼                               ▼
┌──────────────────────┐    ┌──────────────────────────────────────┐
│ web-api (Node:3100)  │    │ Java 后端（只做记录与存储，不跑agent） │
│ /api/agent/model/    │    │ - OneTimePage CRUD (/im/onetime/*)    │
│   stream             │    │ - GET /im/meta/user-tools (MCP描述)   │
│ 密钥在服务端         │    │ - GET /im/meta/capabilities           │
│ 鉴权=同源+网关       │    │ - ImMessageManager.sendBotMessage     │
│                      │    │ - STOMP 推送 /user/{r}/queue/messages │
└──────────────────────┘    └──────────────────────────────────────┘
```

**职责划分原则（v3）：**
- **React 前端**：agent runtime（意图理解、工具调用、PageSchema 生成）+ 聊天 UI + genPage 渲染，全部在浏览器内完成。对话方是机器人时，用户消息喂给本地 agent，agent 产出结果再通过后端接口落库并 STOMP 回流
- **Java 后端**：持有业务数据（IM 消息、OneTimePage、权限、API 元数据），提供只读的 MCP 描述接口和落库接口，**不调 LLM、不跑 agent、不做消息转发**
- **web-api**：纯粹的大模型代理，密钥在服务端，前端经同源 + 网关访问

### 3.2 个人助理流程

```
用户："我明天要请假"
   ↓ apps/im 聊天面板检测：当前对话方 == __im_bot__
   ↓ 用户消息喂给本地 IM Agent Runtime（不经 STOMP 转发到后端）
前端 Agent 运行（LLM 工具调用循环，走 /api/agent/model/stream）：
   1. [工具] searchUserTools("请假") → fetch GET /im/meta/user-tools?keyword=请假&detail=summary
      → Java 返回当前用户权限内匹配的 API 摘要
   2. LLM 意图匹配 → 命中 oa_leave_apply
   3. [工具] getApiSchema("oa_leave_apply") → fetch GET /im/meta/user-tools/{id}?detail=full
      → 取参数 schema
   4. LLM 依据 PageSchema 规范 + 已收集信息（"明天""年假"）生成 PageSchema（预填 startDate、leaveType）
   5. [工具] generateOneTimePage(pageSchema) → fetch POST /im/onetime（创建记录）
      + 触发 sendBotMessage（contentType=genPage, content=pageId）落库
   ↓ agent 的流式回复渲染为机器人气泡；genPage 消息经 Java STOMP 推送给用户
用户前端：渲染请假表单（startDate/leaveType 已预填），补充 reason 确认
   ↓ 提交直接调 PageSchema 绑定的 /oa/leave/apply（走现有业务接口 + 现有权限）
   ↓ POST /im/onetime/{pageId}/accept 标记 OneTimePage.isAccept=true
```

### 3.3 群聊助手流程（第二阶段）

```
群内用户 "@机器人 收集一下本周工作总结"
   ↓ 前端检测 @机器人 → 本地 Agent（群聊模式，工具集含通用能力）
前端 Agent 运行：
   1. [工具] listCapabilities(scope=group) → fetch GET /im/meta/capabilities?scope=group
      → Java 返回平台通用能力列表
   2. LLM 意图匹配 → 命中 survey 能力
   3. LLM 按 survey.inputSchema 生成问卷 PageSchema
   4. [工具] 调 survey 执行入口 → fetch POST /im/capabilities/survey/execute
      → Java 创建 OneTimePage（relEntityId=发起人 userCode）+ 批量发群成员 genPage 消息
   ↓
群成员各自填写确认（提交走 PageSchema 绑定的问卷回收接口，由后台 DDE 能力处理）
   ↓ 发起人确认 OneTimePage.isAccept（标记问卷任务完成）；多人填写明细由 DDE 业务接口自行记录
```

---

## 四、分模块实现计划

### 4.1 Java 后端 — OneTimePage 完整 CRUD

新建 `OneTimePageDao` / `OneTimePageManager` / `OneTimePageController`，路径 `/im/onetime`（**注：控制器实际落地后已改挂 `/page/onetime`**，2026-09-16 核实）：

| 接口 | 说明 | 阶段 |
|---|---|---|
| `GET /im/onetime/{pageId}` | 获取一次性页面内容（实际路径 `/page/onetime/{pageId}`） | 一阶段 |
| `POST /im/onetime/{pageId}/accept` | 提交人确认（标记 isAccept，提交数据由 PageSchema 绑定的业务接口处理；实际 `/page/onetime/...`） | 一阶段 |
| `GET /im/onetime/list` | 当前用户发起的一次性页面列表（relEntityId=发起人；实际 `/page/onetime/list`） | 一阶段 |

> 注：`relEntityId` 统一为**发起人 userCode**（个人助理=用户本人；群助手=群内发起人）。群场景多人填写明细由后台 DDE 业务接口记录，不经 OneTimePage.accept；OneTimePage.isAccept 由发起人标记任务完成。无需"按 groupId 统计提交数"的接口。

### 4.2 Java 后端 — MCP 描述接口（✅ 一阶段已落地）

详见 [im-bot-mcp-capability.md](./im-bot-mcp-capability.md)（**注：/im/meta 端点后已删除，现行实现迁移至 `/dde/meta/mcp-tools*`，见文首状态复核①**）：
- `GET /im/meta/user-tools`（第三节，设计稿）——用户权限内业务 API 的 MCP Tool 描述，独立 `ImUserToolDao` 关联查询，支持 applicationId/moduleId/apiTag/keyword 过滤 + summary/full 两级详略度。**供前端 agent 的 searchUserTools/getApiSchema 工具消费**（现行实现用 `cursor` 游标分页替代本文过滤参数设计）
- `GET /im/meta/capabilities`（第二节）——平台通用能力的 MCP Tool 描述（第二阶段，未实施）

### 4.3 Java 后端 — 机器人消息落库

> v3 变更：**不再做消息转发/agent 触发**。机器人消息就是普通 `ImMessage`，正常入库。

- `ImWebSocketController` 回归普通消息处理（P1 加的机器人路由判断已在 R0 阶段回退）
- `ImMessageManager.sendBotMessage`/`sendBotGroupMessage`（✅ P1 已落地）供前端 agent 生成结果后回写机器人消息（保证多端/历史一致）

### 4.4 React 前端 — IM Agent Runtime（apps/im，核心）

> v3 新增：agent 在前端运行，是本方案的主要工作量。

- **依赖**：`@local/claude-code-agent-core`（browser 入口）、`@local/claude-code-agent-web`、`@shenbi/engine`、`@shenbi/schema`
- **runtime 组装**（`src/agent/`）：
  - model = `createProxyModelAdapter({ endpoint: '/api/agent/model/stream' })`
  - storage = `createMemoryStorageAdapter`（IM 消息已由 Java 落库，会话无需前端持久化）
  - permission = `createManualPermissionAdapter`（IM 工具多为只读/生成，默认放行）
  - workspace = 极简 stub（cwd 返回 `/`，不依赖 editor VFS）
  - toolRegistry = 只返回 IM 工具（不含文件工具）
- **IM 工具集**（`src/agent/tools/`，每个是 RuntimeTool，execute 内 fetch Java 接口）：
  - `searchUserTools` → `GET /im/meta/user-tools?detail=summary&keyword=`
  - `getApiSchema` → `GET /im/meta/user-tools/{id}?detail=full`
  - `generateOneTimePage` → `POST /im/onetime` + 触发 sendBotMessage
- **system prompt**：注入 PageSchema 生成规范（复用 locode-api skill 素材）

### 4.5 React 前端 — 聊天面板接入 agent + genPage 渲染（apps/im）

- `ChatPanel`：对话方是 `__im_bot__` 时，用户消息喂本地 agent 而非直发 STOMP；agent 流式输出渲染为机器人气泡，工具调用/思考过程简化展示
- `MessageBubble`：增加 `contentType === 'genPage'` 分支 → 用 `@shenbi/engine` 渲染 OneTimePage.pageContent 为交互表单；提交调 PageSchema 内绑定的业务接口 + `POST /im/onetime/{pageId}/accept`

### 4.6 平台通用能力（survey 等，Java 后端，第二阶段）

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

| HTTP | 路径 | 说明 | 阶段 |
|------|------|------|------|
| `GET` | `/im/onetime/{pageId}` | 获取一次性页面内容（实际落地为 `/page/onetime/{pageId}`） | ✅ 一阶段 |
| `POST` | `/im/onetime/{pageId}/accept` | 提交人确认一次性页面（标记 isAccept；实际 `/page/onetime/...`） | ✅ 一阶段 |
| `GET` | `/im/onetime/list` | 当前用户发起的一次性页面列表（实际 `/page/onetime/list`） | ✅ 一阶段 |
| `GET` | `/im/meta/user-tools` | 用户权限内业务 API 的 MCP 描述（~~已删~~，现行 `/dde/meta/mcp-tools`） | ✅→已迁移 |
| `GET` | `/im/meta/user-tools/{optApiId}` | 单个 API 的完整 MCP 描述（现行 `/dde/meta/mcp-tools/{optApiId}`） | ✅→已迁移 |
| `GET` | `/im/meta/user-tools/applications` | 用户可访问应用目录（现行 `/dde/meta/mcp-tools/applications`） | ✅→已迁移 |
| `GET` | `/im/meta/capabilities` | 平台通用能力的 MCP 描述 | 二阶段（未实施） |
| `POST` | `/im/capabilities/{capabilityId}/execute` | 通用能力执行入口（如 survey） | 二阶段（未实施） |
| `GET` | `/im/bot/agent-token` | 签发短期凭证（鉴权加固，可选） | 可选后续 |

### 前端 → 大模型代理（经网关）

| HTTP | 路径 | 说明 |
|------|------|------|
| `POST` | `/api/agent/model/stream` | 前端 agent 经此调 LLM（web-api 承接，密钥在服务端，同源+网关鉴权，同子系统B） |

### 对现有接口的处理

`ImWebSocketController.handleChatMessage` / `handleGroupMessage` **不做机器人路由判断**（v3：agent 在前端，后端不触发）。机器人消息作为普通 `ImMessage` 入库。

---

## 七、开发优先级与里程碑

整体分两阶段：**第一阶段=个人助理，第二阶段=群聊助手**，与 [im-bot-mcp-capability.md](./im-bot-mcp-capability.md) 第七节一致。

### 【第一阶段】个人助理

#### Phase 1：Java 基础设施（✅ 已完成）

- [x] `OneTimePageDao` / `OneTimePageManager` / `OneTimePageController`（控制器现挂 `/page/onetime`）
- [x] `ImMessageManager.sendBotMessage` / `sendBotGroupMessage` + `ImBotConstants`（类已删，常量内联 `ImMessageManagerImpl`）
- [x] `GET /im/meta/user-tools` 及过滤参数、`ImUserToolDao`、`McpToolBuilder`（后整体并入 DDE 域：`/dde/meta/mcp-tools*` + `dde/utils/McpToolBuilder`）

#### Phase R0：回退后端机器人路由（✅ 已完成）

- [x] `ImWebSocketController` 删除机器人消息判断（agent 在前端，后端不触发）

#### Phase R1：前端 agent runtime 骨架

- [ ] `apps/im` 加依赖（`@local/claude-code-agent-core`/`web`、`@shenbi/engine`/`schema`）+ vite `/api/agent` 代理
- [ ] `src/agent/` 组装 runtime（proxyModel + memoryStorage + manualPermission + stub workspace）
- [ ] 跑通"发消息 → agent 纯文本流式回复"（先不接工具）

#### Phase R2：IM 工具集 + 页面生成

- [ ] `searchUserTools` / `getApiSchema` / `generateOneTimePage` 工具
- [ ] system prompt 注入 PageSchema 生成规范
- [ ] 跑通"我要请假 → 查接口 → 生成 OneTimePage → 发 genPage 消息"

#### Phase R3：genPage 渲染 + 提交闭环

- [ ] `MessageBubble` genPage 分支（`@shenbi/engine` 渲染）
- [ ] 表单提交 → 业务接口 → `POST /im/onetime/{pageId}/accept`
- [ ] `extProps` 结构扩充（description/required/enumValues），覆盖联调示例接口

**第一阶段验收：** 用户私聊说"我明天要请假"，助理通过 `/im/meta/user-tools` 找到请假接口、生成预填表单、确认后成功提交。

### 【第二阶段】群聊助手

#### Phase 4：通用能力 + 群聊

- [ ] `PlatformCapability` 数据模型 + 管理界面（capability.md 第二节）
- [ ] `GET /im/meta/capabilities` + `POST /im/capabilities/{id}/execute`
- [ ] 预置 `survey` 能力实现（生成 OneTimePage + 群发 + 汇总通知）
- [ ] 前端 agent 群聊模式（工具集含通用能力）+ @机器人 检测

**第二阶段验收：** 管理员可界面新增通用能力（无需改代码）被机器人识别；survey 走完"发起→填写→汇总→通知管理员"全流程。

### 可选后续

#### Phase R4：鉴权加固

- [ ] `GET /im/bot/agent-token`（Java 签发短期凭证）
- [ ] web-api 加校验中间件（需确认 vendored 维护策略）
- [ ] 前端 `createProxyModelAdapter` headers 注入凭证

---

## 八、关键依赖与风险

| 风险点 | 说明 | 缓解措施 |
|---|---|---|
| **workspace 硬依赖** | runtime 无条件调 `workspace.cwd()` | 极简 stub workspace 绕开，不引 editor VFS；不注册文件工具 |
| **web-api 无应用层鉴权** | `/api/agent/model/stream` 靠同源+网关 | 第一阶段沿用子系统B 模式；多用户/公网时做 Phase R4 加固 |
| **LLM 网络访问** | web-api 需访问 Anthropic/OpenAI，内网需代理 | 配置代理；或本地大模型（Ollama） |
| **PageSchema 嵌入渲染** | `@shenbi/engine` 能否嵌入 IM 气泡 | R3 先验证可行性 |
| **机器人响应延迟** | agent 工具循环 5~15 秒 | 立即回"思考中..."占位气泡 |
| **接口权限** | agent 可能越权 | `/im/meta/user-tools` 严格按 `F_ROLE_POWER` 过滤；提交时业务接口二次鉴权 |

---

## 九、与现有能力的关系

本方案**最大化复用**平台已有能力，不重复造轮子：

| 能力 | 复用对象 | 用途 |
|---|---|---|
| Agent runtime | `@local/claude-code-agent-core`（browser 入口） | 前端 agent 主循环，脱离 editor VFS 组装 |
| 浏览器模型适配器 | `@local/claude-code-agent-web` 的 `createProxyModelAdapter` | 前端 → web-api LLM 代理，headers 可注入鉴权 |
| LLM 代理 | `web-api` 的 `/api/agent/model/stream` | 大模型调用，密钥在服务端 |
| PageSchema 渲染 | `@shenbi/engine` | 前端渲染一次性表单 |
| IM 消息通道 | `ImWebSocketController` / `ImMessageManager` | 消息收发（含 sendBotMessage） |
| 业务 API 描述 | `OptApiInfo`（optDesc/extProps） | 生成 MCP Tool 描述（`/im/meta/user-tools`） |

> **不复用** `createLocodeRuntimeHost`（`locode-bridge`）：它绑定 IndexedDB + editor VFS，适合编辑器场景，不适合服务端/IM 场景。IM agent 直接用 core 底层组装。

---

## 十、参考文件

| 文件 | 用途 |
|---|---|
| [im-bot-mcp-capability.md](./im-bot-mcp-capability.md) | MCP 能力描述接口设计（user-tools + capabilities） |
| [../../mcp/Description/01-architecture.md](../../mcp/Description/01-architecture.md) | 子系统 B（应用内 Agent Runtime）架构参考 |
| `locode-www/vendor/claude-lib/packages/core` | 前端 agent runtime（browser 入口，IM agent 组装基础） |
| `locode-www/vendor/claude-lib/packages/web` | `createProxyModelAdapter` 等浏览器适配器 |
| `locode-www/vendor/claude-lib/apps/web-api` | LLM 代理服务（`/api/agent/model/stream`） |
| `locode-www/apps/im` | IM React 前端（agent 落地处） |
| `locode-www/packages/schema`（`@shenbi/engine`/`schema`） | PageSchema 渲染引擎 |
| `locode-platform-core/.../im/po/ImMessage.java` | IM 消息结构（contentType=genPage） |
| `locode-platform-core/.../page/po/OneTimePage.java` | 一次性页面 PO |
