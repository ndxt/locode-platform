# 智能低代码平台的 19 项能力核查

2026-11-12，ShenBi 仓库基线 `61c0addd7`。本页保留 A1–E2 编号，供研发、交付和采购逐项查证。八个竞品的主要结论及可执行的同题验收见[对比分析报告](scorecard.md)。本轮重查了公开材料及仓内证据，未在竞品租户运行同题。

## 原评估中哪些判断需要修订

建模、智能研发、工程治理、交付和使用成本五域值得保留。Gartner 2026 年 9 月的公开目录也覆盖应用设计、连接、测试、成本和 Agent 治理，其方法按优先用例评估产品。目录可以帮助检查漏项，没有为这 19 项及其等权合计提供依据。原文转述的“信通院六维权重”未找到支持该组百分比的一手材料，本次不采用。[Gartner 关键能力目录](https://www.gartner.com/en/documents/8433713) · [Gartner 方法](https://www.gartner.com/en/research/methodologies/research-methodologies-gartner-critical-capabilities)

| 旧口径 | 复核结果及影响 |
| --- | --- |
| 19 项等权相加，再按 95 归一 | 旧矩阵按 ShenBi、Mendix、ODC、CodeWave、明道云、泛微、致远的列序，确可复算出 70、68、72、63、60、74、64。ShenBi 的 70 含 E2 待证补入的 3 分。相同分母解决了算术问题，各家的业务负载、验收任务和证据范围仍不同，不能据此判定“第三”。 |
| B3、B4 都领先两分，智能研发短期难被追平 | 原表 B3 为 5，其他列最高为 4，只差一分。B4 的 5 对 3 反映了评分规则偏好 CAS 等特定实现；ODC 同样有发布结果不定时按原发布查状态的规程。两种机制在同一故障下能避免多少重复写入，仍待证。 |
| 用产品形态推断成果，以一次资料支撑多个优势 | “有零代码入口”推不出新用户能独立交付，“有模板”推不出第二个项目节省工时，审批台账也不能充当研发发布回执。B3/B4/C1/C3 可观察同一次变更的不同结果；在两份表中重复引用同一证据不会增强结论。 |
| 各项都给分，借分差推导投资顺序 | 许可、部署约束有时直接决定客户能否使用；采购必须把它们当准入条件核对。完成率、误改、维护人时、并发和三年成本分别需要运行记录、客户样本或报价。旧百分比、域均值和雷达面积不再用于判断优劣。 |

**证据口径。** “官方手册”能证明指定版本有怎样的操作与限制。“厂商披露”记录产品介绍、白皮书、财报或演示的内容。“仓内实现”指从合同及其代码入口可以核对机制。“限定实测”仅对记录中的版本、项目、角色和环境成立。缺少对应证据写“待证”；只有采购任务明确排除某项，才能记“不适用”并说明原因。以下各行挑选能直接核验的竞品例，未列举的厂商仍可进入同题验收。

## A 建模与设计

| 指标 | ShenBi 的证据与范围 | 可核对的竞品事实 | 同题判据 |
| --- | --- | --- | --- |
| A1 数据建模 | 仓内实现可比较物理库、共享草稿和正式元数据，预览 DDL 并回读发布结果。[资源架构](../../resource/Description/architecture.md) | Mendix 可把外库查询结果映射到新建或既有实体；明道云可关联记录并汇总子表字段。两者回答的是不同的数据任务。[Mendix 外库](https://docs.mendix.com/refguide/query-and-integrate-external-data/) · [明道云工作表](https://help.mingdao.com/worksheet/controls/) | 给同一有主外键、精度约束和历史行的库，分别记录识别关系、聚合、结构变更及写回差异。 |
| A2 页面与多端 | 仓内有 PC、移动页面合同和独立 React 页面工件；同一页面在两端的操作效果待证。[页面架构](../../page/Description/architecture.md) | Retool 新 App Builder 生成响应式 React 应用，手册将原生 React Native 应用列在此构建器的限制内。[App Builder](https://docs.retool.com/build/apps/concepts/app-builder) | 用同一字段与角色在桌面、手机完成录入、报错和提交。采购若要求原生离线使用，另列设备和断网任务。 |
| A3 流程与规则 | 限定实测覆盖会签、或签、票决、逐层、自由链，由实际待办进入、检查节点和单据结果。[五类审批实测](../../workflow/process/2026-11-03-approval-macro-ui-acceptance.md) | 泛微披露制度生成表单与流转规则，致远集团 BPM 披露仿真与监控。设计演示、模拟和正式办理分别取证。[泛微 e-workflow](https://workflow.weaver.com.cn/product/) · [致远集团 BPM](https://www.seeyon.com/News/desc/id/8710/typeid/1.html) | 同规则运行通过、拒绝及例外分支，用同版实例核对参与者、待办、写回；另查升级是否影响在途实例。 |
| A4 接口与集成 | 仓内有 Gateway 编排、SQL 与接口元数据；跨资源提交有各自的事务边界。[DDE 架构](../../dde/Description/architecture.md) · [资源事务](../../resource/Description/transactions.md) | ODC 可将外部 MCP 工具导为有类型的服务动作，按连接配置身份和输入结构，有不支持的结构。[ODC 外部连接](https://success.outsystems.com/documentation/outsystems_developer_cloud/building_apps/build_ai_powered_apps/agentic_apps_in_odc/tools_and_connectors/use_mcp_servers/) | 选择客户必需的一种数据源与一个外部服务，以成功、超时、重试核对鉴权、事务结果和人工配置量。 |
| A5 扩展与可迁移性 | 仓内 React 页面可保留 TSX，编辑器有插件协议；整应用脱离 ShenBi 运行待证。[页面](../../page/Description/architecture.md) · [编辑器扩展](../../frontend/README.md) | ODC 可包装、发布 C# 外部库；CodeWave 产品页披露可导出应用源码并脱离平台部署。需要分别检验扩展库复用与整个应用的目标环境依赖。[CodeWave 应用导出](https://www.163yun.com/product/lcap) · [ODC 自定义代码](https://success.outsystems.com/documentation/outsystems_developer_cloud/agentic_development/outsystems_mcp/extend_an_app_with_custom_c_code/) | 分别交付一个定制扩展和应用导出包，由接手人在合同允许的目标环境检查源码、依赖、重建与运行。 |

## B 智能研发

| 指标 | ShenBi 的证据与范围 | 可核对的竞品事实 | 同题判据 |
| --- | --- | --- | --- |
| B1 需求到规格 | 自由需求、计划、可选本体均可用；规格条目贯穿生成和验收仍是提案。[研发方法](../../methods/README.md) · [待实现事项](../../unimplemented.md) | ODC Mentor Web 先展示和修订蓝图；CodeWave 负责人展示从规格拆任务并生成 NASL 的路线。规格回退后保留无关人工改动仍待证。[ODC 蓝图](https://success.outsystems.com/documentation/outsystems_developer_cloud/agentic_development/ai_app_generation_in_mentor_web/) · [CodeWave 厂商账号演讲整理](https://mcp.csdn.net/6a3a585010ee7a33f28148e8.html) | 改一条有歧义的需求，查是否在生成前澄清、能否关联变更和验收；计入写规格及修正人时。 |
| B2 生成覆盖与首次交付 | 研发助手可处理表、页面、接口、流程，首次自主完成完整需求仍待证；已有审批实测不能算作 AI 首次生成。[开发助手](../../shenbi/README.md) · [已有样本的边界](positioning.md) | Mendix 11.8 起支持模型、页面、微流，11.9 起支持工作流。ODC 蓝图确认后生成模型、页面、角色和基本逻辑，发布至开发环境。[Maia 版本矩阵](https://docs.mendix.com/refguide/maia-make/) · [Mentor Web](https://success.outsystems.com/documentation/outsystems_developer_cloud/agentic_development/ai_app_generation_in_mentor_web/) | 给相同需求与可用资源，从新应用开始，分别记录产出、运行通过、普通用户可用的工件，计入澄清、人工干预、返工及失败。 |
| B3 存量修改与保全 | 选中节点上下文、文件差异和部分 MCP 工具暂存审阅有实现；本体影响分析后端已有，IDE Agent 和 MCP 入口待接。跨工件保全率待证。[变更与代码入口](positioning.md) · [ONT-02](../../ontology/backlog.md) | Mendix 可逐文档撤销，Retool 可点选组件限定编辑；ODC 已发布修订的部署影响分析提供建议。这三个入口覆盖不同时间点。[Maia Make](https://docs.mendix.com/refguide/maia-make/) · [Retool 画布](https://docs.retool.com/build/apps/concepts/app-builder) · [ODC 存量应用](https://success.outsystems.com/documentation/outsystems_developer_cloud/agentic_development/outsystems_mcp/evolve_an_existing_app/) | 在已发布副本只改一条规则，事先登记人工定制和未选对象。比较实际差异、正式行为、误改数和接手人复核时间。 |
| B4 写入结果与恢复 | 支持暂存的 MCP 写入有版本校验及未知结果回读；VFS 保存、正式发布、业务执行各有回执，跨工件原子发布仍属候选。[工件生命周期](../../platform/Description/artifact-lifecycle.md) · [MCP 合同](../../mcp/Description/contracts.md) | ODC 发布返回操作标识、状态和修订号；结果不定时手册要求查询状态，重复并发发布可能需要在 Studio 恢复。[ODC 发布与核对](https://success.outsystems.com/documentation/outsystems_developer_cloud/agentic_development/outsystems_mcp/evolve_an_existing_app/) | 模拟回执中断和旧版本冲突，记录恢复依据、最终版本、重复写入及人工操作。允许采用不同实现达到同一结果。 |
| B5 运行态 Agent | 应用业务助手可以查询、导航和办理。TestOnt01 的已撤查询及已填办理卡均被拒，其他已授权查询正常。TestOnt02 修复审批接口后，一审 PUT 成功，单头保持审批中、审批明细增加一条，二审写回待验。同一项目的普通申请人已成功创建请假单，业务页面预填仍待验。[业务助手合同](../../business-assistant/Description/contracts.md) · [BA02、BA03](../../business-assistant/backlog.md) | 明道云记录 AI 动作按当前用户权限调用工具，可配置写前确认。致远 A9 白皮书披露意图匹配、填报及辅助审批。[明道云 AI 动作](https://help.mingdao.com/ai/ai-action/) · [致远 A9](https://www.seeyon.com/Knowledge/detail/id/36.html) | 普通角色在正式应用完成一次授权操作，另以已撤权身份复查可发现性、响应数据和实际写入次数。 |

## C 工程与治理

| 指标 | ShenBi 的证据与范围 | 可核对的竞品事实 | 同题判据 |
| --- | --- | --- | --- |
| C1 版本与变更 | 文件恢复、项目版本和 Git 各有机制；文件与资源数据库分别确认，跨工件协调恢复待证。[生命周期](../../platform/Description/artifact-lifecycle.md) · [应用与版本](../../application/README.md) | 明道云工作流恢复历史设计后要重新发布。ODC 发布产生修订，部署把已构建版本提升到另一环境，可另查目标版本。[明道云工作流版本](https://help.mingdao.com/workflow/history-versions/) · [ODC 分环境交付](https://success.outsystems.com/documentation/outsystems_developer_cloud/agentic_development/outsystems_mcp/evolve_an_existing_app/) | 由另一位维护者恢复指定版本，分别核对文件、发布状态、物理结构与业务数据，记录未恢复项。 |
| C2 测试与评测 | 有研发助手冻结样本。11 月 12 日另在 TestOnt01 按应用正常路径从题面选出四个候选，在两个业务助手会话核对了工具选择、实际查询和回答；可用本地脚本重跑，面向客户的通用评测界面仍待证。[运行态同题证据](../../business-assistant/Description/testing.md#c2-普通申请人重复查询) [研发评测边界](../../shenbi/Description/evaluation.md) | Retool Agents 可对比两次数据集运行，检查工具、参数和回答。ODC 可按数据集重跑业务 Agent 服务动作并查执行轨迹，官方明确 Self-hosted 不支持这项评测。[Retool Evals](https://docs.retool.com/agents/concepts/intro) · [ODC Agent evaluations](https://success.outsystems.com/documentation/outsystems_developer_cloud/building_apps/build_ai_powered_apps/agentic_apps_in_odc/agent_evaluations/) | 区分应用回归、研发生成评测及运行态助手评测。由另一人用固定初始状态重跑相同对象，核对失败用例、原始结果和人工复判。 |
| C3 可观测与审计 | 研发 Trace、部分原操作回执、流程与业务写回各自可查；跨入口逐次调用的统一覆盖待证。[开发助手观测](../../shenbi/README.md) · [跨领域事项](../../platform/backlog.md) | ODC Audit trail 覆盖指定平台操作，可查用户、资源、时间和作用域；其手册明确排除应用内运行操作。泛微披露的是审批台账。[ODC 审计](https://success.outsystems.com/documentation/outsystems_developer_cloud/monitoring_and_troubleshooting_apps/audit_trail/) · [泛微流程台账](https://workflow.weaver.com.cn/product/) | 对同一事件分别找研发操作、接入调用和业务流水，让接手人独立确认“谁对什么做了什么、实际结果如何”；记录遗漏及耗时。 |
| C4 安全与租户隔离 | 仓内合同区分目标应用租户、管理操作选中租户、登录审计身份；字段级 DDE 读写控制待实际需求明确。[租户与权限](../../platform/Description/permission-model.md) · [DDE 待办](../../dde/backlog.md) | Retool 分别校验 Agent 访问权与底层资源权限；ODC 开发 MCP 继承已登录用户的门户角色。这些机制的作用域不同。[Retool Agent 权限](https://docs.retool.com/permissions/guides/agent-permissions) · [ODC 开发 MCP](https://success.outsystems.com/documentation/outsystems_developer_cloud/agentic_development/outsystems_mcp/) | 同一人并开两个租户应用，测试允许、拒绝及撤权后的数据和副作用；凭据、字段泄露、证书范围单独留证。 |

## D 交付与生态

| 指标 | ShenBi 的证据与范围 | 可核对的竞品事实 | 同题判据 |
| --- | --- | --- | --- |
| D1 部署与信创 | 商务厅国产环境记录了五库独立恢复、整机重启和五用户 30 分钟只读稳定性验证；这组样本不能估计写入峰值与全栈兼容范围。[11 月 2 日验收](../../operations/process/swt-native-validation-20261102.md) | Private Mendix Platform 给出自有 Kubernetes 隔离网安装步骤；ODC 可自托管测试/生产运行环境，开发环境与平台服务保留在云端，需持续出站连接。明道云私有版列明支持鲲鹏 920、不支持 916，选型须核对型号。[明道云支持表](https://docs-pd.mingdao.com/hap/deployment/platform/) · [Mendix 安装](https://docs.mendix.com/private-mendix-platform/quickstart/) · [ODC Self-hosted](https://success.outsystems.com/documentation/outsystems_developer_cloud/managing_outsystems_platform_and_apps/odc_self_hosted/) | 列明控制面、运行面、模型依赖、网络出口、具体 CPU/OS/数据库版本和许可。隔离网安装、真实业务运行、高可用切换与恢复各自判定。 |
| D2 资产、模板与实施 | 有模块导入导出与工件模板；按来源、授权和适用版本跨项目检索仍属候选，复用净收益待证。[内容交换](../../application/Description/workspace-exchange.md) · [改进清单](../../unimplemented.md) | 泛微 E10 E-Builder 半年报描述在多个流程引用片段并同步生效；Private Mendix Platform 有私有组件市场。明道云同源应用合并升级可保留目标独有内容和部分配置，不能逐项自选升级项。三者均未测实施人时。[明道云导入升级](https://help.mingdao.com/application/upgrade/) · [泛微半年报](https://static.cninfo.com.cn/finalpage/2026-08-21/1225485065.PDF) · [Mendix 私有市场](https://docs.mendix.com/private-mendix-platform/) | 第二项目按版本与许可复用同类资产，查引用映射和未选对象；分别记录工具能力、驻场人数、培训、人工适配及复验工时。 |
| D3 开放接入 | 外部客户端可用本地 stdio 调用，工具按身份、应用和工具权限执行。远程托管、公开分发及其使用条件见既有决策。[MCP 合同](../../mcp/Description/contracts.md) · [分发决定](../../shenbi/backlog.md) | Mendix 11.10 起在 localhost 通过 HTTP 提供开发 MCP；ODC 由厂商为租户托管；Retool 自托管 4.0+ 有 HTTPS/OAuth 2.0 MCP；秒哒提供 OpenClaw Skill 用于修改与发布，应按具体工具核查身份与范围。[秒哒 Skill](https://cloud.baidu.com/doc/MIAODA/s/mmmnhtlx9) · [Mendix 服务端](https://docs.mendix.com/refguide/studio-pro-mcp-server/) · [ODC 服务端](https://success.outsystems.com/documentation/outsystems_developer_cloud/agentic_development/outsystems_mcp/) · [Retool 自托管 MCP](https://docs.retool.com/self-hosted/self-managed/guides/mcp-server) | 先指定谁连谁、要开发还是办业务，再分别验证客户端安装、部署许可、目标应用范围、撤权、操作记录和持续运维。 |

## E 效率与经济

| 指标 | ShenBi 的证据与范围 | 可核对的竞品事实 | 同题判据 |
| --- | --- | --- | --- |
| E1 分角色可用性 | 研发 IDE 与业务办理是不同入口。实施人员搭建、其他人接手、业务人员独立搭建的完成率均缺同题测量。[应用研发指南](../../app-development/README.md) · [业务助手](../../business-assistant/README.md) | 明道云 Mingo 可在生成前调整方案；Retool 可点选组件。文档能说明操作入口，独立完成率、学习时长及错误率仍待证。[Mingo](https://help.mingdao.com/ai/mingo/) · [Retool App Builder](https://docs.retool.com/build/apps/concepts/app-builder) | 给相同培训与时间预算，分别测试首次搭建、接手变更、业务办理。记录每个角色完成数/尝试数、求助次数、耗时及误判。 |
| E2 运行性能、容量与成本 | 仓内有编辑器启动与长时编辑内存探针；研发样本记录过特定任务耗时与请求数。后端业务并发、同负载成本及三年 TCO 待证。[前端性能](../../frontend/Description/performance.md) · [研发评测](../../shenbi/Description/evaluation.md) | ODC 的监测面板提供请求、响应时间及错误；租户自己的监测数据才能给出特定负载下的结果。[ODC Analytics](https://success.outsystems.com/documentation/outsystems_developer_cloud/monitoring_and_troubleshooting_apps/monitor_assets_with_odc_analytics/) | **容量**固定数据量、并发、机器及模型，报吞吐、P95 与错误率。**稳定性**另报长时资源和中断恢复。**TCO**按同用户数、业务量及三年期限列许可、推理、基础设施、实施和运维人时，注明报价日期及假设。 |

## 如何用于下一轮决策

首次搭建适合核对 B1、B2 及实施人员的 E1；存量改规则优先看 B3、B4、C1 和接手人的 E1；普通用户的授权与撤权先看 B5、C4，并由 C3 提供原始证据。指定部署、许可证或隔离条件若是采购硬要求，先核准入，再比较同题通过后的人工和运行成本。逐项保存版本、入口、身份、环境、原始记录、通过数及失败原因。跨产品优劣只在任务和证据可比的范围内更新。[19 项指标对应的改进方案](../process/competitive-capability-plan.md) · [对比分析报告](scorecard.md)
