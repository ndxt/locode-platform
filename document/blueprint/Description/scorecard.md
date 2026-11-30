# ShenBi 与八家低代码及 AI 平台的对比复核

2026-11-12。**ShenBi 值得进入“存量审批应用改一条规则”的同题验证。** 能拿给接手人检查的材料包括目标工件、变更前版本、原操作回执，以及实际办理后的单据状态。竞品也有局部编辑、发布回读或业务留痕。现有证据足以说明各家怎么做，还没有回答哪家更少误改、交接更快，或在客户环境里成本更低。[ShenBi 工件生命周期](../../platform/Description/artifact-lifecycle.md) · [ODC 存量应用操作手册](https://success.outsystems.com/documentation/outsystems_developer_cloud/agentic_development/outsystems_mcp/evolve_an_existing_app/)

本次复核原八维表的全部八家竞品。其中 Mendix、OutSystems ODC、CodeWave、明道云、泛微、致远也在原 19 项表中，Retool 和秒哒仅在八维表中。ShenBi 以仓库版本 `61c0addd7` 核对实现，历史验收沿用当时的版本、项目和环境。竞品按具体产品与模块检索官方手册、版本说明、发行人披露和技术负责人的演讲。全组均未做跨产品同题实测。逐项选型可查[五域 19 项指标](capability-framework.md)，其余市场样本见[行业资料](landscape.md)。

11 月 12 日的后续验收补充了 ShenBi 自身的两组证据。存量审批三笔边界单均已办结，另一单获授权发起后即使丢回执也能按原单找回唯一实例。普通申请人的两个业务助手会话从四个候选中调用了正确的只读接口，结果与正式查询相符。竞品没有同条件运行数据，跨产品的速度、误改率和成本仍缺依据。[审批边界](../process/2026-11-12-p0-threshold.md) · [丢回执核验](../process/2026-11-12-p4-verification.md) · [运行态复验](../../business-assistant/Description/testing.md#c2-普通申请人重复查询)

## 原来八个判断，哪些能成立？

| 原维度 | 复核结论 | 影响选型的事实 |
| --- | --- | --- |
| 生成链路 | **部分成立。** ODC 可从确认的蓝图生成应用，CodeWave 展示了规格驱动路线。 | 生成阶段多、可预览、已发布到开发环境分别回答不同问题。各家从同一需求到普通用户办完一单的耗时、修正次数和成功率均待测。 |
| 存量修改与保全 | **局部编辑成立，未选内容保全待证。** | Mendix 的逐文档撤销、Retool 的点选编辑、秒哒的截图定点修改均能缩小编辑目标。泛微共享片段变更会传到引用方，有时恰恰需要检查影响范围。ShenBi 自身的模块导入也仍欠未选内容与运行数据的独立前后对照。[APP-08](../../application/backlog.md) |
| 运行办理与权限 | **五类审批通过的结论限于 ShenBi 已验项目。** OA 产品有真实可指认的办理、分权、监控产品入口。 | 业务人员在页面完成审批、Agent 代办、撤权后旧入口被拒，须分别验。TestOnt01 的普通申请人撤权后重新发现和原入口拒绝已实测，TestOnt02 一审 PUT 曾成功但单头提前批准；修正后用独立新单核实了下一待办、审批明细和仍在审批中的单头。同项目另有普通申请人成功创建的独立回读，宿主页面预填仍待验。[审批宏 UI 记录](../../workflow/process/2026-11-03-approval-macro-ui-acceptance.md) · [BA02、BA03](../../business-assistant/backlog.md) |
| 追溯与回读 | **“ShenBi 独有或领先”不成立为本轮结论。** | ShenBi 在支持的写入路径保留原操作并要求遇到未知结果先查回执。ODC 发布结果不确定时也要求先查原发布状态。OA 的流程流水能还原谁办了哪一步。三者分别核对草稿写入、研发发布、业务办理。 |
| 评测资产 | **有可重跑工具属实，原分数混用了评测对象。** | Retool、Mendix 和 ODC 有运行态 Agent 评测入口。ShenBi 有开发助手的冻结输入与隔离回归。前者不能给研发生成质量背书，后者也不能代替应用用户的现场办理。[Mendix 运行态用例](https://docs.mendix.com/agents/agents-kit-2/how-to/howto-prompt-engineering/) · [ShenBi 冻结评测](../../shenbi/Description/evaluation.md) |
| 开放接入 | **原表漏项，尤其低估秒哒、Mendix 及泛微联合方案。** | 外部 Agent 能否修改开发工件、应用助手能否调用业务 API、调用凭谁的身份，要分三问。协议名或工具数都不足以回答这三问。各家的入口见下表。 |
| 私有化信创 | **“海外产品均为 2 分”没有依据。** | Mendix 有隔离网安装方案，ODC 可自托管部分运行环境，秒哒可本地部署导出的应用。明道云列出了支持及不支持的国产处理器型号，ShenBi 有具体国产栈迁移恢复记录。比较前先明确客户要自管哪一层、目标软硬件、模型是否允许出网以及恢复要求。[HAP 适配矩阵](https://docs-pd.mingdao.com/hap/deployment/platform/) · [ShenBi 国产环境验收](../../operations/process/swt-native-validation-20261102.md) |
| 资产与实施 | **竞品有模板和交付体系属实，复用收益待证。** | 模板目录、可移交的版本包、实施团队是三种交付条件。ShenBi 已能导出和导入选定内容；第二个项目的映射、验证、培训和故障处理工时仍待记录。[应用内容交换](../../application/Description/workspace-exchange.md) · [遗留工作与模块复用计划](../process/legacy-improvement-plan.md) |

原八维与 19 项的逐列加总都能复算。问题出在解释上。八维先选“已经拉开差距”的轴，偏向展示差异；19 项又让存量修改、写入可信度、审计和版本重复受益于同一回执。两份表复用同一批材料，结论相似只算一次证据。19 项表把 ShenBi 未测的性能填作 3，并据此得出 70/95；其他厂商的性能分也没有匹配负载。仅让这一格取旧量尺中的 1–5，合计就从 68 到 72。用它推导第三名、领先两分或优先补哪个功能，精度超过了证据。[19 项指标的取舍](capability-framework.md)

## 逐家核对

以下“手册”表明读者能查到操作步骤与边界。“披露”表明厂商或技术负责人公开描述了能力，仅在原产品、版本和场景内引用。厂商未公开的结果记作待证。

| 产品与比较对象 | 核实到的能力 | 与 ShenBi 相比，哪些问题仍然开放 |
| --- | --- | --- |
| **Mendix Studio Pro / Maia；Private Mendix Platform** | Maia Make 在支持版本中可创建或修改领域模型、页面、微流及工作流，11.9 起可按文档撤销。Studio Pro 11.10 起可向外部工具提供本机 HTTP MCP 服务。私有平台有面向隔离 Kubernetes 环境的安装步骤。[Maia Make](https://docs.mendix.com/refguide/maia-make/) · [Studio Pro MCP Server](https://docs.mendix.com/refguide/studio-pro-mcp-server/) · [私有平台安装](https://docs.mendix.com/private-mendix-platform/quickstart/) | 适合与 ShenBi 并排测开发者修改既有模型和撤销局部改动。隔离安装有据，目标国产栈上 AI 服务的可用性、跨工件保全及恢复时间仍要按配置验。 |
| **OutSystems Developer Cloud（ODC）** | Mentor 的蓝图经确认后生成到开发环境。外部开发 MCP 使用 ODC 身份及角色。发布可查原状态、修订和目标环境实际版本。自托管覆盖测试、生产运行环境，开发环境和控制面仍在 OutSystems 云。[蓝图生成](https://success.outsystems.com/documentation/outsystems_developer_cloud/agentic_development/ai_app_generation_in_mentor_web/) · [MCP 身份](https://success.outsystems.com/documentation/outsystems_developer_cloud/agentic_development/outsystems_mcp/) · [发布回读](https://success.outsystems.com/documentation/outsystems_developer_cloud/agentic_development/outsystems_mcp/evolve_an_existing_app/) · [ODC 自托管](https://success.outsystems.com/documentation/outsystems_developer_cloud/managing_outsystems_platform_and_apps/odc_self_hosted/) | 这是与 ShenBi 比“接手人能否判明发布结果”的直接对照。生成速度、业务只写一次及正式单据终态仍需独立观察。ODC 的 Agent evaluations 有运行数据集与工具轨迹，文档明确限制自托管环境。[评测适用范围](https://success.outsystems.com/documentation/outsystems_developer_cloud/building_apps/build_ai_powered_apps/agentic_apps_in_odc/agent_evaluations/) |
| **Retool App builder / Retool Agents** | 应用构建器可在预览中选组件交给 AI 修改。Agents 可对测试集配置评审并比较运行。自托管 4.0 起有 HTTPS/OAuth 的 MCP Server 配置手册。[App builder](https://docs.retool.com/build/apps/concepts/app-builder) · [Agents 评测](https://docs.retool.com/agents/concepts/intro) · [自托管 MCP](https://docs.retool.com/self-hosted/self-managed/guides/mcp-server) | 内部工具团队可直接比较点选纠错和 Agent 测试。需要分别验证未选查询保全、业务角色执行权限，以及客户所用版本能开放哪些操作。 |
| **网易 CodeWave** | 技术负责人披露从结构化需求、设计、任务到 NASL 和预览的链路，也介绍存量代码逆向梳理、任务重试和内部评测。证据来自演讲。[QCon 议题](https://qcon.infoq.cn/2026/beijing/presentation/6938) · [厂商账号演讲整理](https://mcp.csdn.net/6a3a585010ee7a33f28148e8.html) | 相比 ShenBi 仍属研究的 SDD，这是一条更具体的规格驱动实现路线。任意回退规格后能否保全人工定制、当前客户版的入口和首次可签收率，演讲不足以确认。[ShenBi 尚未实施的 SDD](../../unimplemented.md#sdd-规格驱动开发尚未实施) |
| **明道云 HAP / Mingo** | 手册给出澄清、调整方案、预估信用点、确认后分步搭建的路径。记录 AI 动作可按角色提供，调用时采用当前用户权限，可配置写前确认。v12.3 提供权限可限定的 PAT 和请求日志，v12.4 扩展工作流、视图等 MCP 管理入口。[Mingo](https://help.mingdao.com/ai/mingo/) · [记录 AI 动作](https://help.mingdao.com/ai/ai-action/) · [版本说明](https://help.mingdao.com/changelog/) | HAP 升级能预览差异，合并模式保留目标独有内容，但不能逐项挑选升级对象；工作流可查看实例节点、恢复历史设计并重新发布。两家在保全与追溯上有直接可比的入口。谁更少返工、业务人员能否独立完成，仍待同题。[应用升级](https://help.mingdao.com/application/upgrade/) · [工作流历史](https://help.mingdao.com/workflow/history-versions/) |
| **百度秒哒公有云及导出应用** | 支持截图定位修改、区分开发版和线上版。外部 OpenClaw 可用个人 API Key 通过秒哒 Skill 创建、修改、发布应用。导出应用有 Linux x86_64 / Docker 部署说明，该方式明确不支持 ARM64。[编辑与版本](https://cloud.baidu.com/doc/MIAODA/s/Dm8iegtoh) · [外部 Skill](https://cloud.baidu.com/doc/MIAODA/s/mmmnhtlx9) · [本地部署范围](https://cloud.baidu.com/doc/MIAODA/s/qmttv1htt) | 原八维将其开放接入记为“无公开证据”，应撤回。适合比较首次生成和指出具体改动的体验。外部写入的细粒度授权、政企审批终态、整套研发平台离线运行须另取证。 |
| **泛微 E10 / E-Builder、e-workflow、WorkBuddy 联合方案** | 白皮书披露 E-Builder 有 30 种审批模式、仿真和应用模板；半年报说明共享流程片段会向引用方同步。e-workflow 单独描述表单、规则和台账。联合方案用 CLI 做搭建，用 MCP 将业务 REST API 注册为工具。[E-Builder 白皮书](https://www.weaver.com.cn/subpage/aboutus/news/news-detail.html?id=29276) · [2026 半年报，第 20 页](https://static.cninfo.com.cn/finalpage/2026-08-21/1225485065.PDF#page=20) · [e-workflow](https://workflow.weaver.com.cn/product/) · [联合方案](https://www.weaver.com.cn/subpage/aboutus/news/news-detail-30004.html?id=30132) | 对有现成 OA 的客户，先比较“复用既有模板改一条规则”所需工时。共享片段同时影响几个流程、此次例外能否局部保留，值得作为对照；各模块的许可和客户版本需确认。 |
| **致远 A9 领航版、集团 BPM、CoMi Builder** | A9 描述从自然语言匹配已有模板、填报提交和辅助审批；集团 BPM 披露分权、仿真与监控。A9 UDC 说明可生成微服务应用代码；CoMi Builder 单独说明支持 MCP 集成。[A9 办理](https://www.seeyon.com/Knowledge/detail/id/36.html) · [集团 BPM](https://www.seeyon.com/News/desc/id/8710/typeid/1.html) · [A9 平台](https://www.seeyon.com/home/Zhuanq/a9.html) · [CoMi Builder](https://www.seeyon.com/NewPro/desc/id/59.html) | 是审批实施与移交的直接对照。运行监控、扩展代码、Agent 接外部工具各有证据；独立运行边界、撤权实效以及写入不确定后的处置仍需同题。厂商公布了规模指标，未给本题相同的负载、硬件、P95 和错误率。[A9 规模披露](https://www.seeyon.com/article/c46fGwnm.html) |

原文还借用了其他产品说明局部能力。Bubble 的预览定位、Copilot Studio 的用例集、Agentforce 的批量 Agent 测试均可作为设计参照；这些来源不承担表中其他产品的评分。[Bubble Agent](https://bubble.io/blog/agent-2/) · [Copilot Studio 评测](https://learn.microsoft.com/en-us/microsoft-copilot-studio/analytics-agent-evaluation-results) · [Agentforce Testing API](https://developer.salesforce.com/docs/ai/agentforce/guide/testing-api.html)

## ShenBi 能给出哪些证据？

| 场景 | 本轮能引用的证据 | 对交付方还欠什么 |
| --- | --- | --- |
| 研发人员修改存量应用 | IDE 将所选节点 ID 和类型送入上下文。普通文件走 VFS 同步，支持暂存的 MCP 工具可检查差异再提交；适用路径使用期望修订校验并追原操作。数据表、页面、流程、API 的草稿、发布和运行有各自入口。[选中节点实现](../../../locode-www/vendor/claude-lib/packages/locode-bridge/src/LocodeAgentPanel.tsx) · [原生生命周期](../../platform/Description/artifact-lifecycle.md) · [MCP 回执合同](../../mcp/Description/contracts.md) | 同一道真实变更题中，哪些人工例外得以保留、几个步骤需要人介入、接手人是否能独立签收。后端有本体影响查询，编辑器 Agent 和外部 MCP 接入仍列为 ONT-02。[影响分析现状](../../ontology/backlog.md) |
| 普通角色办理审批 | 2026-11-03 的隔离出库项目经真实页面跑过会签、或签、票决、逐层和动态审批，并对照待办、实例和单据状态。应用请求按目标应用的服务端租户确定范围。[实际办理记录](../../workflow/process/2026-11-03-approval-macro-ui-acceptance.md) · [应用租户合同](../../platform/Description/permission-model.md#应用请求的租户上下文) | TestOnt01 的已撤查询和已填表单均被拒。TestOnt02 已有普通申请人办单记录，宿主页面预填、修复后整单审批终态仍待验。[业务助手验证](../../business-assistant/Description/testing.md#ba03-testont01-办理卡撤权) |
| 客户现场部署和接手 | 2026-11-02 在龙芯 3A6000、麒麟 V10 SP1、Vastbase G100 组合验证了代表性审批、五库独立恢复及整机重启。另有五用户、30 分钟只读稳定性记录。[环境与范围](../../operations/process/swt-native-validation-20261102.md) | 目标客户组合的容量、可接受的恢复时间、模型依赖、运维人时与成本。编辑器另有合成内存测量，其数值只适用于当时的编辑场景。[前端性能测量](../../frontend/Description/performance.md) |
| 首次生成与资产复用 | 已有四类工件设计器、开发助手和模块导入导出。研发评测能按冻结输入观察局部产物；有一次模块导入的浏览器验收。[研发评测](../../shenbi/Description/evaluation.md) · [导入验证及缺口](../../application/backlog.md) | 首次独立交付的适用任务范围、第二项目复用净工时、行业模板覆盖及独立业务用户成功率均待证。 |

## 薄弱环节与改进建议

**首批客户仍按“有存量库和审批应用的实施团队”选。** 若客户已经使用泛微或致远，就拿其已许可的模板和现行人工改法作为替代方案；若客户要专业开发者在模型上持续改动，优先参照 ODC 或 Mendix。业务人员首次自助搭建另取一题，可选明道云或秒哒。每场只纳入真正可用的版本，记录缺少的许可或环境；一种人群的结果不外推给另一种人群。[客户选择](strategy.md) · [竞品能力改进方案](../process/competitive-capability-plan.md)

| 同题 | 保持相同的起点与成功判据 | 结果怎样影响改进 |
| --- | --- | --- |
| A 首次生成，有真实新建需求时运行 | 同一份需求及明确提供的既有资源，记录操作者经验，从新应用开始。记录首个可预览时间，再记录正式发布、普通角色办完第一单的时间、人工修正次数和失败项。原始耗时用于定位问题，不计入本轮存量变更的效率或商务比较。 | 澄清、建模、生成和发布耗时分别列出。有记录的业务歧义及其返工后果可作为需求澄清的判据。[SDD 执行计划](../../methods/process/sdd-capability-plan.md#下一步工作建议) |
| B 存量规则变更 | 两边从等价的已发布隔离副本开始，预置一处未选的人工例外。只改二审阈值，按低于、等于和高于新阈值各办一单，比对待办、实例、正式单据、未选工件和运行数据。 | 记录漏改、误改和返工。P4 可用同次操作的原始回执检验使用者能否从现有界面判断结果，有误判或反复查证时再改展示。 |
| C 权限与失败 | 用独立的已发布副本和等价普通角色，分别验无权办理及获准操作响应丢失。无法复现的条件保留为未测。对照原操作、实际写入次数、正式单据和可见数据。 | 任一越权、重复写入或误报成功单列为失败。P5 的第二项目正式办理和撤权验证另有条件及分母。 |
| 部署、性能与成本，由客户约束触发 | 列明应用、控制面与模型的位置，匹配软硬件、数据量、并发、冷热条件和时段，记录 P95、吞吐、错误率与恢复结果。报价按同一规模拆许可、模型调用、基础设施、实施与运维人时。 | 得到指定配置的采购答复。证据不足时分别登记待测性能与待报价成本；无持续远程工具消费者时，P3 保持候选。 |

同题表按产品记载日期、版本、模块、角色、操作者经验、原始回执、成功数/尝试数、人工介入和工时。保留首轮失败与每次重试；比较耗时须先对齐业务结果并控制操作者练习效应。单次成功仅报告该例。没有竞品租户时，先跑 ShenBi 现行版本，改动后按同起点复测；客户现行人工方式另作业务参照。已经实现、尚未接入和待现场验证的事项分别回到[跨领域改进清单](../../unimplemented.md)及所属领域。
