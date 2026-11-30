# 低代码平台与 AI Agent 产品复核

2026-11-10 按可观察的用户任务选取了 17 组样本，包括企业应用搭建器、业务 Agent 平台和预览部署工具。产品组合按一组计算，例如 Power Apps 与 Copilot Studio。2026-11-11 针对采购比较补查了泛微和致远互联，合计 19 组资料样本。两次都没有进行竞品租户内同题实测。

本次重新检索并打开产品手册、版本公告、厂商开源资料和技术负责人的演讲材料。表中“支持”表示相应来源写明了入口和行为。未开通竞品租户、未用同题运行，故未给产品打综合分。来源无发布日期时以本次查阅日为准；预览、许可和环境条件在影响判断时单列。[ShenBi 同维度对照](positioning.md) · [下一步行动](direction.md)

## 能否从需求生成工件，再修改已有应用？

| 产品 | 用户可以做什么 | 比较时应保留的边界与来源 |
| --- | --- | --- |
| 网易 CodeWave | 技术负责人展示了把 PRD 澄清为结构化需求、确认设计、拆分任务、生成 NASL 和预览页面的流程，也讨论了存量应用的逆向分析。 | 证据是厂商署名的技术演讲。可确认技术路线；任意阶段回退后是否精确保留无关人工修改，以及交付工时，需要另外测试。[QECon 议题](https://qecon.com.cn/Spec-Driven_Development-SH2026) · [2026-06-10 厂商演讲稿](https://mcp.csdn.net/6a3a585010ee7a33f28148e8.html) |
| 明道云 HAP · Mingo | 用户可上传材料、回答设计问题，预览和调整方案；确认前可见预计信用点，确认后分步创建应用。在已有应用内新建工作表时可先核对字段和关联，创建后选择关联目标。 | 搭建与业务执行有各自入口。运行时可按角色提供记录详情的 AI 动作，选择记录上下文、按当前用户权限调工具，并可要求写前确认。[Mingo 搭建手册](https://help.mingdao.com/ai/mingo/) · [记录 AI 动作](https://help.mingdao.com/ai/ai-action/) |
| 钉钉宜搭 | 可在现有应用中从 Excel、图片或对话创建普通表单、流程表单。填报技能可限定识别字段；遇到动态默认值时引导用户进入实际表单核对。 | 这两份手册分别证实建表单与填表单。复杂审批的分支、权限、发布和终态须按独立任务比较。[智能表单](https://docs.aliwork.com/docs/yida_support/_12/cizng12zapm1kbaf/gdwzp5pb7t1368cv) · [智能表单填报](https://docs.aliwork.com/docs/yida_support/_12/du6zs1ze7inyxws3/aqo3zzi1k7ysk3ag) |
| Microsoft Power Apps Plans + Copilot Studio | 从业务描述、流程图或旧应用截图制订计划，生成包含 Dataverse 表、应用、自动化流和 Agent 的解决方案。运行时工具可选择作者或最终用户凭据，评测集可重跑、导出结果。 | Plans 已正式可用，需 Dataverse 环境、相应权限及可用区域。工具用谁的连接会改变测试结果，应记录凭据模式和渠道。[Plans](https://learn.microsoft.com/en-us/power-apps/maker/plan-designer/plan-designer) · [工具鉴权](https://learn.microsoft.com/en-us/microsoft-copilot-studio/configure-enduser-authentication) · [运行评测](https://learn.microsoft.com/en-us/microsoft-copilot-studio/analytics-agent-evaluation-results) |
| Mendix Maia Make + Agents Kit | Maia 在 Studio Pro 中生成或修改原生领域模型、页面、微流和工作流，列出更改，可按文档撤销。Agents Kit 支持保存样例、批量测试提示配置，并选择用于生产的版本。 | 2026-11-09 手册按 Studio Pro 版本列出支持范围：11.8 起支持基础模型编辑，工作流和逐文档撤销自 11.9 起，浏览器 UI 测试自 11.16 起支持 Edge 和 Chrome。适合实测改错一个工件后如何接手。[Maia 能力矩阵](https://docs.mendix.com/refguide/maia-make/) · [运行期提示与测试](https://docs.mendix.com/agents/agents-kit-2/how-to/howto-prompt-engineering/) |
| OutSystems ODC · Mentor | Mentor Web 先展示含角色、实体、屏幕和状态流的蓝图，确认后生成到开发环境。Studio 可选定已有元素、检视变更再发布。外部工具也可通过租户托管的 MCP 按登录用户权限访问 ODC。 | 区分新建、定向修改和部署目标。开发环境生成成功与业务用户在生产完成操作，各需证据。[Web 生成](https://success.outsystems.com/documentation/outsystems_developer_cloud/agentic_development/ai_app_generation_in_mentor_web/) · [Studio 定向修改](https://success.outsystems.com/documentation/outsystems_developer_cloud/agentic_development/ai_development_in_mentor_studio/modify_an_app_with_ai_in_odc_studio/) · [ODC MCP](https://success.outsystems.com/documentation/outsystems_developer_cloud/agentic_development/outsystems_mcp/) |
| Retool App Builder + Agents | 可在画布选择组件，再用自然语言限定修改范围。运行态的 Agent、资源分别授权；缺少资源权限时，能进入聊天仍可能无法调用工具。评测可检查工具选择、参数及最终答复。 | 新 App Builder 于 2026-10-28 正式可用。需要人工确认的工具在工作流或子 Agent 中有调用限制。比较时分别测试画布修改、实际授权和回执。[GA 公告](https://docs.retool.com/changelog/app-builder-ga) · [选择组件](https://docs.retool.com/build/apps/concepts/app-builder) · [Agent 权限](https://docs.retool.com/permissions/guides/agent-permissions) · [Evals](https://docs.retool.com/agents/concepts/evals) |
| Bubble Agent 2 | 在编辑器预览页选中按钮、工作流步骤或字段，请 Agent 修改已有应用；开发者可手工编辑，也可在预览中切换到指定用户查看效果。 | 2026-10-06 公告将 Agent 2 列为正式可用，Bubble MCP 同期为公开测试版；该版外部 MCP 暂不能读日志、合并分支或部署。两种入口的权限与动作分开核对。[Agent 2 与 MCP 发布说明](https://bubble.io/blog/agent-2/) |

## 生成以后，怎样预览、接入、发布？

| 产品 | 观察到的环节 | 对照边界与来源 |
| --- | --- | --- |
| 百度秒哒 | 开发者可通过对话增加数据库，在数据库维护页查看或修改数据；可通过对话或发布按钮发布应用。 | 官方文档明确该维护页的操作可影响开发及线上数据；只有发布后外部用户才能访问。对标首次交付时应记录测试环境和数据副作用。[数据库维护](https://cloud.baidu.com/doc/MIAODA/s/kmhiia8g4) · [发布](https://cloud.baidu.com/doc/MIAODA/s/km8ecsg70) |
| 腾讯 CloudBase AI Toolkit | 外部 IDE 可经 HTTP 或本地 MCP 连接云开发环境，操作数据库、云函数、存储和部署。 | 云资源交付与 ShenBi 的流程、ER、页面发布属于不同对象。微搭旧 Agent UI 可视化组件已标注停止维护。[连接方式](https://docs.cloudbase.net/ai/cloudbase-ai-toolkit/getting-started) · [官方仓库](https://github.com/TencentCloudBase/CloudBase-AI-Toolkit) · [旧组件状态](https://docs.cloudbase.net/ai/agent-ui) |
| 飞书妙搭 + aily（豆包工作伙伴） | 妙搭页面可嵌入 aily 工作流对话组件。开发者配置应用范围、发布渠道和所需权限；aily 可导入评测样本，选环境，逐例查看实际与预期输出。 | 页面集成有用户身份与浏览器登录条件。问答评分衡量回答，配置还原恢复工作流版本，两者都需要另外核对业务数据。[妙搭集成](https://aily.feishu.cn/hc/1u7kleqg_blt2djzv) · [发布与权限](https://aily.feishu.cn/hc/1u7kleqg_kjtmg83u) · [评测管理](https://aily.feishu.cn/hc/1u7kleqg_bpp8g117) · [配置版本还原说明](https://aily.feishu.cn/hc/8dlnbe0s_b1p4vn76) |
| Lovable | 可要求 Agent 在真实浏览器中点击、填表、切换页面，检查截图、控制台和网络请求。 | 测试针对当前项目预览，使用该预览的登录状态。可直接对照 UI 行为；正式业务记录需要独立回读。[浏览器测试手册](https://docs.lovable.dev/features/browser-testing) |

## 应用用户能否安全调用 Agent，并复核结果？

| 产品 | 观察到的环节 | 对照边界与来源 |
| --- | --- | --- |
| Salesforce Agentforce | 官方开发示例使用 Skills、CLI 和编码 Agent 创建对象、Flow 动作与 Agent Script；用例可断言子代理选择、动作和答复。Testing API 可批量运行评测。 | Testing API 需沙箱和已激活 Agent，执行可能修改数据。答复的语义得分与订单、审批等实际记录须分别验证。[开发示例](https://developer.salesforce.com/blogs/2026/06/master-the-agentic-development-lifecycle-for-agentforce) · [测试 API 条件](https://developer.salesforce.com/docs/ai/agentforce/guide/testing-api-get-started.html) |
| ServiceNow AI Agent Studio | 可选一个调用用户，测试能否触发某个 Agent，并在 Access Analyzer 中追到各下游工具的 ACL 结果。动态用户的有效权限还受角色掩码限制。 | 指定身份的权限诊断能解释拒绝原因。业务数据、外部连接器和流程是否成功执行，还要用实际业务场景验证。[ACL 与角色掩码](https://www.servicenow.com/docs/r/zurich/intelligent-experiences/acls-and-rolemasking.html?contentId=~dj2Kljfnbxzz4nPPLbw3g) · [测试用户访问](https://www.servicenow.com/docs/r/zurich/intelligent-experiences/test-aia-access.html) |
| Appian | 流程设计器可插入 Execute AI Agent 节点，以具名、带类型的入参调用流程型 Agent，取回执行结果、错误和 Run ID；可以按运行记录查看耗时与工具调用。 | 聊天 Agent 与流程型 Agent 有不同入口，26.9 手册列出 Advanced/Premium 许可及相应用户权限。可对照一笔流程实例怎样追到一次工具执行。[26.9 流程接入](https://docs.appian.com/suite/help/26.9/use-agents-in-a-process.html) · [运行监控](https://docs.appian.com/suite/help/26.9/monitor-ai-agents.html) |
| Dify | 工作流可以用 Human Input 节点暂停，展示上游值，由人修改输入、选择后续分支，或进入超时出口。可视工作流还能按 API 或工具发布。 | Human Input 自 v1.13.0 发布。本样本适合比较人工接手、超时及恢复；该节点不提供页面、业务表和审批引擎的一体化交付证据。[版本记录](https://github.com/langgenius/dify/releases/tag/1.13.0) · [人工节点](https://dify.ai/blog/the-human-input-node-bringing-human-judgment-into-automated-workflows) · [Workflow Studio](https://www.dify.ai/workflows) |
| Palantir Foundry / AIP | Pilot 可以先制订计划，也可在可编辑分支直接修改对象类型、关系、动作、设计或代码。Agent Builder 能配置查询 Ontology 数据、执行 Action 或调用函数的工具。 | Foundry 的 Action 可修改运行中的业务对象。ShenBi 本体是可选的设计期需求工件，实际业务动作由 DDE 和工作流执行。两个产品中的“本体”承担不同职责。[Pilot 工作模式](https://www.palantir.com/docs/foundry/pilot/models-and-modes) · [Agent 工具](https://www.palantir.com/docs/foundry/agent-builder/core-concepts) · [Action 语义](https://www.palantir.com/docs/foundry/action-types/overview) |

## 国内 OA 与流程交付补查

原 17 组中已有宜搭、明道云等国内平台。本次另外选两家长期服务协同办公与流程管理的厂商，为存量审批项目的采购比较补充依据。下列是厂商披露的功能，具体版本、实施条件、报价与候选客户是否实际采用，仍需由产品和商务核实。

| 厂商与材料 | 可以核实到哪一步 | 客户样本应比较什么 |
| --- | --- | --- |
| 泛微 e-workflow、E10 E-Builder | e-workflow 产品页描述了从制度文件生成表单、流转规则与审核要点，以及审批台账和流程监控。另据 2026 半年报，E-Builder 的可复用流程片段支持被多个流程引用，修改片段可让引用流程同步生效。这是不同产品资料中的两项能力。 | 要求改变一条审批规则，同时保留另一流程的例外处理。对照引用范围、谁能看到受影响的流程、人工如何复核和交接。未选工件保护与结果未知时如何恢复仍待同题测试。[e-workflow 产品说明](https://workflow.weaver.com.cn/product/) · [泛微 2026 年半年度报告](https://static.cninfo.com.cn/finalpage/2026-08-21/1225485065.PDF) |
| 致远互联 AI-COP A9、集团 BPM | A9 白皮书描述通过自然语言匹配流程模板、补全必填项并提交以及为审批人提供参考建议。集团管控平台介绍说明按角色分配审批权限、以流程仿真和运行监控分析办理。 | 选择同一类变更，核对申请人、审批人如何看到新规则，实施人员如何定位退回或挂起的原因，业务记录与流程结果能否独立复核。两份说明不证明所有部署均具有同一配置。[A9 产品白皮书](https://www.seeyon.com/Knowledge/detail/id/36.html) · [集团流程管控说明](https://www.seeyon.com/News/desc/id/8710/typeid/1.html) |

两家均公开描述了审批与治理相关能力，足以纠正“国内流程厂商普遍缺追溯”的假设。实际商机优先比较客户现用方案或正式入围者；能否降低验收与返工成本须由交付证据判断。[战略取舍](strategy.md)

## 对 WorkBuddy 原调研的处置

| 原判断或线索 | 本轮处理与原因 |
| --- | --- |
| “生成后可视化、可维护”是 ShenBi 的相对优势 | **保留为能力，撤回排他性。** Mendix、OutSystems、Retool 和 Bubble 均有具体的存量编辑入口。下一轮比较改动影响范围、用户接手成本和业务终态。 |
| “CodeWave 形成规格链路，所以 ShenBi 应完整照做” | **保留试验，缩小推论。** 讲者材料支持需求、设计、任务与 NASL 生成。选择性重生成是否保留人工编辑、EARS 是否在 ShenBi 节省净工时，都需要同题试验。 |
| “快速生成类工具只能做原型”或“外部 MCP 是市场空白” | **撤回泛化。** 秒哒有正式发布和数据库维护，Lovable 有预览测试；ODC 和 CloudBase 已有远程接入；明道云 HAP v12.4 也开放了工作流、视图等工件的 MCP 管理接口。应先找实际消费者和部署约束。[HAP 版本记录](https://help.mingdao.com/changelog/) |
| 国内失败率 47.2%、所谓架构间准确率或故障率差距 | **移出产品比较和排期依据。** 本轮未定位到可复查原表、样本与方法。原摘录可从 Git 基线 `f503018f2` 追溯。 |
| 客户案例的工时、MVP 比例或厂商自评倍数 | **仅作个案线索。** HEINEKEN 的约 80% MVP 可追到厂商刊载的客户引述，但完成对象、剩余人工与对照条件不同，不能折算 ShenBi 的工时或成功率。[客户引述](https://www.outsystems.com/platform/mentor-ai-app-generation) |

实际选题时先看[ShenBi 的优势、差距及证据强度](positioning.md)。下一次竞品实测只比较具备相应环境、角色和可观测业务终态的任务。
