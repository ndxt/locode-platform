# ShenBi 唯一遗留工作

更新日期：2026-10-20。核定基线：`b9177d40d`及原唯一`agent-improve/progress.md`。当期B01–B15必要能力与I01–I06已收口；以下分别是分发、覆盖、历史样例或暂缓研究，不重新合并为当期功能blocker。新继续工作不得由此文自动取得业务重放授权。

2026-10-20 TestOnt03发现的计划退出收尾：真实ExitPlanMode成功后，UI提前关闭流，使该轮被记为interrupted且工具结果未保存。修复限定于本轮专用计划模式，复用现有模式元信息、结果持久化及end_turn，删除UI提前break；界面“设计”仅更名为国际化“计划”，内部design值不改。隔离验证及合并窗口见[testing](Description/testing.md#计划模式退出收尾2026-10-20)；历史异常记录保留，不重放旧调用，不扩展试点业务。

2026-10-21 Edit版本变化误拒绝：用户确认试点只有Agent操作。既有Read保留正文但没有内容指纹，Edit回退到版本判断，可能把正文未变的保存/同步当作陈旧。此次复现这一通用反例，改用已有完整正文比较并保留最终原子CAS；不据此认定历史两次错误都没有正文变化，不改业务文件或重放操作。验证及合并窗口见[testing](Description/testing.md#edit正文未变时的版本变化2026-10-21)。

## A01 正式外部分发

类型/状态：待交付。当前事实：本地源码、公开CLI构建与四服务部署已验证，同事已发布npm4.1.0；本轮新修复及六增量没有重新发布npm。原因：正式Release流程尚未进行。下一步：实施负责人核公开包/Skills依赖和Changelog，以现行发布流程发版、doctor及目标外部客户端验证。验收：指定npm版本的真实安装、builtstdio/PDF与新骨架/reader行为成立；本地CLI不能代替。代码：`locode-www/packages/locode-mcp`、`packages/locode-skills`。来源：原progress、incremental-improvements-20261014。

## A02 B07公司官方URL正向配对

类型/状态：等待外部条件。stdio v7原339/340、整体false；Word/PDF全文/hash与来源隔离已过，官方域名`std.samr.gov.cn`在公司DNS解析为198.18.0.47，被既有公网安全门禁正确拒绝。未发现合法已配置Node代理。重开：合法网络条件和相同官方URL可达，另存新只读轮，不改旧失败、不绕门禁/加凭据或代理凑验收。验收：同一来源Browser/stdio真实全文/hash配对，清楚区分此前提取成功。源：原field/f02-b07-stdio-research-readonly-result-v7-20261013.json、b07-stdio-v7-materials-and-network-boundary-20261013.md。

## A03 F06计划acceptance与未分配要求

类型/状态：待验收/待业务计划。代表性v4只读双终态1175/1175、fullPostProtectionVerified=true，官方acceptance仍unverified、fullF06Acceptance=false，原因是没有真实登记acceptancePlan。原计划`0d53504c61dc4d5fbf4488e36818b2cf`完整identity1146、5目标/16要求/12未分配；两API runtime stale、其它三目标unverified、全部publication unverified。

重开前由业务负责人补真实明确计划与逐要求分配，不能补造passed。沿原实际对象/版本只读登记核验，计划ledger、原生结果和范围保护分别验证；不能把1175个保护断言当全部油料需求分母。原首次SUBMIT业务800的requestId `eedcd474b6554531ab026dcd9e0b72a2`仍draft、明细保留、流程数0，**禁止重放原SUBMIT**。PAT真实请求IP修复不赋予重放授权；v2缺context/v3末断言false的原失败保持，v4成功不覆写。源：progress和field/f06-patfix-new-requests-terminal-readback-v{2,3,4}-20261013.json；代码：shared MCP approval/native verification与计划/本地验收账本；原acceptancePlan是历史条件，新MD合同不自动关闭该缺口。

## A04 F08应用业务覆盖

类型/状态：条件型待验收。当前应用内Bubble知识/菜单/图表/参数基础已有代表性证据；多轮补参、撤权重发现、活动本人待办导航以及相应业务PUT/DELETE没有新增现场验证。runtime forms/selection/四方法transport回归与真实POST不关闭这些场景。重开条件：实际合法角色/发布动作/无副作用只读入口或用户明确授权的隔离业务范围。验收逐场景分别核普通身份、参数保留、版本/撤权、回执与业务终态；外部Bubble MCP不在范围。业务机制与长期限制归[业务助手遗留](../business-assistant/backlog.md)。源：原field-acceptance/progress F08。

## A05 ER Browser正文覆盖

类型/状态：待验收覆盖。选定f068 `f068997d8e364ed5b3e675bf0f0a1f06`真实草稿来源/候选/单件保存通过，原stage `locode-stage-mv6mozsq-fad4a51f25cfd`只一次commit、workspace1151/app129/generation1、仍unpublished；tableId `1aj61t98Sq-I8cVrvwlFng`来自原生回执，native/publicstdio全文一致。未取得该新f068 UserD Browser正文独立回读，不把此前Browser选择/错误拒绝变成这次正文证据。重开：合法Browser身份与同一真实版本可读，零DDL/DML/同步/发布。验收所选全文/摘要/来源一致、18未选正文及dirtyf57保持。来源原b03-live-source-\*-v2-20261013.json；目标内容SHA `a647bff01f27098d9defded32b5e9c116c7e3922ef43aa17715be4c1774ca8a6`。

## A06公司VERTICAL-001历史样例

类型/状态：历史待交付/待验。原身份：Toftxj8v/TestOnt01、project `1DBvOfOKQgy8pnMmUL93cg`、module `9608a7606877b2452a1cdc`、UserD `Uuxbgvbt`、SID0070、目录VE_20260928。原15目标/12要求/20原生/7API/4页/11字段/2流程；19/20历史保持，latest fake2/7，五域父项不通过。

未完成：原CREATE合同/实际作者落盘、四页数量0/-1/小数拒绝与合法组件/错误态/主导航、本体设计批准/动作/生命周期/页面采用及映射；旧LIST ACK/旧FORM Edit-run unknown不能由新宿主idle补终态。UserA曾仅人工确认保存，草稿`a036267346e54874831acd91cde24b37`，11字段存储证据，原Chrome ACK及最终导航未取得，**不要再次创建来补证**。

原两业务终态approved/rejected、流程C/F、节点C/agree和C/reject/B及原回执保持，不能重决、重提或加第三实例。旧审批页stage `locode-stage-muo8lcfr-6be95b3e5e3ff` unknown，禁止重放。先在原身份/版本/角色下读原计划fileId `65ddb66874cc4e62a28f9018efb565b5`、原对象及原operation回执，未知保持未知。

恢复设计参考基线`agent-evaluation/vertical-001/attempt-34-prompt.md`：原submit API `22d3b27f0db265df9ea2ed`与detail `adba441d42e44a31fbc274`的数组字段引用/fakeData问题是当时限定候选，须先核当前版本再决定作者修改；不能直接重放该prompt。其余create6367092985e478d8bb1ac7/agree322857e86c216686fdae36/rejecta611b540138b4fd0e3676e旧反例分别保留。物理UQ_VE20260928_REQUEST_NO存在与元数据索引未体现分开，禁止补DDL。

验收仅原15目标/12要求及全部必需层级独立证明后关闭；公司后续B15或本机通过不填此账本。来源：原2026-10-09-verify/17、16、08矩阵和vertical-001原件。全部历史原字节可从b9177d40d检索；不把清理任务当业务续验。

## A07本机LOCAL-CHECK-1003历史样例

类型/状态：历史待交付/等待原环境。run `local-20261003-143730-6fb2`；原Tydmpovh/SC6FB2、module `TUU-VzJYL-_uUWQzXXau7A`、resource `KIjh8CsqOwq93LPR6eux4w`、schema `shenbi_check_1003_6fb2`、SID8077与18账本。原15目标/12要求/41子项/20原生/7API/4页/11字段/预期2实例；8/41、legal-draft1/20、父项0，33子项/19原生未完成。可能新增修改API时16目标/8API必须另记真实范围变更，不偷改原基线。

原本机最后T11观察：正文moduleId已写草稿156，raw外层moduleId仍NULL，发布仍139（摘要1f25e0d885d0aaae5100d8358275300fcc120d4136b84bb4335462d68cf63cb3），未发布/运行156；13次Skill后无validate/diff/stage/commit/inspect/作者checkpoint，原SID最终interrupted。18账本数量未变不证明元数据漂移已闭合；图片400因果unknown、有界诊断未支持新通用缺陷，禁止原样重派补报告。具体恢复读原p18-current-unfinished-report与p16-p17矩阵，不用当前平台代码改善替代原任务交付。

原因：当前公司环境不具备原本地T14/首次pending/定义节点版本/agree-B/错误回执必要层；T08的DB rollback不能证明流程回滚。重开条件：原环境、合法已发布T14和办理上下文可用。先读基线`check-1003/runs/local-20261003-143730-6fb2/run-manifest.json`及2026-10-09-verify/08原矩阵，逐任务修依赖后独立验证；不借公司ID/人工SQL或管理PUT替代合法作者入口。验收全部原子断言/原生层/4页真实交互/本体采用/恢复保护，不仅存储11列。

## A08API专用代理收益与覆盖

类型/状态：暂缓研究。固定配对/profile慢且存在非法输入接受；1/2/3并发结构交付2/3、1/3、2/3，无同质量收益。原生受限198观察不等于全API语义，异常意图尚未逐项判定。下一步仅在业务规则与交付质量修正、明确授权新的可比样本后，冻结全输入/源码/Skills/预算，完整计父子成本和真实质量。验收同目标3/3、非法输入/当前合同/完整业务层齐备再谈效率。旧失败不重评分，gold SHA与缺席项保持。代码入口及分母见[评测](Description/evaluation.md)。保持显式API pilot、默认3并发/一层，不扩profile或并发。

## A09真实恢复与单一执行所有者验证

类型/状态：待验收覆盖。Max/Mini各14隔离恢复已通过；真实GLM同条件恢复、UI刷新/中断/重连后的单一执行所有者和IDE内长期连续运行压力未据此完成。原因：原候选恢复场景未取得完整真实环境证据。重开需明确原会话定位、执行所有权、暂停语义和数据范围；以隔离故障注入验证再开展授权真实模型，不能对已终态业务做故障写入。验收同浏览器本地持久会话跨刷新/重建无双派发、未知回执只读原operation、用户停止/维护停止独立归因、完整分母与成本保持。现在和以后均不需要关闭页面后后台工作；worker或后台检查点服务不是本项交付要求。来源：原recovery-matrix及agent改进计划；新计划实现与待验收范围见下节，不把原隔离测试当新方案验收。

### 普通 MD 计划的简化范围

当前真源为 [SOP 合同](../sop/Description/contracts.md)、[维护](../sop/Description/development.md)和 [实施计划](../sop/process/01-sop-phase-one-plan.md)。保留普通 plan 类型/文件树、显式创建和普通文件读写、六因素指导及明确委托后的持续开发；研发、审核、测试和进度更新由开发者自己完成或委托 ShenBi。

当前已删除并完成对应构建/验证：机器需求解析/分配及模型可调用的停止入口；不按固定目标数或诊断次数停轮，普通进度更新不停止。专用计划工具、绑定/按计划换会话、任务摘要/机器编号映射、自动进度投影及双保存协调已在上轮删除；不再以退役机制的多引擎恢复矩阵或两个迭代作为当前功能待办。原会话、通用内部执行记录、实际验证、权限/CAS及原生未知目标保护保留，不删除历史分母、未知请求或未消费输入，不重放业务。

本轮验收是只规划不实施、自行维护不校准、明确委托后持续研发审核测试、约定节点普通 MD 更新、计划失败不重做成果、原会话继续且无额外业务重放。当前检查/加载结果由实施计划记录，不冒充真实业务完成；A09 通用恢复与旧业务样例仅保留其原有真实覆盖限制，不能成为生成计划的前置。

## A10本体采用与治理责任

类型/状态：本体覆盖待验/团队治理候选。本体多轮采纳、原权威元素/工件/版本绑定与业务设计批准尚缺，inferred/planned ID/静态source不证明采用；具体领域见[本体](../ontology/backlog.md)。Agent/Skill/MCP文档治理已形成真源/更新链，但十一个Skill及工具域Owner、首次讲解和持续巡检尚待团队安排。先指定维护角色和轻量试点；不把候选治理流程变成额外审批或产品gate。来源：agent-skill-mcp-documentation-governance P1–P3；使用现有skills/contract drift检查，不重复建立通用框架。

## A11旧成本与请求形状的缺席证据

类型/状态：等待自然证据。原Trace只有脱敏摘要，实际apiFormat/maxTokens/thinkingType/effort未取得；完整cacheCreation、旧usage/unknown、全任务金额与净节省未知。只有改善门满足的新自然请求/合格未交付候选才重开最窄安全观测；不能为了报告重派、估缺失usage或把Codex维护计为零成本。验收分离实际provider请求、压缩与父子terminal、环境/内容版本，质量同条件才比较。来源：2026-10-09-verify/17 V01/V05及14成本记录。

## 2026-10-20 选定优化收口范围

用户选定的1–6和8已实现：停止/请求取消、目录环防护、可选本体Skills路由与DB工具名、读取错误分类、取消发送前DB强制刷新、同次静态校验复用、无实质进展循环的诊断/退出。当前合同与维护入口见[开发契约](Description/contracts.md)、[上下文](Description/context.md)、[维护](Description/development.md)，实际验证见[测试](Description/testing.md)。不把这些机制测试升级为历史业务样例完成，也没有新增业务写入或模型评测。

以下按用户决定暂缓，未实施：7全局断线重连上限；9Skills入口/系统指令瘦身缓存；10快照及正文重复读取复用；11DB按目标缩小全量目录；12本体选定子集/批准合同重构。它们不是本轮收口前置；正式外部分发继续属于A01。

## A12 2026-10-24 能力复核与第一批实施

推进顺序按用户2026-10-25的澄清：先完成原七项实施，再集中验收，未通过问题进入[独立验收问题清单](process/promote/acceptance-issues.md)逐项分析改进。实施缺项与验收不足分开；当前三轮结果和未执行范围以原进度/评测记录为准。

类型/状态：第一批七项源码与有限评测已执行，整体业务验收尚未收口。分析、实现、核验的权限/输入输出/协作见 [R12 合同](process/promote/subagent-contracts.md)；范围与综合排序见 [promote 方案](process/promote/README.md)，逐项状态见 [实施进度](process/promote/progress.md)，真实结果和剩余覆盖见[评测记录](process/promote/evaluation.md)。实施前的代码核查和定向测试保留在 [复核依据](process/promote/audit.md)，不充当本批业务验收。

第一批为 R01、R12、R02、R06、R04、R03、R05，内部按基础修正、业务闭环、完整验收推进；R05 贯穿并完成有限范围原生/真实模型评测，不仅做最小配套任务。实现遵循规则唯一、删除废弃入口和无效代码的要求。不自动重开2026-10-20暂缓项；R09/R10 不重复承担三类角色和诊断接线。2026-10-24 用户确认持续间隔重连配合手动终止属于长期执行机制，R07 保留现状、不实施累计上限。A01–A11 原验收限制和未知操作保持。

2026-10-25 新服务原生复验已确认：默认读取草稿，按真实任务类型 P 推导 POST 并实际执行，返回业务码 0；显式 published 缺席时不回落草稿。原 FB03 候选的 `end.resultType=json` 和 `sql_query_1.result` 引用仍有误，rows 返回语义待新的真实模型复验，不据此计业务通过。当前共享 advisory 仅覆盖必填项等，尚无合同枚举值诊断，问题 0 不代替业务验证。复用合同元数据的静态 literal 枚举诊断仅为后续候选，评估动态表达式和条件枚举边界后再定，不增加保存门禁；详见[实施进度](process/promote/progress.md)和[评测记录](process/promote/evaluation.md)。
