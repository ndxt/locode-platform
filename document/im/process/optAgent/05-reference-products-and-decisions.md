# 05 同类产品、协议与设计决策

> 检索与核对日期：2026-09-15。以下只引用官方产品文档和官方协议资料。产品能力说明与 LOCODE 的设计推断分开；不以宣传或单个演示证明准确率、权限可靠性或“全部工作均可自动完成”。

## 1. 同类产品参考

### 1.1 Microsoft Copilot Studio：按意图选择工具与补参数

**公开能力：** 生成式编排根据描述选择工具、主题和知识来源，可使用多个能力，并向用户询问缺失输入；官方也说明会话上下文和模型可能影响选择及回复行为。[官方文档](https://learn.microsoft.com/en-us/microsoft-copilot-studio/advanced-generative-actions)

**LOCODE 的借鉴：** 用途描述和输入契约是业务选择的基础；把澄清、参数收集与工具调用连起来。对于规则明确的审批和业务步骤，继续使用已有 DDE/工作流，模型负责识别入口与补信息。这是架构推断，不是复制其产品实现。

### 1.2 Palantir AIP Chatbot Studio：对象、工具与应用状态

**公开能力：** 官方当前称 AIP Chatbot Studio，并说明原名为 AIP Agent Studio；助手结合本体、文档和自定义工具，可嵌入应用支持带上下文的读写工作流。[官方概览](https://www.palantir.com/docs/foundry/chatbot-studio/overview)

**LOCODE 的借鉴：** 业务对象、语义和可执行动作需要关联到应用上下文。已有本体可用于解释动作和查找实现，但不因此新建完整对象运行平台。LOCODE 保持本体可选，业务规则由已发布 API 和流程执行。

### 1.3 Snowflake Cortex Analyst：语义层与验证问题

**公开能力：** Cortex Analyst 用业务语义视图中的逻辑表、维度、指标和关系帮助生成 SQL；Verified Query Repository 维护问题与经验证查询的对应关系。[语义说明](https://docs.snowflake.com/en/user-guide/snowflake-cortex/cortex-analyst)、[验证查询](https://docs.snowflake.com/en/user-guide/views-semantic/verified-query-repository)

**LOCODE 的借鉴：** 表结构之外应有轻量统计口径和正确问题集。优先复用已验证统计 API、参数模板，再扩展 SQL；正确率通过固定数据和基准结果衡量，不以“SQL 可以执行”代替。

### 1.4 Databricks Genie：受组织的数据空间与结果解释

**公开能力：** Genie Space 提供对业务数据的会话式探索；来自空间维护者提供的可信查询/函数的回答可显示 Trusted asset 标识，并提供 SQL 逻辑说明。[官方使用说明](https://docs.databricks.com/aws/en/genie/talk-to-genie)

**LOCODE 的借鉴：** 问数按已准入应用数据集限定范围，并显示口径和来源。可信模板命中、自由生成和待确认口径应可区分；来源标签不代表结果无需业务核对。

## 2. 与生成式交互相关的协议

| 协议/模式 | 官方定义的职责 | LOCODE 建议 |
| --- | --- | --- |
| MCP Tools | 工具发现和调用；输入/可选输出 Schema；annotations 为提示 | API 继续作为执行能力，明确实际权限与参数映射；标准协议与内部摘要发现 API 分层。[来源](https://modelcontextprotocol.io/specification/2025-11-25/server/tools) |
| MCP Elicitation | 服务端经客户端请求补充用户信息，支持表单和 URL 模式 | 可用于对外 MCP 场景的参数补充；不把 accept 当作交易成功；复杂业务界面由 Surface/页面承载。[来源](https://modelcontextprotocol.io/specification/2025-11-25/client/elicitation) |
| MCP Apps | 工具关联交互 UI 资源，宿主加载界面并与工具通信；通过受约束的 iframe 等机制隔离 | 当需要把 LOCODE 能力嵌入外部 MCP 宿主时建设适配；需宿主支持、能力协商与安全桥接。[来源](https://modelcontextprotocol.io/extensions/apps/overview) |
| A2UI | 声明式 UI 协议，Agent 请求客户端可信组件目录中的组件，由客户端渲染 | 借鉴有限组件目录、结构与数据分离；内部仍复用 LOCODE Schema/engine，不同时建立两套页面事实源。[来源](https://a2ui.org/introduction/what-is-a2ui/) |

这些层可组合：工具负责数据和动作，交互协议负责参数与展示，宿主负责渲染及用户操作。仅引入其中一个协议，不能自动得到 LOCODE 的业务语义、事务或权限一致性。

### 2.1 本仓旧 MCP 规范应澄清的细节

以下作为 P0 评审输入，本次不直接修改原规范：

1. **summary 仅作内部发现。** 正式工具声明仍需 inputSchema。
2. **名称约束。** 该固定版本建议 1～128 字符、服务器内唯一；仓库的 64 字符可保留为兼容约束，ID 前缀仍应查重。
3. **annotations 是提示。** LOCODE 的确认、权限与副作用规则由审核后的业务配置决定。
4. **输出一致。** structuredContent 应符合声明的 outputSchema；LOCODE 包装对象与 data 解包须固定。

依据：[MCP Tools 固定版本](https://modelcontextprotocol.io/specification/2025-11-25/server/tools)。新实现应冻结所用版本和客户端能力，避免跟随浮动 draft 默认改变行为。

Elicitation 规范禁止在表单模式请求密码、API Key、access token 等秘密，敏感授权使用其 URL 模式。LOCODE 业务表单同样不应让模型收集会话凭证；应用现有登录认证独立处理。[官方安全说明](https://modelcontextprotocol.io/specification/2025-11-25/client/elicitation)

## 3. 设计决策记录

| 决策 | 推荐选择 | 原因与替代方案 |
| --- | --- | --- |
| D01 产品入口 | 扩展已有 AgentBubble；IM 共享业务能力 | 已有真实运行组件，便于应用开发者选择；不另建孤立 AI 门户 |
| D02 编排位置 | 复用已有 Node Runtime，Java 保持业务权威 | 当前代码比早期 IM v3 文档更完整；浏览器路线可选，但需要明确迁移与成本，不双建 |
| D03 可执行能力 | 动态权限目录 + 应用 allowlist | 工具集是用户权限的子集；静态 toolSet 引用 API，不复制参数与业务定义 |
| D04 本体 | 可选语义增强，读取合格发布快照 | 支持无本体应用；动作有绑定才可运行；不恢复独立本体运行框架 |
| D05 UI | 有限 FormSpec/ChartSpec → 可信适配 → 既有渲染器 | 一般 PageSchema 有脚本能力；直接渲染任意模型 JSON 不足以建立边界 |
| D06 业务提交 | 具体操作实例 + 原业务校验 + 幂等/核对回执 | 防重复副作用与假成功；不把 OneTimePage.accept 当事务 |
| D07 SQL | API/模板优先，受控 QueryPlan 编译 SQL | 先解决指标和权限，再增加表达能力；开发者 SQL 工具不向业务用户开放 |
| D08 图表 | 复用应用端 @ant-design/charts | 已有组件和测试；只有真实缺口才增加其他绘图库 |
| D09 检索 | 应用范围、关键词、同义词先行 | 工具规模与召回实测不足后才引入向量检索，不预建全平台索引 |
| D10 长任务 | 复用 DDE JobRun/工作流 | 耐久业务状态不能依赖浏览器、SSE 或 Node 内存 |
| D11 发布方式 | 每个能力单独灰度、可降级 | 导航/API 问数可先独立使用，SQL 不成为整项工程的阻塞项 |

## 4. 暂不投入的方向

- 为全部终端用户开放任意数据库表、自由 SQL 写操作、任意 HTTP 或浏览器自动点击。
- 让 Agent 在生产会话中临时生成并发布 API、修改表结构或编辑权限。
- 第一阶段建设通用多 Agent 平台、图数据库、第二套本体运行引擎、完整 BI 指标平台或全局策略中心。
- 同时引入新的表单引擎、图表引擎、聊天产品和工作流引擎。
- 用个人页面 creator 权限直接支撑群共享，或以用户给出的“我有权限”替代后台检查。

这些方向的部分能力可能有后续价值，应由真实业务需求和阶段评估单独启动。

## 5. 最终建议

先把平台已有“描述、执行、渲染、消息”连接为一个可验证的业务闭环，再扩展元数据驱动的分析和持续会话。LOCODE 的差异化价值在于：应用开发者发布业务能力时，可以同时交付可导航、可对话、可收集参数和可解释结果的运行契约；用户在同一工作空间选择最适合当前任务的交互方式。

这条路线能逐步改变应用组织方式，也能在每个阶段测量收益、发现缺口并控制投入。
