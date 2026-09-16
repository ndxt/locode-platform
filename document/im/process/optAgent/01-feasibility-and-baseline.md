# 01 可行性与现状核对

> 本文区分“已有源码”“文档设想”和“本次建议”。2026-09-15 进行静态核对，未启动服务、访问业务数据库或执行真实业务请求。

## 1. 为什么可行，难点在哪里

LOCODE 的低代码描述不是纯展示材料：发布后的 API 和工作流能执行，页面 Schema 能渲染，表结构能被结构化读取。这使模型可以选择平台已经存在的能力，并由确定性程序负责校验和执行。

| 方向 | 可行性判断 | 真正的难点 | 建议方式 |
| --- | --- | --- | --- |
| 业务页面导航 | 高，适合作为第一交付 | 从用户说法映射到正确页面和业务对象 | 发布页面用途、参数和动作绑定；复用应用路由 |
| 动态参数表单 | 高，简单操作收益明显 | 参数 Schema 不等于完整业务表单；缺少字典、关联选择、跨字段校验 | 契约生成表单骨架，模型预填；复杂业务优先已有页面 |
| 自动业务调用 | 有条件可行 | 权限、业务状态、幂等、超时结果不明、多步骤事务 | 受控调用入口 + 原业务校验 + 持久回执 |
| 统计 API 问数 | 高，适合优先建设 | 识别统计用途及口径，正确理解返回结构 | API 输出描述 + 指标标注 + 结果集适配 |
| 元数据驱动 SQL | 中，必须限定范围 | SQL 能运行不等于统计正确；行列权限与多表关联复杂 | 限定数据集、已确认指标、查询计划编译和执行预算 |
| 单会话工作台 | 可逐步达成 | 长期上下文、跨页面状态、多端恢复、任务并发和用户认知 | 对话 + 任务卡 + 嵌入工作区；成熟后扩展多步骤能力 |

## 2. 四项基础及额外可复用资产

| 基础 | 已有事实与边界 | 本方案如何使用 |
| --- | --- | --- |
| 平台架构 | DDE、页面、工作流、资源元数据已有独立发布和执行链路 | 通过正式运行入口调用，不把应用开发工具交给业务用户 |
| MCP 描述 | `/dde/meta/mcp-tools/*` 已有实现；新版规范和代码存在部分差异 | 作为用户业务 API 的唯一描述来源，扩展用途和 UI/统计元数据 |
| 表结构元数据 | `MetaTable`、`MetaColumn`、`MetaRelation` 等可供读取 | 生成候选数据语义；只有业务用户获准的数据集才进入问数上下文 |
| 本体 | 发布快照、上下文过滤和工件绑定已有代码；设计侧动作可无实现 | 用于术语、关系、动作候选；执行仍落到已发布 API 或流程 |
| IM | 消息、STOMP、机器人消息、一次性页面存储可复用 | 作为助手入口与任务通知通道，复用业务助手契约 |
| 应用运行端 | `apps/applications` 已注册 `AgentBubble` 和 `Chart.Line/Column/Bar/Pie` 等 | 优先扩展现成组件，不从零建设聊天和图表 |
| Node 应用助手 | `runtimeAgent.ts` 与 `server.ts` 已有会话、工具集、模型流、待确认调用及 DDE 执行 | 作为新业务助手推荐的编排基础，补用户身份、持久化、动态发现和交互契约 |

依据：[平台架构](../../../platform/Description/architecture.md)、[MCP 规范](../../../dde/Description/doc-mcp/03-mcp-tools-spec.md)、[本体方案（核对版本）](https://gitlab.centit.com/ctm/products/locode-platform/-/blob/41c637fc72dc645ab33dccb2a8cb52b379c4a9e7/document/model-design/process/ontology-enhancement-proposal.md)、[IM 方案](../../Description/im-bot-design.md)。

## 3. 必须正视的文档与实现差异

以下是本方案的研发输入，不是已经通过线上复现的完整安全审计。尤其不能把文档的勾选状态当成生产可用证据。

| 编号 | 静态核对发现 | 对本次方案的影响 |
| --- | --- | --- |
| B01 | IM 文档写 `/im/meta/user-tools`，源码入口是 `/dde/meta/mcp-tools` | 新组件以实际 DDE 入口为准，不新增平行 IM 工具目录 |
| B02 | IM 文档写 `/im/onetime`，`OneTimePageController` 实际映射 `/page/onetime` | 按真实路由联调；部署前缀由客户端适配，不由模型拼接 |
| B03 | MCP 文档仍写“暂不实现”，但 `McpToolBuilder` 已有语义命名、输出 Schema、annotations 和多种 detail | 做差异补齐，不按旧文档整套重建 |
| B04 | `buildInputSchema()` 当前遍历 `params`，未拼 `requestBody`；对象及复杂约束转换仍不完整 | 简单参数工具可试点；复杂表单前须补齐并验证正文/参数映射 |
| B05 | 工具列表支持 cursor，但控制器无 limit，查询未限行；`totalCount` 是本次返回数，非规范中的总匹配数 | 大应用接入前补稳定分页和服务端硬上限；不能靠前端截断 |
| B06 | `getUserTool()` 仅登录注解后调用 `getApiById(id)`；该查询只过滤 ID 与未删除，未像列表一样传入用户角色、租户与发布约束 | 将详情发现权限与列表统一；低权限直取其他工具详情是 P0 必测反例 |
| B07 | `acceptOneTimePage()` 调用 `markAccepted`，未执行业务、核对业务结果或提供调用幂等记录 | `isAccept=true` 不能解释为“业务成功”；写操作必须有可信回执 |
| B08 | `OneTimePage` 获取和确认当前以 creator 校验为主；未见完整应用会话、过期和群成员访问模型 | 私聊先行；补租户/应用关联和有效期；不能直接作为可共享任务卡 |
| B09 | `apps/im` 的 `ChatPanel` 仍发普通消息，`MessageBubble` 忽略非 text 内容 | IM Agent 与 genPage 闭环不能按已完成估算 |
| B10 | 应用端 `AgentBubble` 调 `/api/agent/runtime/sessions` 与消息流；Node `streamRuntimeAgentModel` 实际进行模型工具循环 | 当前仓库已超出早期“所有 Agent 都在浏览器”的描述 |
| B11 | Node Runtime 已有 profile/toolSet、pendingToolCall；sessions/messages 在内存 Map，持久状态接口主要保存配置 | 可复用协议和 UI，但跨进程恢复、并发和任务回执需补齐 |
| B12 | Node `readRuntimeUserId()` 读取身份请求头，缺省为 anonymous；是否由可信网关清洗注入需部署核查 | 业务助手不能依赖任意客户端身份头或 anonymous 共用会话；身份贯穿是上线前置条件 |
| B13 | 通用 `PageSchema` 引擎支持脚本与表达式，存在 `new Function` 执行路径 | JSON Schema 合法不等于动态页面安全；必须限制生成内容的可执行能力 |
| B14 | 运行端已有 `@ant-design/charts` 组件；页面导航已有 pageId/params 路由适配 | 优先复用，不强制引入 ECharts 或另一套页面路由 |
| B15 | 现有应用助手工具集主要按 profile/toolSet 配置；执行适配中仍有按请假工具 ID 特判参数的代码 | 动态用户工具发现尚需接入；试点业务规则应归到元数据/业务接口，不能扩散工具名特判 |

### 3.1 精确代码入口

- [ApiMetaController](../../../../locode-platform-core/src/main/java/net/locode/platform/dde/controller/ApiMetaController.java)、[ApiMetaDataServiceImpl](../../../../locode-platform-core/src/main/java/net/locode/platform/dde/service/impl/ApiMetaDataServiceImpl.java)、[McpToolBuilder](../../../../locode-platform-core/src/main/java/net/locode/platform/dde/utils/McpToolBuilder.java)：发现、详情、输入输出转换。
- [RunApiController](../../../../locode-platform-core/src/main/java/net/locode/platform/dde/controller/RunApiController.java)、[DoApiController](../../../../locode-platform-core/src/main/java/net/locode/platform/dde/controller/DoApiController.java)：正式运行和角色鉴权。新入口不能直接调用底层引擎而漏掉 `judgePower` 等保护。
- [OneTimePageController](../../../../locode-platform-core/src/main/java/net/locode/platform/page/controller/OneTimePageController.java)、[OneTimePageManagerImpl](../../../../locode-platform-core/src/main/java/net/locode/platform/page/service/impl/OneTimePageManagerImpl.java)：一次性页面与接受标记。
- [IM ChatPanel](../../../../locode-www/apps/im/src/components/ChatPanel/index.tsx)、[IM MessageBubble](../../../../locode-www/apps/im/src/components/MessageBubble/index.tsx)：IM 接入缺口。
- [AgentBubble](../../../../locode-www/apps/applications/src/runtime/agent/AgentBubble.tsx)、[应用助手客户端](../../../../locode-www/apps/applications/src/runtime/agent/agent-runtime-client.ts)、[组件注册](../../../../locode-www/apps/applications/src/runtime/runtime-component-registry.tsx)：应用助手与图表基础。
- [Node Runtime](../../../../locode-www/vendor/claude-lib/apps/web-api/src/runtimeAgent.ts)、[模型和工具执行](../../../../locode-www/vendor/claude-lib/apps/web-api/src/server.ts)：现有服务端编排和 DDE 适配。
- [运行页面路由](../../../../locode-www/apps/applications/src/runtime/runtime-router.ts)、[工作流页面桥接](../../../../locode-www/packages/editor-plugins/workflow/src/flow/task-page-link.ts)：已有页面和办理页导航模式。
- [动作执行器](../../../../locode-www/packages/engine/src/runtime/action-executor.ts)、[表达式编译器](../../../../locode-www/packages/engine/src/compiler/expression.ts)：生成界面的执行边界。

## 4. Agent 运行位置：明确选择，避免同时新建两套

### 4.1 两条可行路线

| 选择 | 优点 | 代价与边界 |
| --- | --- | --- |
| A：扩展现有应用 Node Runtime，前端负责交互（推荐） | `AgentBubble`、会话协议、工具循环已有代码；应用与 IM 易共享；身份、限额和运行记录可集中治理 | 需明确修订早期 IM v3 定位；补可信用户委托、持久化、并发控制；服务端有状态不自动意味着耐久任务 |
| B：按 IM v3 在浏览器组装 Runtime，Node 仅代理模型 | 保持旧 IM 方案；更贴近当前页面交互；可复用底层浏览器 Agent 能力 | IM 尚需完整接线；应用端既有服务端助手需做适配或迁移；关页中断推理，恢复仍依赖后端记录 |

本提案选 A 作为估算与阶段计划基线，原因是已有真实消费方和可扩展实现。**这属于本次设计建议，不声称旧 IM 文档已经改为服务端方案。** 阶段 0 应更新有效架构说明，确定唯一业务编排所有者。若平台决定坚持 B，则保留后续所有业务/界面/问数契约，只替换编排适配器并重估工期；不同时投资两套业务策略。

设计期神笔 Max/Mini 与应用业务助手是不同权限场景。可复用模型适配和基础协议，但不把设计侧文件、草稿执行、建表或任意 SQL 工具开放给终端用户，也不默认把独立应用助手等同于 Max/Mini 引擎。

### 4.2 三方职责

- **前端**：收集用户输入、展示过程与任务卡、编辑参数、嵌入页面、跳转和交互回传。
- **Node Agent**：理解目标、发现候选、编排工具请求、选择界面、生成解释；处理有限推理循环。
- **Java 平台**：解析当前用户与租户、确定可执行范围、校验参数和契约、执行正式 DDE/流程、执行受控查询、保存可信业务回执。

即使选浏览器路线，Java 的业务职责不变。权限和成功判断不能迁移进提示词或前端按钮逻辑。

## 5. 与本体方案的关系

本体已有明确约束：一个事实一份、模型可选、动作可以先于实现、独立本体运行时暂缓。本方案遵循这些约束：

1. 原模型负责对象、关系和动作业务语义；运行端只取合格发布快照的必要摘要，保留来源和版本。
2. 本体动作只有绑定到已发布、允许暴露、当前用户可调用的业务实现，才转成可执行候选；其余显示“尚未接入”，不能临时造 API ID。
3. 本体安全声明用于说明和辅助筛选，DDE/工作流的授权及业务状态校验具有最终决定权。
4. 无本体应用依靠 API 用途、页面绑定和轻量指标描述完整运行。指标口径也可直接在问数数据集维护，不强迫建本体。
5. 仅为此次真实的提交和恢复需求补执行记录，不恢复被删除的对象/动作派生表、独立本体执行器、图数据库或通用 Function 框架。

原本体上下文服务的设计期权限未必适合普通业务用户。应输出面向业务用户的最小运行视图，不能把开发者可读模型正文的权限直接复用为业务用户授权。

## 6. 可行性的前置条件

- 至少一组 API 的输入、输出、成功语义和业务对象关联能被确认。
- 页面和 API 已发布，开发者明确助手可使用范围。
- 用户身份从入口到 DDE、数据源和历史读取全程可验证。
- 写操作有业务幂等或可核对结果的办法；不能核对的非幂等接口先走人工页面。
- SQL 阶段有独立的问数准入与受控数据集，不能由“用户会用某个 API”推导出“可以查询它使用的全部表”。

这些条件满足后可逐项扩大覆盖率，无需等待平台所有应用完成元数据治理。
