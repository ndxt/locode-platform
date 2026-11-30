# 四个投资管理项目的领域知识复核记录（2026-11-25）

本次将四套项目档案与首轮已发布的 35 个投资管理条目逐项对照。核对重点是哪个版本支持哪条判断、哪些字段可以建立关联，以及哪些调研或测试材料足以改变原有结论。表中保留复核时的版次，标题打开当前公开内容。条目内的来源卡保留章节、字段表或用例定位。[领域中心投资管理检索](http://localhost:5173/specialty/search?business=investment-portfolio&sourceRegion=%E6%B2%B3%E5%8D%97%E7%9C%81)

## 档案范围

共登记 **235 个外层文件**。其中河南自然资源投资项目有 4 个 ZIP，另查阅其中 80 个文件成员。中豫建投的 2 个 Office 锁文件、5 个临时恢复文件，以及洛阳国宏的 1 个 Office 锁文件均计入外层总数。原文件、真实业务数据和内部连接信息留在原资料目录。

| 项目 | 外层文件 | 重点材料及甄别结果 |
| --- | ---: | --- |
| 汇融投管四期 | 142 | 以四期需求、详细设计、全量与增量数据库字典、业务手册及测试用例对读。按内容摘要去重后有 135 个不同文件。归档的照片、计划及商务材料不单独作为业务规则依据。 |
| 中豫建投 | 58 | 逐件筛选。扫描采购合同共 22 页，OCR 后核对附件一第 14–16 页的原设计。手册和测试范围与问题清单交叉核实，明确区分已处理、未处理和后续建议。 |
| 河南自然资源投资 | 16 | 调研包 21 个、需求设计包 10 个、项目管理包 25 个、培训包 24 个文件。债权确认清单与债权设计 V2 内容摘要相同，只算一份独立证据。缺少独立物理数据库设计。 |
| 洛阳国宏二期 | 19 | 18 份可读文件。对照定稿需求、详细设计、业务手册、接口、测试和验收材料。标为数据库设计的文件仅为 Office 锁文件，逻辑映射以接口和业务记录校验。 |

文件用途决定证据能支持的结论。采购附件支持原约定，需求或技术方案支持设计意图，操作手册支持对应版本的行为，标为已处理的问题单支持该次调整；测试覆盖清单只能说明纳入了哪些模块。

## 新增条目

下列 42 个业务问题在原有条目中未找到相同结论和适用边界。被投企业月度财务、合同法务、财务风险三项各有两个项目的证据，分别合并为一个条目。每个表头下使用该项目档案中的文件简称。

### 洛阳国宏二期（9 条）

| 新增条目（本批 1.0.0） | 来源定位 |
| --- | --- |
| [固定资产竣工时并存初设概算、调整概算和竣工决算](http://localhost:5173/specialty/entry?entryId=invest-mgmt.construction-budget-outturn) | 投资业务效能提升需求分析报告（定稿 V6.0） §4.8.21 初设报告、§4.8.22 竣工报告，各自输入字段表 |
| [股权退出方案的退出时间、收益核算与监管决定分别留据](http://localhost:5173/specialty/entry?entryId=invest-mgmt.equity-exit-plan-evidence) | 投资业务效能提升需求分析报告（定稿 V6.0） §4.7.34–35。投资业务效能提升测试用例附件／投资业务效能提升业务测试用例 TCFA-001 |
| [被投企业财务接口按年度区分资产余额、累计收入与派息指标](http://localhost:5173/specialty/entry?entryId=invest-mgmt.finance-annual-feed) | 投资业务效能提升接口设计说明书 §2.3.1 企业财务数据／返回字段。功能清单《投资业务效能提升》第70行 |
| [基金资产评估报告与评估备案意见分别归档](http://localhost:5173/specialty/entry?entryId=invest-mgmt.fund-appraisal-filing) | 投资业务效能提升需求分析报告（定稿 V6.0） §4.10.14–15。投资业务效能提升测试用例附件／投资业务效能提升业务测试用例 JJTZ-ZCPGBG-001、JJTZ-ZCPGBA-001 |
| [基金投资项目交割时核对投后股比、治理席位与派遣安排](http://localhost:5173/specialty/entry?entryId=invest-mgmt.fund-closing-rights) | 投资业务效能提升需求分析报告（定稿 V6.0） §4.11.13 交割。投资业务效能提升测试用例附件／投资业务效能提升业务测试用例 JJTZ-JG-001 |
| [基金登记备案按项目留存编号、类别、单位和日期](http://localhost:5173/specialty/entry?entryId=invest-mgmt.fund-registration-identity) | 投资业务效能提升需求分析报告（定稿 V6.0） §4.10.24 基金登记备案。投资业务效能提升测试用例附件／投资业务效能提升业务测试用例 JJTZ-JJDJBA-001 |
| [产权变更按事件记录，与投后股权变更材料关联](http://localhost:5173/specialty/entry?entryId=invest-mgmt.ownership-change-feed) | 投资业务效能提升接口设计说明书 §2.3.2 企业产权数据／返回字段。投资业务效能提升需求分析报告（定稿 V6.0） §4.7.28 股权变更 |
| [板块项目信息完备率的分母、下钻名册与空集验收](http://localhost:5173/specialty/entry?entryId=invest-mgmt.project-completeness-cohort) | 投资业务效能提升需求分析报告（定稿 V6.0） §4.16.5。投资业务效能提升测试用例附件／投资业务效能提升业务测试用例 JSC-WB-001～004 |
| [项目风险报告的生成、证据对照与导出验收](http://localhost:5173/specialty/entry?entryId=invest-mgmt.project-risk-report) | 投资业务效能提升需求分析报告（定稿 V6.0） §4.15.3 风险报告。投资业务效能提升测试用例附件／投资业务效能提升业务测试用例 FXHHD-FX-009、010 |

### 河南自然资源投资（9 条）

| 新增条目（本批 1.0.0） | 来源定位 |
| --- | --- |
| [测算时如何区分全项目现金流与资本金现金流](http://localhost:5173/specialty/entry?entryId=invest-mgmt.nr-cashflow-basis) | 需求设计方案包《3.1投管系统-通用投资测算模型-0513.xlsx》 “4.投资现金流量表”第2–13行、“7.资本金现金流量表”第3–12行（第7、8行）及“8.还款付息表”第5–7行 |
| [直接股权投资实施时如何区分交割与新设企业登记](http://localhost:5173/specialty/entry?entryId=invest-mgmt.nr-equity-delivery-registration) | 《投资管理信息系统操作手册》（2023年6月）“股权一级类项目决策流程／投资实施／交割”“股权新设企业决策流程／投资实施／企业注册” |
| [基金管理公司、基金和底层项目的投后会议应归到哪个对象](http://localhost:5173/specialty/entry?entryId=invest-mgmt.nr-fund-governance-events) | 《投资管理信息系统操作手册》（2023年6月）“基金管理公司决策流程／投后管理”“基金项目决策流程／投后管理”“基金投资项目决策流程／投后管理” |
| [土地指标合作开发如何区分施工完成、指标入库和交易结算](http://localhost:5173/specialty/entry?entryId=invest-mgmt.nr-land-credit-milestones) | 需求调研材料包《【0329V1.5】投管系统建设调研报告》“投资管理业务现状／投资业务范围／国土开发公司板块”。需求设计方案包《5.1投管系统债权项目模块设计方案V2-0506.docx》“实施阶段／项目月报”“投后阶段／资金回收” |
| [还款付息计划如何使借款期末余额与下一期期初相接](http://localhost:5173/specialty/entry?entryId=invest-mgmt.nr-loan-balance) | 需求设计方案包《3.1投管系统-通用投资测算模型-0513.xlsx》 “8.还款付息表”第3–8行，D3、C8、D8，“7.资本金现金流量表”第7–8行 |
| [复用投资测算模板时如何验收公式引用和敏感性重算](http://localhost:5173/specialty/entry?entryId=invest-mgmt.nr-model-recalculation) | 需求设计方案包《3.1投管系统-通用投资测算模型-0513.xlsx》 “3.敏感性分析表”D4:F7、“6.折旧摊销”G4、G10、F12、“4.投资现金流量表”D23:E24 |
| [年度预测怎样转换为月度偏离比较基准](http://localhost:5173/specialty/entry?entryId=invest-mgmt.nr-monthly-deviation-baseline) | 需求设计方案包《3.2投管系统投资偏离度分析设计详表 - V1-0520.xlsx》 “项目经营偏离度分析-项目明细”L2、第4–16行及D16/G16/J16。“月度财务现金流量表”B2:E4 |
| [项目列表中的关闭与办结正式退出分别需要什么依据](http://localhost:5173/specialty/entry?entryId=invest-mgmt.nr-project-close-exit) | 《投资管理信息系统操作手册》（2023年6月）“固定资产投资／退出”“固定资产投资项目关闭” |
| [储备项目出库被退回后怎样继续维护原阶段计划](http://localhost:5173/specialty/entry?entryId=invest-mgmt.nr-reserve-return-plan) | 《投资管理信息系统问题清单》“问题明细” “问题明细”第9–10行（序号8“出库被退回后…”）。《投资管理信息系统操作手册》（2023年6月）“项目储备库／储备项目出库” |

### 中豫建投（8 条）

| 新增条目（本批 1.0.0） | 来源定位 |
| --- | --- |
| [资产包尽调如何将一个机构受聘事项关联一项或多项资产](http://localhost:5173/specialty/entry?entryId=invest-mgmt.asset-diligence-engagement) | 合同附件一《技术协议》PDF第14页“建设目标”及第15页“项目尽调”。问题清单，工作表“问题清单”，序号3、5，后续阶段调整 |
| [投资决策会议怎样按线上签批和线下会议归集纪要](http://localhost:5173/specialty/entry?entryId=invest-mgmt.decision-minutes-channel) | 建设实施方案，第三部分“建设内容”之（二）4“投资决策”线上签批、网上会议两项。操作手册，“投资决策→集团决策”关于关联OA办公会流程。合同附件一《技术协议》PDF第15页“投资决策” |
| [投资实施中的关键指标调整怎样与月报计划明细对照](http://localhost:5173/specialty/entry?entryId=invest-mgmt.execution-plan-vs-monthly) | 问题清单，工作表“问题清单”，序号42、43，均已处理。20231101-会议纪要-OA流程及财务成本需求沟通会议，“会议内容”财务成本模板作为后续需求的说明 |
| [五年投资计划怎样按板块和年度对照计划额与实际额](http://localhost:5173/specialty/entry?entryId=invest-mgmt.five-year-plan-by-sector) | 数据库设计说明书，§4.1.13“五年投资计划” |
| [投资实施阶段交接项目档案时怎样登记移交记录](http://localhost:5173/specialty/entry?entryId=invest-mgmt.investment-archive-handover) | 建设实施方案，第三部分“建设内容”之（二）5“投资实施”，合同协议、资产拨付、档案移交三项。合同附件一《技术协议》PDF第15–16页“投资实施” |
| [投资总经理办公会的草稿保存权与送 OA 审核权怎样区分](http://localhost:5173/specialty/entry?entryId=invest-mgmt.meeting-submission-authority) | 问题清单，工作表“问题清单”，序号10，已处理 |
| [投管事项被 OA 退回后，重新提交到哪个审批节点](http://localhost:5173/specialty/entry?entryId=invest-mgmt.oa-return-node) | 问题清单，工作表“问题清单”，序号17，已处理。20231020-会议纪要-投资管理系统培训会议，“答疑环节重要问题”及“下一步工作安排”第1项 |
| [长期搁置项目怎样区分缓释理由与催报投递状态](http://localhost:5173/specialty/entry?entryId=invest-mgmt.shelved-notice-status) | 数据库设计说明书，§4.1.6“搁置缓释表”及§4.1.7“长期搁置项目催报表” |

### 汇融投管四期（13 条）

| 新增条目（本批 1.0.0） | 来源定位 |
| --- | --- |
| [资本性支出实施跟踪如何分别记录新合同、质量事件和安全环保事件](http://localhost:5173/specialty/entry?entryId=invest-mgmt.capex-progress-issues) | 《数据库设计说明书》第4.1.3节“资本性支出进度管理”，投资金额、合同、质量、安全环保三组字段；《软件详细设计说明书》第4.2.3节第1项 |
| [资本性支出项目在板块汇总修改后如何追溯原始申报](http://localhost:5173/specialty/entry?entryId=invest-mgmt.capex-source-lineage) | 《数据库设计说明书》第4.1.1、4.1.2节，计划申报ID、数据所属、关联提交源数据、上级修改状态；《4.资本性支出模块操作手册》第四部分“板块汇总” |
| [哪些项目进入投资决策阶段的待上会清单](http://localhost:5173/specialty/entry?entryId=invest-mgmt.decision-meeting-agenda) | 《软件详细设计说明书》第3.2.1节第2、8项和第3.4.1节；《功能清册》工作表“功能清册”第6、11行 |
| [后评价工作方案按板块年度归集，项目计划和评价文件按项目归集](http://localhost:5173/specialty/entry?entryId=invest-mgmt.evaluation-document-grain) | 《数据库设计说明书》第4.1.4至4.1.6节，后评价、后评价计划、后评价文件；《软件详细设计说明书》第4.4.1.1至4.4.1.4节；《功能测试报告》第4.3.2节，用例02、03 |
| [商业保理台账如何区分融资申请、放款合同和逐笔计息还款](http://localhost:5173/specialty/entry?entryId=invest-mgmt.factoring-contract-repayment) | 《数据库设计说明书-全量》物理字典“保理基本信息 p_factoring”“保理合同 p_factoring_contract”“保理计息还款 p_factoring_interest”；《1.用户操作手册-全量》第3.9节“商业保理列表／详情” |
| [投管和投资计划系统分别向对方提供哪些数据](http://localhost:5173/specialty/entry?entryId=invest-mgmt.invest-plan-exchange) | 《需求规格说明书》第5.2.2节“投资计划管理系统”，需求描述和同步描述 |
| [光照预测如何按城市维护历史资料并进行地区对比](http://localhost:5173/specialty/entry?entryId=invest-mgmt.irradiance-region-series) | 《1.用户操作手册-全量》第6.6.2、6.6.2.1节“光照指数预测／光照预测新增”，地区文件和城市对比 |
| [融资租赁结项后录入人和负责人也转为只读](http://localhost:5173/specialty/entry?entryId=invest-mgmt.lease-completion-lock) | 《1.用户操作手册-全量》第3.7.2节“融资租赁项目储备—清库”“融资租赁项目管理流程”“项目结项”及第3.7.3节 |
| [融资租赁决策怎样按是否报集团分流至总经理办公会](http://localhost:5173/specialty/entry?entryId=invest-mgmt.lease-decision-route) | 《1.用户操作手册-全量》第3.7.2节“投资决策／决策意见／总经理办公会”、第3.7.3节“注意事项” |
| [融资租赁怎样区分放款条件落实和逐期租金回收](http://localhost:5173/specialty/entry?entryId=invest-mgmt.lease-disbursement-and-recovery) | 《1.用户操作手册-全量》第3.7.2节“放款条件落实”“租金回收”；《数据库设计说明书-全量》“融资租赁放款条件落实 p_fin_verify”“融资租赁资金回收情况 p_fin_rent_recovery”“融资租赁项目表 p_finance_lease” |
| [光伏项目净现值预测需要哪些项目参数和财务工作表](http://localhost:5173/specialty/entry?entryId=invest-mgmt.photovoltaic-model-input) | 《1.用户操作手册-全量》第6.6.1、6.6.1.1节“NPV预测／NPV新增”，模板表头和提交说明 |
| [尽调中介机构如何校验重复，项目评审专家如何提示重录](http://localhost:5173/specialty/entry?entryId=invest-mgmt.review-resource-identity) | 《1.用户操作手册-全量》第6章“工具箱→中介机构／专家库”的功能概述和注意事项，另见股权投资“评估安排” |
| [战略合作季度进度催办分别找项目维护人还是板块负责人](http://localhost:5173/specialty/entry?entryId=invest-mgmt.strategic-quarter-followup) | 《3.战略合作模块操作手册》“项目进度上报”下“历史上报”“项目进度审核”“项目进度上报统计”；《软件详细设计说明书》第4.2.2节第3项；《数据库设计说明书》第4.1.7节，上报年份、上报季度、上报状态和审批意见 |

### 中豫建投与汇融投管四期交叉核对（3 条）

| 新增条目（本批 1.0.0） | 来源定位 |
| --- | --- |
| [接收企业财务风险时怎样区分风险期间、关闭、删除和采集时间](http://localhost:5173/specialty/entry?entryId=invest-mgmt.financial-risk-observation) | 中豫建投 · 数据库设计说明书，§4.1.11“财务风险”<br>汇融投管四期 · 《数据库设计说明书》第4.1.19节“智慧财务财务风险表”，RISK_ID、RISK_TERM、IF_CLOSE、IF_DEL、P_DELETE、DATA_DT及P_CREATE_DATE。《软件详细设计说明书》第8.2.1至8.2.2节 |
| [被投企业月度财务数据怎样区分当月、累计和比率](http://localhost:5173/specialty/entry?entryId=invest-mgmt.investee-monthly-finance) | 中豫建投 · 数据库设计说明书，§4.1.12“财务月度报表”。接口集成方案，§2.3“拉取数据中台财务数据”<br>汇融投管四期 · 《数据库设计说明书》第4.1.21节“智慧财务月度数据”当月、累计、比率字段。《需求规格说明书》第5.2.1节“智慧财务系统”。《软件详细设计说明书》第6章“投资财务指标分析” |
| [通过法务合同数据核对投资项目的签约主体、金额和币种](http://localhost:5173/specialty/entry?entryId=invest-mgmt.legal-contract-attribution) | 中豫建投 · 数据库设计说明书，§4.1.14“合同法务数据”、§4.1.1协议关联的合同ID。接口集成方案，§2.3.2“拉取数据中台合同法务数据”<br>汇融投管四期 · 《数据库设计说明书》第4.1.20节“合同法务数据”，主键、合同ID、编号、签约主体机构编码、金额、币种、数据日期。《需求规格说明书》第5.2.4节“合同法务系统” |

## 同一知识标识的修订

下表将 21 个原标识保留到后继版本。各行保留前后版次。对照原文时，可打开条目详情的“查看 Git 变更记录”，在文件历史中比较对应提交。

| 本次版本与前版 | 修订原因 | 本次复核依据 |
| --- | --- | --- |
| [年度投资计划由板块上报、集团审核，结果分通过退回终止三态](http://localhost:5173/specialty/entry?entryId=invest-mgmt.annual-plan-cycle)（1.0.0 → 1.0.1） | 板块五年计划字段支持计划金额与实际金额对照。三态审批取自另有流程依据的项目。 | 中豫建投 · 数据库设计说明书，§4.1.13“五年投资计划” |
| [资本性支出按申报、汇总、评审决策、下达、实施、评价年度闭环管理](http://localhost:5173/specialty/entry?entryId=invest-mgmt.capex-annual-cycle)（1.0.0 → 1.0.1） | 审批完成后区分板块决策与计划下达，按手册和用例核实申报、汇总及实施各步。 | 汇融投管四期 · 《4.-资本性支出模块操作手册》“计划申报”第二段、“板块计划跟踪→决策／计划下达”“项目实施”。《功能测试报告》第4.3.1节用例01、03 |
| [施工类固定资产项目的开工前程序检查与文件归档](http://localhost:5173/specialty/entry?entryId=invest-mgmt.construction-precheck)（1.0.0 → 1.0.1） | 按各项目工程前期程序的适用性核对材料和状态；部分事项标为不涉及。 | 河南自然资源投资 · 需求设计方案包《6.供应链、投后任务台账、备案管理、工程管理、风险预警需求汇总》Sheet1 第7–11行，尤其D8和D11 |
| [债权投资按可研、决策、实施、投后、结算五阶段管理并以结算收口](http://localhost:5173/specialty/entry?entryId=invest-mgmt.debt-investment-flow)（1.0.0 → 1.0.1） | 区分初始登记、五个业务阶段及确认结算；各动作有各自的材料和截止条件。 | 河南自然资源投资 · 需求设计方案包《5.1投管系统债权项目模块设计方案V2-0506.docx》“项目新增—项目流程管理—结算阶段”。《投资管理信息系统操作手册》（2023年6月）“债权投资／新建债权项目”至“债权项目结算阶段信息” |
| [可下钻的投资统计指标如何与明细对账](http://localhost:5173/specialty/entry?entryId=invest-mgmt.drill-down-validation)（1.0.0 → 1.0.1） | 将下钻验收限定到手册明确提供明细的指标，数量按条数对账，金额按同口径金额汇总核对。 | 汇融投管四期 · 四期后评价模块操作指引手册“总览统计”“后评价统计”<br>洛阳国宏二期 · 二期详细设计“在投驾驶舱”4-16-12、需求定稿“集团首页”、测试用例附件 JSC-WB-001至004 |
| [尽调如何按业务入口选择法务、财审和评估环节](http://localhost:5173/specialty/entry?entryId=invest-mgmt.due-diligence-types)（1.0.0 → 1.0.1） | 区分已决定开展尽调、投资工具种类以及单列尽调环节的版本。 | 河南自然资源投资 · 《投资管理信息系统操作手册》（2023年6月）“股权投资／股权一级类项目决策流程／尽调与评估”“股权新设企业决策流程／合作方调研”“基金投资项目决策流程／尽调”。需求设计方案包《7.投管系统各投资业务-各阶段材料内容V1-0519.xlsx》“股权一级市场”第7–16行<br>中豫建投 · 操作手册，“尽调／评估→尽调安排”及标记完成说明。问题清单，工作表“问题清单”，序号3、5、12 |
| [项目异常与风险点从发现到解决的闭环跟踪](http://localhost:5173/specialty/entry?entryId=invest-mgmt.exception-tracking-loop)（1.0.0 → 1.0.1） | 分别定位风险点新增或移除的查看窗口，不由文档版本推定上线时长。 | 汇融投管四期 · 《需求规格说明书》第3.6.3节“风险点监控”。《软件详细设计说明书》第8.2.2节“风险点监控”、第8.4.1节“风险点监控” |
| [通用投资测算如何确定输入、报表与可复核的输出指标](http://localhost:5173/specialty/entry?entryId=invest-mgmt.investment-calc-model)（1.0.0 → 1.0.1） | 区分测算口径、样表公式与可重复执行的重算结论。 | 河南自然资源投资 · 需求设计方案包《3.1投管系统-通用投资测算模型-0513.xlsx》 “2.收益测算概览总表”第3–14行、“3.敏感性分析表”D4:F7、“6.折旧摊销”G4及“4.投资现金流量表”D23:E24。《投资管理信息系统操作手册》（2023年6月）“投资测算／通用模型投资测算” |
| [项目问题按紧迫性分级上报并以协调会与进度更新闭环](http://localhost:5173/specialty/entry?entryId=invest-mgmt.issue-coordination-loop)（1.0.0 → 1.0.1） | 替换四期专项手册的错误章节。问题、协调会和进度应查全量手册的对应章节。 | 汇融投管四期 · 全量用户手册 §5.4 问题跟踪（印刷第363页起）、§5.5 项目协调会（第367页起）、§5.6.1 项目进度上报（第370页起）。 |
| [投资项目怎样按选用的阶段序列校验材料并推进或豁免](http://localhost:5173/specialty/entry?entryId=invest-mgmt.lifecycle-stage-gates)（1.0.1 → 1.0.2） | 区分原始六阶段配置和定制取消独立尽调的做法，并保留进度监控调整状态。 | 中豫建投 · 问题清单，工作表“问题清单”，序号3、5、8、12至14。操作手册，“资产一级类项目决策流程/尽调／评估”。测试报告，“测试模块范围”。合同附件一《技术协议》PDF第14、15页（早期约定） |
| [储备项目以成熟度评估分级并决定立项路径](http://localhost:5173/specialty/entry?entryId=invest-mgmt.maturity-grading)（1.0.0 → 1.0.1） | 补充跟踪深度选择“不涉及”时不影响评价的本地规则。 | 中豫建投 · 问题清单，工作表“问题清单”，序号30。操作手册，“成熟度信息” |
| [不良债权按资产、贷款明细、还款、担保四层建模并对可处置资产一站式处置](http://localhost:5173/specialty/entry?entryId=invest-mgmt.npl-asset-disposal)（1.0.0 → 1.0.1） | 把处置权限限定到对应案例的授权范围。可查看和可处置的权限分别核对。 | 中豫建投 · 功能清册，“整体功能清单”第4–5行，资产管理、台账管理。建设实施方案，第三部分之（三）资产管理和（四）台账管理。合同附件一《技术协议》PDF第16页（三）、（四） |
| [投管性能验收按项目、并发场景和材料版次分别核对](http://localhost:5173/specialty/entry?entryId=invest-mgmt.performance-baseline)（1.0.0 → 1.0.1） | 分开采购或设计的性能目标、测试环境与测试结果；并发人数、在线人数及操作类型分别解释。 | 洛阳国宏二期 · 效能提升需求分析报告（定稿V6.0）第八章“系统访问容量指标、性能效率指标”。项目详细设计“性能效率指标”。测试报告“性能（效率）测试”表第1、3、4项。另交叉核对投管四期需求规格说明书“非功能需求分析”及投资业务管控软件设计中的“运行时间控制”<br>汇融投管四期 · 四期升级需求规格说明书／非功能需求分析／页面级数与在线用户数表<br>中豫建投 · 投资业务管控软件设计／运行时间控制 |
| [投资后评价怎样编排计划、核对金额分档并跟踪整改](http://localhost:5173/specialty/entry?entryId=invest-mgmt.post-evaluation-loop)（1.0.0 → 1.0.1） | 区分后评价项目筛选和年度计划、方案、报告的具体操作；金额临界值依材料核对。 | 汇融投管四期 · 《2.-后评价模块操作手册》“计划上报”第一图和“后评价统计”图（概算总投资、集团出资筛选）。《软件详细设计说明书》第4.4.1.1节“计划上报” |
| [储备项目录入、负责人名库维护与正式项目决策意见如何分权](http://localhost:5173/specialty/entry?entryId=invest-mgmt.project-responsibility)（1.0.0 → 1.0.1） | 区分储备录入、名库维护、板块决策与投后授权。 | 中豫建投 · 问题清单，工作表“问题清单”，序号25、26、27。操作手册，“板块责任人”“资产项目-投后关联人员” |
| [投资月报按月填报自动汇总为集团台账，出资记录精确到天支持多次出资](http://localhost:5173/specialty/entry?entryId=invest-mgmt.report-ledger-summary)（1.0.0 → 1.0.1） | 四期需求 §5.2.2 支持投资计划系统向投管供数，不能用该处证明全部月报字段、按日出资和全部台账汇总。 | 汇融投管四期 · 《需求规格说明书》§5.2.2“投资计划管理系统”，核对投资计划、投资月报和年报的接口方向。 |
| [投资项目储备库宽进严出：状态机、分级出库审核与查重提示](http://localhost:5173/specialty/entry?entryId=invest-mgmt.reserve-pipeline)（1.0.0 → 1.0.1） | 补充普通出库调整后的板块审核与历史存量项目导入。 | 中豫建投 · 问题清单，工作表“问题清单”，序号9、28。操作手册，“储备项目出库”，注意事项1、2。20231020-会议纪要-投资管理系统培训会议，“答疑环节重要问题”第2项 |
| [投资项目风险分档如何按事项、指标和适用项目取分](http://localhost:5173/specialty/entry?entryId=invest-mgmt.risk-indicator-scoring)（1.0.0 → 1.0.1） | 将分档取值还原到原项目类型和指标范围，避免补写原表未规定的边界。 | 河南自然资源投资 · 需求设计方案包《1.投管系统风险模型设计V2--0506.xlsx》“风险模型设计内容” 第3–21行，尤其E5–E6、C7:G15、E16:G21。需求设计方案包《6.供应链、投后任务台账、备案管理、工程管理、风险预警需求汇总》Sheet1 第23行 |
| [投资项目风险按项目管理、企业信用、企业财务三源加权计分并亮红黄绿灯](http://localhost:5173/specialty/entry?entryId=invest-mgmt.risk-score-model)（1.0.0 → 1.0.1） | 自然资源表头与末注的权重存在冲突；四期字典可定位的系数保留为该案例的一组取值。 | 河南自然资源投资 · 需求设计方案包《1.投管系统风险模型设计V2--0506.xlsx》“风险模型设计内容” A3、A7、A16及B22第2–3点。《投资管理信息系统操作手册》（2023年6月）“投资驾驶舱／风险红黄灯”<br>汇融投管四期 · 《需求规格说明书》第3.6.3节“风险点监控”。《软件详细设计说明书》第8.2.2节“风险点监控”、第8.4.1节“风险点监控”。四期数据库设计说明书／风险总分视图说明（增量与全量版本） |
| [各投资类型按阶段配置必备材料矩阵并联动文档合规性检查](http://localhost:5173/specialty/entry?entryId=invest-mgmt.stage-material-matrix)（1.0.0 → 1.0.1） | 分投资类别和阶段核对材料清单及其证据，区分配置清单与已实现的校验。 | 河南自然资源投资 · 需求设计方案包《7.投管系统各投资业务-各阶段材料内容V1-0519.xlsx》 “固定资产”第2–11行、“股权一级市场”第7–16行、“基金”第7–14行 |
| [供应链资金占用如何分别核对单项目和核心企业峰值](http://localhost:5173/specialty/entry?entryId=invest-mgmt.supply-chain-peak)（1.0.0 → 1.0.1） | 核对单项目与核心企业两层峰值、预警条件及实际来源，区分拟建需求与执行结果。 | 河南自然资源投资 · 需求设计方案包《6.供应链、投后任务台账、备案管理、工程管理、风险预警需求汇总》Sheet1 第2–6行，特别D4、D5、D6、E2 |

## 沿用原版本

首轮条目中，以下 14 个问题经本批复查后沿用原版本。同一条目已有多个项目的来源时，可在详情页按各来源卡核对。

| 沿用条目（复核时 1.0.0） | 复核时对照的原文和定位 |
| --- | --- |
| [投资审批流按办件角色分级流转并以流程主表加节点过程表留痕](http://localhost:5173/specialty/entry?entryId=invest-mgmt.approval-flow-engine) | 洛阳《审批流功能用户操作手册》“办件角色配置”“创建工作流”“流程状态主表／节点过程表”与“期限设置”；汇融四期需求规格“自主决策”调整条款记7个工作日自动通过。 |
| [重大投资按多级决策会议链条留痕，板块意见后研讨会或自主决策备案二选一](http://localhost:5173/specialty/entry?entryId=invest-mgmt.decision-meeting-chain) | 自然资源操作手册“股权一级类／投资决策／板块意见、项目研讨会、集团决策”与需求汇总Sheet1第19–21行；汇融《需求规格说明书》5.2.3“OA系统”核对决策信息回传。 |
| [投前测算与投后实际按偏离度公式比对形成偏离分析](http://localhost:5173/specialty/entry?entryId=invest-mgmt.deviation-analysis) | 自然资源《投资偏离度分析设计详表V1》“投资经营偏离度分析”E3:N5、“项目经营偏离度分析-项目明细”L2及第16行、“月度财务现金流量表”第2–6行。零分母和示例与月均分的差异另记。 |
| [投管系统接入第三方企业信用数据用于工商信息自动填充与风险监控](http://localhost:5173/specialty/entry?entryId=invest-mgmt.external-credit-integration) | 自然资源操作手册“股权新设企业决策流程／企业注册”“投资驾驶舱／风险预警”；洛阳《基金业务用户操作手册》“参股子基金”生成方式。来源能证明匹配时回填及分场景获取信用事件。 |
| [基金业务按管理公司、基金、基金投资项目三层架构管理，参股子基金免流程自动生成](http://localhost:5173/specialty/entry?entryId=invest-mgmt.fund-architecture) | 洛阳《基金业务用户操作手册》“基金投资项目-子基金／参股子基金”，资金出库后的对外投资数据生成；自然资源操作手册“基金管理公司／基金／基金投资项目／基金储备项目库”。 |
| [基金出资按认缴与实缴双轨记录，出资人移除软删除留痕](http://localhost:5173/specialty/entry?entryId=invest-mgmt.fund-capital-tracking) | 洛阳定稿需求“基金出资情况”表中集团及所属企业与其他出资方行；《基金业务用户操作手册》出资人变更/删除记录（按退伙等情况保留操作人、时间和原因）。 |
| [投资项目行业分类采用国民经济行业与战略性新兴产业双标准](http://localhost:5173/specialty/entry?entryId=invest-mgmt.industry-dual-standard) | 汇融四期《需求规格说明书》“行业标准管理”（国民经济与战略新兴行业的三级架构、统一体系、存量重匹配）；行业模块调整需求对应驾驶舱、风险及过程评价报告。 |
| [关键业务表以MD5比较触发器将修改前数据留档备份](http://localhost:5173/specialty/entry?entryId=invest-mgmt.md5-backup-trigger) | 中豫《数据库设计说明书》“触发器名称、主表、附表、对应模块”对照表，上方说明比较重要字段集合摘要，表中列出6组修改前留档对象。仅为设计证据。 |
| [投资项目数据按组织层级过滤并配套角色差异化首页](http://localhost:5173/specialty/entry?entryId=invest-mgmt.org-data-visibility) | 自然资源操作手册“股权类列表”“固定资产投资列表”“基金管理公司列表”分别说明集团查看全部、本级和下属单位可见；洛阳《审批流功能用户操作手册》“unitCode发起单位编码”。 |
| [投后重点任务按年季月三级目标节点分解并自动提醒](http://localhost:5173/specialty/entry?entryId=invest-mgmt.post-task-milestones) | 自然资源《供应链、投后任务台账、备案管理、工程管理、风险预警需求汇总》Sheet1第12–18行，D15分年、季、月节点，D16催报。仅是需求设计，实际启用时点未核。 |
| [以阶段计划与实际完成时间对比亮进度灯，长期搁置项目统计催报](http://localhost:5173/specialty/entry?entryId=invest-mgmt.progress-monitor-urge) | 自然资源操作手册“投资驾驶舱／项目进度监控”；洛阳定稿需求“投资驾驶舱／长期搁置项目预警”，可单个催更或勾选项目批量提醒。不同处置未记为相同超时条件。 |
| [投后过程评价按二级指标自评红黄绿灯并经板块审核](http://localhost:5173/specialty/entry?entryId=invest-mgmt.self-evaluation-lights) | 汇融全量《用户操作手册》“投资决策／自评价指标”“投后管理／自评价”：按决策文件二级指标填写实现情况及变化，自选灯色后由板块责任人审核。 |
| [战略协议与投资项目、投资合同三点关联并按季度自动拼接进度上报](http://localhost:5173/specialty/entry?entryId=invest-mgmt.strategic-agreement-link) | 汇融《需求规格说明书》战略合作模块与5.2.4“合同法务系统”（交换方向）；《战略合作模块操作指引手册》“进度上报与统计”（评价内按年季取数拼接，评价外由维护人上报）。 |
| [被投项目估值支持多方案并仅可提交一种方法归口审核](http://localhost:5173/specialty/entry?entryId=invest-mgmt.valuation-review) | 汇融全量《用户操作手册》“被投企业估值”中新增、选取一种方法提交、归口部门审批、退回重估；洛阳《投资业务用户操作手册》“估值信息”可交叉核对提交。 |

## 待核事项与证据边界

- **中豫建投**。阶段移除后的进度监控同步、统一待办接入，在问题清单分别为第 14、45 项，状态为未处理。财务成本模板和按月成本分解在 11 月 1 日沟通时列入后续需求。实际采用版本、进度口径和成本模型仍待业务方确认。
- **汇融投管四期**。风险回看存在半年和三个月两种描述；后评价截图有分档金额，等于临界值时如何处理仍缺文字证据。全量字典个别题名与字段内容错位，租赁合同字段的强制归属、光伏专用净现值算法不能据此确定。
- **河南自然资源投资**。风险模型 V2 同表的表头和末注使用不同权重，实际上线系数待核。测算样表含失效引用、固定列与固定示例值，月度偏离明细和年度均分说明也有差异，采用前须另核基准。
- **洛阳国宏二期**。缺少真实数据库设计文件，无法核实物理列、索引或 DDL。性能时间指标按需求、详设与测试场景分别记录。

## 检索与核验

业务检索可组合投资管理、来源地区与条目关键词，例如“融资租赁”“出库审核”“基金备案”“风险权重”。复核某条知识时，可沿详情页来源卡到原资料的指定章节、表格行或测试用例，区分设计原约定、后续变更与待核内容。

2026-11-25 通过 Locode MCP 取得 63 个发布回执。按内容摘要从匿名接口逐条回读了 42 个新增版本和 21 个修订版本，核对了标题、来源卡及其章节或表格定位。21 个修订前版本也分别按原摘要回读成功。当时核对的 98 个不同版本均与首轮条目和本轮回执相符。

在匿名浏览器中按“国有资本投资运营”和来源地区“河南省”筛选，3 页共显示 77 个不同条目。再分别检索“租金回收”“开工前程序”“投管事项被 OA 退回”“基金登记备案”，均可打开相应项目的条目和公开依据。[打开已核验的筛选结果](http://localhost:5173/specialty/search?industry=state-investment&sourceRegion=%E6%B2%B3%E5%8D%97%E7%9C%81)
