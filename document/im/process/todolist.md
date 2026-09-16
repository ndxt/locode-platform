# IM机器人开发

## 业务目标
1. 在个人和机器人聊天, 可以要求AI根据用户的需求生成一次性的任务（页面），比如：用户说我明天要请假，AI搜索后台的请假接口，根据接口生成一个请假页面，并且填写好已经收集的信息，用户只要补充一点内容确认就可以完成请假了。
2. 群聊中，机器人可以生成一次性调查问卷，供群成员填写，填写完成后，机器人会自动将填写的问卷发送给管理员，管理员可以查看问卷，并给出反馈。

## 实现的方式
1. 个人聊天
利用document/mcp/Description/01-architecture.md中子系统B的能力，调用后台当前人员可以访问（权限范围内）的所有接口，生成的MCP上下文供agent使用。根据用户聊天的内容自动生成页面。

2. 群聊中
平台会提供一定范围通用的接口（比如：问卷），供agent 使用。

3. 生成页面放入到 locode-platform-core/src/main/java/net/locode/platform/page/po/OneTimePage.java 对象中； 并生成内容为 genPage 的 locode-platform-core/src/main/java/net/locode/platform/im/po/ImMessage.java 消息发送给对应的聊天窗口

## 优化设计
用户权限 API 的 MCP 描述接口
这个不需要基于现有代码，获取"当前用户有权访问的所有业务 API"：而是在后台单独实现一个接口 或用用户的有权访问的api并 组装 MCP Tool 描述文件。
并请仔细考虑应用场景，是否可以添加一些过滤条件来减少描述文件的大小。比如：只需要某个业务系统额接口列表

**已落地：** 见 [im-bot-mcp-capability.md](../Description/im-bot-mcp-capability.md) 第三节。
新建 `ImUserToolDao` 做一次性关联查询（角色→权限→API详情），不拼接 `canAccessApplications`/`currentUserOptPowers`。
`GET /im/meta/user-tools` 支持 `applicationId`/`moduleId`/`apiTag`/`taskType`/`keyword` 过滤 + `detail=summary|full` 两级详略度。
（2026-09-16 注：`im/meta` 包后已删除，接口并入 DDE 域 `/dde/meta/mcp-tools*`。）

## 制定计划
分步完成
一阶段：制作个人聊天（个人助理）相关部分
二阶段：群聊助手相关部分

**已落地：** 见 [im-bot-design.md](../Description/im-bot-design.md) 第七节、[im-bot-mcp-capability.md](../Description/im-bot-mcp-capability.md) 第七节。
第一阶段 = Phase 1~3（Java 基础设施 + 前端 agent 组装 + 前端联调，v3 纠偏后 agent 在前端浏览器，无 Node agent 服务），第二阶段 = Phase 4（群聊助手，依赖 `PlatformCapability`）。

## 架构修正（v2，2026-07-01）

核实代码后修正了两处根本性问题：

1. **定位**：群聊场景是"群聊助手"（调用平台通用能力，问卷只是其一），不是"群聊问卷"。
2. **架构（v3，已纠正）**：agent 运行在**前端浏览器**（apps/im，React），复用子系统B 模式：
   - 用 `@local/claude-code-agent-core`（browser 入口）+ `createProxyModelAdapter` 在前端组装 agent runtime
   - 大模型经 web-api 的 `/api/agent/model/stream`（密钥在服务端，同源+网关鉴权）
   - 后端只做记录与存储（OneTimePage CRUD、`/im/meta/user-tools`、sendBotMessage），不跑 agent、不调 LLM
   - 不复用 `createLocodeRuntimeHost`（绑定 editor VFS），用 core 底层 + 极简 stub workspace 组装

   详见 [im-bot-design.md](../Description/im-bot-design.md) 第二节 2.0/2.3、第三节。


## 实现方式偏差（v2→v3 纠偏记录）

机器人 agent 的实现方法要充分利用现有子系统B（[../../mcp/Description/01-architecture.md](../../mcp/Description/01-architecture.md)）：agent 在**前端**处理，IM 前端界面中用户点击机器人时，消息和页面生成等由前端处理，后端主要作为记录和存储。

> 2026-09-16 注：以上 v3 架构说明待修订——应用运行端现已存在**服务端**工具循环（AgentBubble → web-api `runtimeAgent.ts`），2026-09-15 的 [optAgent 提案](./optAgent/README.md)建议业务助手改走"扩展 Node Runtime"路线，详见 [im-bot-design.md](../Description/im-bot-design.md) 文首状态复核。

v2 曾设计"后端 WebSocket 检测机器人 → 转发到 Node agent 服务"，与子系统B 的"前端 agent"模式不一致。v3 已纠正：

- ✅ `ImWebSocketController` 的机器人路由判断已回退（Phase R0）—— 机器人消息作为普通 ImMessage 入库
- ✅ `im-bot-design.md` 架构章节已重写为"前端 agent + 后端记录存储"
- ⏳ 待办：前端 agent runtime 组装（Phase R1~R3，详见 design.md 第七节）
