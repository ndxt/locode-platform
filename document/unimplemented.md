# 未实现事项与下一步开发候选

本页汇总各领域尚未实现、待验或暂缓的事项。各领域记录实际状态，遗留项的投入、执行顺序与验收见[前期遗留工作方案](blueprint/process/legacy-improvement-plan.md)。另可按问题来源查阅[三份行动计划](blueprint/Description/direction.md)。

## 上一轮验收与候选事项

TestOnt01 已验收 WF-07 和 DDE-08 的单接口下载。下表保留 P0、P4 等事项的完成边界和启动条件。[数据库表结构审核](blueprint/Description/direction.md#数据库表结构审核) · [WF-07 验收记录](workflow/Description/testing.md#wf-07-流程模块字段提示2026-11-12)

| 工作 | 建议的首个交付物 | 进入下一步的条件 |
| --- | --- | --- |
| P0 存量变更 | 三个正式金额边界的审批、C 无权保存和获授权发起丢回执均已通过；C 只发起一次，按原单找到唯一实例。 | 本轮样本关闭。跨产品提效或客户交付收益仍需同条件对照。[三笔验收](blueprint/process/2026-11-12-p0-threshold.md) · [C 记录](blueprint/process/2026-11-12-p4-verification.md) |
| P4 AI 读取操作结果并安全接续 | 已测四例 4/4 正确，零误报发布、零危险重放建议。 | 四例已关闭。工具回执改变或新增实际误判时再测相应样本。[样本](blueprint/process/2026-11-12-p4-samples.md) · [判读结果](blueprint/process/2026-11-12-p4-verification.md#独立智能体判读) |
| P2 模块复用与应用跨环境部署 | TestOnt01 → TestOnt02 的器材领用模块已由普通申请人保存一张草稿，源表 0、目标 1；临时业务角色已清理。 | 下一次实际导入需先取未选定制、正式和运行态基线，跨环境部署需另一套授权环境。[业务复用验收](application/process/git-compact-archive-2026-11-04.md#6-器材领用模块复用业务验收2026-11-12) · [计划](blueprint/process/legacy-improvement-plan.md) |
| SYS-08 扫码时效 | 消费时已校验有效期，过期到清理之间的登录窗口已修复。 | 隔离 DAO、服务和会话写入回归 7/7。本项关闭。[实测记录](system/Description/testing.md#sys-08-扫码登录有效期) |
| RES-01 高精度金额 | ER 数据接口已改用精确文本传递定点值，实表数量的两个 18 位值已在 ER 表单逐位回读，采购单价保存 `19.90` 后尾零保留。 | 核查测试租户 8 个应用、34 张正式元数据表的 325 个列定义，唯一金额列为 `DECIMAL(12,2)`。Java 定点映射和 ER 传输已验。实际交付宽金额功能时再按业务接口合同核对页面与保存值。需扩大列精度时先单列审核。[领域待办](resource/backlog.md) · [映射与序列化复核](resource/Description/testing.md#2026-11-13-核对-jdbc-类型与-json-精度) |
| OPS-07 多客户端共存诊断 | 仓库 CLI 已修复误报，11 月 13 日本机已同步新版 Skills 和诊断 CLI。 | Codex、OpenCode 各 11/11、零冲突，新 MCP 连接的清单和正文均已核对。此项完成。[本机验收](operations/backlog.md#2026-11-13-本机受管-skills-同步) |
| P5 业务助手现场验收 | TestOnt01 两项撤权、本人待办导航及仓库 DELETE 已验。TestOnt02 的 UserB 两轮补参后因部门不唯一被拒；单部门申请人 UserA 已用助手成功创建一单。 | 第二项目宿主页预填缺已发布入参。审批 PUT 的一审提前终结已修复并用新单实测，余下二审仅作应用工件的验收记录。多部门申请和删除日志表达式归应用业务设计。[已验与待验](business-assistant/backlog.md) |
| 按真实场景选择一项接入 | 有需求变更影响分析场景时，从 ONT-02 的只读查询切入；需要办理后联动时，从 WF-03 的变量来源和回调合同切入。 | 先给出一个有权正例、一个无权反例及预期回执，再分别验证后端和用户实际使用的入口。[本体待办](ontology/backlog.md) · [工作流待办](workflow/backlog.md) |
| SDD 规格表达试验 | 历史请假返工样本中现行、EARS 写法均为 3/4，都漏问审批人来源。本样本结束句式试验。 | 保留现行需求写法。[试验与决定](methods/process/sdd-capability-plan.md#11-月-12-日表达试验与决定) |

## 已有实现，仍缺具体功能或入口

| 事项 | 目前做到哪里 | 尚缺什么，如何验收 | 依据 |
| --- | --- | --- | --- |
| BA07、BA08 业务助手选路与候选刷新 | 服务端按需查找四类来源，跨入口恢复时复核页面卡。TestOnt01 普通申请人重复问数四轮均与独立查询相符，两个新会话都从正式办理页进入可提交的表单；六轮详情入口请求均已补主键并打开正确记录。BA08 稳定目录缓存 15 分钟、本人待办候选缓存 60 秒。 | 扩大重名页等入口样本。商机 codefan 的跨年原页续问与答数已验，继续扩展普通角色样本，并验证指定入库页的预填、保存和业务回读。实际授权和发布变化进入首批候选的延迟另行取样。 | [实施计划](business-assistant/process/capability-plan.md) · [领域待办](business-assistant/backlog.md#ba07-按意图和宿主选择执行路径) |
| PLAT-04 多租户多应用的浏览器存储 | IDE 历史、未保存编辑、提交回执、两类助手的相关边界以及 8890 本地外观和页签见现行说明。 | 候选需求为默认框架个人外观跨设备同步、页面保存用户设置事件。 | [隔离方案](platform/Description/browser-storage-isolation.md) · [平台待办](platform/backlog.md) |
| DDE-08 门户 API 试调与其他导出 | 门户已有正式 API 文档及单接口 Postman v2.1 下载，已在 TestOnt01 核验。 | 门户直接试调、独立 OpenAPI JSON 和按应用批量下载仍是候选。按实际联调需求选题，分别核对业务调用权限、副作用或批量可见范围。 | [现行入口](dde/Description/api-documentation.md) · [DDE-08](dde/backlog.md#dde-08--动态文档的试调和导出候选) |
| ONT-02 本体发布与影响分析的 Agent 入口 | 本体编辑器可以发布；后端 REST 可以按来源或模型元素查询依赖。 | 外部 MCP 尚未接入本体发布和影响分析，编辑器 Agent 尚无按需影响分析工具。应分别用有权、无权用户核对指定版本发布，以及一次真实工件变更的双向影响结果。 | [本体合同](ontology/Description/contracts.md) · [ONT-02](ontology/backlog.md#ont-02--发布与impact-agent入口) |
| ONT-01 本体模型交互 | IDE 已有逻辑图、属性编辑和 JSON 工作区。 | 对象、关系、动作和状态在图上是否好理解，仍有改进项。先取得具体操作反馈，再用同一模型核对图、表单和 JSON。 | [ONT-01](ontology/backlog.md#ont-01--模型交互专题) |
| WF-03 流程办理页的变量与完成回调 | 页面已能绑定流程任务，待办可跳转办理页。 | 办理页绑定中的 `var` 求值与 `onComplete` 联动尚未完成。先确定变量读取权限、任务完成后的回调条件，再验证同一次办理的输入和结果。 | [业务接入合同](workflow/Description/business-integration.md) · [WF-03](workflow/backlog.md#wf-03--页面变量及完成联动) |
| ShenBi 审批拒绝路由的统一核验 | 审批宏已有拒绝后转向指定节点的能力，通用核验入口已覆盖 `reject:end`。 | 该入口还不能核验 `reject:route`。实际应用需要时，用原生实例转移、持久化结果和业务记录验证目标路由。 | [N08 复核](shenbi/process/promote/reassessment-20261026.md) · [核验实现](../locode-www/vendor/claude-lib/packages/locode-mcp/src/approvalReadbackService.ts) |
| IM-01 历史消息归档与恢复 | 普通 IM 消息及业务助手私人事项由服务端存储；业务助手新普通问答正文按设备保存。 | 定期归档、留存和批量清理方案待设计。先取得真实规模与保留期，隔离验证归档恢复后消息、分片及回执一致。 | [IM-01](im/backlog.md#im-01-历史消息查询与存储治理) |
| BA09 业务助手换设备续办与本机聊天记录 | 已有本人事项、已同步的 API 表单、修订校验及回执。 | 普通问答已接入本机存储；TestOnt01 已现场验证换端编辑同一卡、单次确认及按业务键回读，真实模型发起的问数与选页按 BA07 独立验收。 | [范围、成本与验收](business-assistant/process/capability-plan.md#换设备继续办理的范围与成本) |
| IM-03 即时通讯交互重构验收 | 共享消息、机构群、普通群角色与建群提示已实现。 | 目标环境验证两端入口、真实租户权限，并按需补现有普通群缺失的摘要。 | [实施与验收](im/backlog.md#im-03-ide-与应用运行端交互重构) |
| M03 外部 MCP 断连收尾 | stdio 服务已有心跳和暂存清理任务。 | 断连时两个定时任务的显式清理与终态上报待完善。可用关闭、重复启动场景核对状态和残留任务。 | [M03](mcp/backlog.md#m03-状态hub协议与生命周期) |
| ShenBi 运行结束后的诊断说明 | 双引擎已有观测事件、运行终态与 Trace。 | N05 建议在现有终态卡解释本次读取、写尝试、拒绝与已取得的证据。仍需验证用户能区分写尝试、已确认保存和原因待核。 | [N05 原方案](shenbi/process/promote/reassessment-20261026.md) |

## SDD 规格驱动开发尚未实施

平台已有 Markdown 需求与研发计划、可选本体、需求章节变更检查和跨工件验收约定。

11 月 13 日 TestOnt01 已完成原两项验证和阈值清单复核。补齐办理、回读合同和现行指南后，增加一句提示的会话补齐了同单一审、二审的业务状态，但两轮都把未改的 C 流程列为必跑。停止本题提示试验，不调整 Skill，GF-06 暂缓。油料整单合计口径两组均已问到。第 3 项已完成独立新需求抽核，命中关键分歧，重复追问 0 项，擅自定规则 2 项，整稿未通过。[新需求抽核](methods/process/sdd-tracking-clarification-20261113.md) · [阈值复核与原答](methods/process/sdd-threshold-recheck-20261113.md) · [原两项验收](methods/process/sdd-acceptance-20261113.md) · [后续条件](methods/process/sdd-capability-plan.md#下一步工作建议)

## 待决策或明确暂缓的方向

| 领域 | 尚未实施的方向及重开条件 | 领域记录 |
| --- | --- | --- |
| 本体与业务助手 | 独立本体运行时已明确暂缓，待用户提出真实调用场景后再讨论。业务助手运行期本体和动态 SQL 也属暂缓方向，先评估现有已发布 API 或页面能否满足需求。 | [ONT-05](ontology/backlog.md#ont-05--独立运行时) · [BA04](business-assistant/backlog.md#ba04-暂缓扩展与历史治理) |
| 应用与工作区 | 每日 AI 工作总结是候选功能。问题和日志 CRUD 已有，需先确定日志来源、可见权限、日期范围及生成结果的保存方式。 | [APP-05](application/backlog.md) |
| 应用与业务助手 | `framework-assistant` 已支持带参打开正式页面和右侧 API 补参。TestOnt01 普通角色已在框架右侧确认一次并独立读回，恢复历史导航后在同一流程接续办理仍待现场验收。BA05 已实现声明式页签查询与原会话回执。商机的正式输入、总额与页面动作已发布，codefan 两年原题与正式金额对账通过，续问保留原页签。[跨年复验](business-assistant/Description/testing.md#商机报表发布后的原页跨年续问)。私有内存预填、右侧页面入参编辑是各自独立的候选。BA06 已将图片提取用途和参数绑定归还应用。 | [框架现行合同](application/Description/access-and-runtime.md#业务助手框架试用版) · [能力建设顺序](business-assistant/process/capability-plan.md) · [BA05 提案](business-assistant/process/page-interaction-plan.md) |
| 页面与编辑器 | ActionChain 的 JSON 与 DSL 双向代码视图、多文件独立分屏仍属候选。前者需明确可无损往返的动作范围，后者需有实际并行编辑场景。 | [PAGE-02](page/backlog.md#page-02-actionchain代码视图候选) · [FE-03](frontend/backlog.md#fe-03-多文件分屏与新服务面的候选设计) |
| DDE | 字段级读写权限待真实场景明确列与操作范围。同一源 runId 的并发重跑已有行锁与活动实例检查；跨不同源终态 runId 争用同一作业及大规模 DAG 的优化，需要并发或规模证据。授权工具目录已有分页与按 ID 读取，新增、变更和撤权的增量同步按真实刷新成本决定。 | [DDE-05、06、09](dde/backlog.md) · [重跑实现](../locode-platform-core/src/main/java/net/locode/platform/dde/service/impl/JobRunManagerImpl.java) |
| 工作流 | ES 历史清理、平台统一待办看板、通知模板、独立于审批自由链的通用转办，以及流程投影扩展和分片均有候选设计。审批自由链（F）已支持同意时指定下一审批人。 | [WF-02、WF-04 至 WF-06](workflow/backlog.md) · [审批合同](workflow/Description/approval.md) |
| 身份与组织 | SAML2 已预留目录类型，适配器尚未实现。生物识别和代表用户授权服务暂缓。企业私有登录协议应先确认实际协议与现有适配器的差异。 | [SYS-02 至 SYS-04](system/backlog.md) |
| 跨领域平台 | 完整的跨工件影响图、共同发布与恢复治理、跨入口授权与证据归集只在出现具体跨领域需求后设计。已有的本体依赖索引和各领域发布回执各有覆盖范围。 | [PLAT-01 至 PLAT-03](platform/backlog.md) |
| 产品演进研究 | 跨项目可检索的交付资产、远程 MCP 传输与 A2A 委托仍待需求确认。先找相似交付或实际远程消费者，核对已有导入、模板及本地 stdio 接口能满足哪一部分。现有本地分发按 A01 的决定执行。 | [复用与远程接入的投入条件](blueprint/process/competitive-capability-plan.md) · [分发决定](shenbi/backlog.md) |
| 全局领域知识库 | 一期门户、网页及 MCP 维护、批量发行和当前知识检索已在本机与公司服务试点。集中大批导入待独立查重标注与目标环境百万档验收，千万档在扩大容量前验证。二期已接入项目内检索、版本发布页投稿和逐项审核，目标环境验收进度见实施计划。ShenBi 仅在用户明确要求或同意后检索领域知识，生成需求、本体或逻辑表设计时可提示。项目人员从版本发布页打开申请弹窗，可另开整理页与 ShenBi 处理材料，返回弹窗勾选提交。已提交的申请可查看，实际发行并办结后可申请更新。由 `system` 三类角色逐条审核、批量发布采纳项。 | [一期遗留、二期清单与验收用例](domain-knowledge/process/domain-knowledge-roadmap.md) · [本机切换实测](domain-knowledge/process/current-catalog-cutover-20261126.md) · [检索与容量放行指标](domain-knowledge/process/catalog-scale-plan-20261125.md) · [投稿与使用详细设计](domain-knowledge/Description/domain-knowledge-design.md) |
| 消息协作 | 群问卷、任务收集与受权结果分享是候选；需先明确使用宿主、业务发起人和接收者的可见范围。 | [IM-02](im/backlog.md#im-02-群协作与助手接入候选) |
| 运维 | 完整 Prometheus/Grafana 指标和告警方案尚无部署完成依据。链路与容量研究、统一配置分层需先明确目标环境、消费端及故障定位诉求。 | [OPS-01 至 OPS-03](operations/backlog.md) |

## 待复现、联调与收益验证

| 验证任务 | 已有证据与缺少的条件 |
| --- | --- |
| 资源、导入与文件 | 超宽金额在已发布业务页的写回仍需实表、Gateway、表单与保存后正式回读对照；应用导入后要在选定环境核对未选对象、正式内容和运行数据；文件读取算子已有验证，完整 Gateway HTTP 与鉴权仍需实测。[资源](resource/backlog.md) · [应用](application/backlog.md) · [文件](file/README.md) |
| 运行身份与部署 | 客户 IdP、证书轮换、生产 JobRun 消费和特定交付环境分别需要相应环境、主体与版本。商务厅实际 ER 差异和业务回归由该交付项目跟踪。[身份](system/backlog.md) · [DDE](dde/backlog.md) · [运维](operations/backlog.md) |
| 用户操作与现场复现 | 按五份指南走查完整应用开发；IDE 长期内存问题需现场操作轨迹；业务助手的第二项目办理需真实应用合同及业务角色。[指南](app-development/backlog.md) · [前端](frontend/backlog.md) · [业务助手](business-assistant/backlog.md) |
| 成本与覆盖 | 本体辅助生成和 SOP 指导的净收益仍需同口径对照。业务样例涉及的演示数据、现场行为和自动生成分别取证。TestOnt02 试点已结束。[本体](ontology/Description/evaluation.md) · [SOP](app-development/sop/backlog.md) · [页面样例](page/backlog.md) |
