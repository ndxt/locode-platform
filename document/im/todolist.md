# IM机器人开发

## 业务目标
1. 在个人和机器人聊天, 可以要求AI根据用户的需求生成一次性的任务（页面），比如：用户说我明天要请假，AI搜索后台的请假接口，根据接口生成一个请假页面，并且填写好已经收集的信息，用户只要补充一点内容确认就可以完成请假了。
2. 群聊中，机器人可以生成一次性调查问卷，供群成员填写，填写完成后，机器人会自动将填写的问卷发送给管理员，管理员可以查看问卷，并给出反馈。

## 实现的方式
1. 个人聊天
利用document/mcp/01-architecture.md中子系统B的能力，调用后台当前人员可以访问（权限范围内）的所有接口，生成的MCP上下文供agent使用。根据用户聊天的内容自动生成页面。

2. 群聊中
平台会提供一定范围通用的接口（比如：问卷），供agent 使用。

3. 生成页面放入到 locode-platform-core/src/main/java/net/locode/platform/page/po/OneTimePage.java 对象中； 并生成内容为 genPage 的 locode-platform-core/src/main/java/net/locode/platform/im/po/ImMessage.java 消息发送给对应的聊天窗口

## 优化设计
用户权限 API 的 MCP 描述接口
这个不需要基于现有代码，获取"当前用户有权访问的所有业务 API"：而是在后台单独实现一个接口 或用用户的有权访问的api并 组装 MCP Tool 描述文件。
并请仔细考虑应用场景，是否可以添加一些过滤条件来减少描述文件的大小。比如：只需要某个业务系统额接口列表

**已落地：** 见 [im-bot-mcp-capability.md](./im-bot-mcp-capability.md) 第三节。
新建 `ImUserToolDao` 做一次性关联查询（角色→权限→API详情），不拼接 `canAccessApplications`/`currentUserOptPowers`。
`GET /im/meta/user-tools` 支持 `applicationId`/`moduleId`/`apiTag`/`taskType`/`keyword` 过滤 + `detail=summary|full` 两级详略度。

## 制定计划
分步完成
一阶段：制作个人聊天（个人助理）相关部分
二阶段：群聊助手相关部分

**已落地：** 见 [im-bot-design.md](./im-bot-design.md) 第七节、[im-bot-mcp-capability.md](./im-bot-mcp-capability.md) 第七节。
第一阶段 = Phase 1~3（Java 基础设施 + Node agent 服务 + 前端联调），第二阶段 = Phase 4（群聊助手，依赖 `PlatformCapability`）。

## 架构修正（v2，2026-07-01）

核实代码后修正了两处根本性问题：

1. **定位**：群聊场景是"群聊助手"（调用平台通用能力，问卷只是其一），不是"群聊问卷"。
2. **架构**：agent 不在 Java 后端新写，而是复用平台已有的 Node agent 生态：
   - Java 后端零 LLM 能力，新写 agent = 重复造轮子
   - 已有 `@local/claude-code-agent-runtime`（服务端 runtime）、`web-api`（LLM 代理 `/api/agent/model/stream`）、`@shenbi/ai-agents`（含 `pageBuilderOrchestrator`，⚠️源码待确认）
   - IM 前端是 React（`apps/im`），不是 Vue

   新三层架构：Java（消息通道+业务能力+MCP描述接口）/ Node agent 服务（落地 `apps/ai-api`）/ React 前端（渲染 genPage）。详见 [im-bot-design.md](./im-bot-design.md) 第三节。

   ⚠️ 不复用浏览器端子系统 B（`locode-bridge` 的 `createLocodeRuntimeHost`），它绑定 IndexedDB + 编辑器 VFS，不适合服务端 IM 场景。
