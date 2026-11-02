# ShenBi 唯一遗留工作

更新日期：2026-10-26。历史基线：`b9177d40d`及原唯一`agent-improve/progress.md`；后续状态以本页各条日期和[改进进度](process/promote/progress.md)为准。当期B01–B15必要能力与I01–I06已收口；以下分别是分发、覆盖、历史样例或暂缓研究，不重新合并为当期功能blocker。新继续工作不得由此文自动取得业务重放授权。

2026-10-20 TestOnt03发现的计划退出收尾：真实ExitPlanMode成功后，UI提前关闭流，使该轮被记为interrupted且工具结果未保存。修复限定于本轮专用计划模式，复用现有模式元信息、结果持久化及end_turn，删除UI提前break；界面“设计”仅更名为国际化“计划”，内部design值不改。隔离验证及合并窗口见[testing](Description/testing.md#计划模式退出收尾2026-10-20)；历史异常记录保留，不重放旧调用，不扩展试点业务。

2026-10-21 Edit版本变化误拒绝：用户确认试点只有Agent操作。既有Read保留正文但没有内容指纹，Edit回退到版本判断，可能把正文未变的保存/同步当作陈旧。此次复现这一通用反例，改用已有完整正文比较并保留最终原子CAS；不据此认定历史两次错误都没有正文变化，不改业务文件或重放操作。验证及合并窗口见[testing](Description/testing.md#edit正文未变时的版本变化2026-10-21)。

## A01 正式外部分发

类型/状态：待交付。已有本地源码、公开CLI构建与服务部署证据；历史记录同事曾发布npm4.1.0，不代表当前最新版本或本轮修改已发行。当前尚无指定外部发行包承载本轮修改的安装验证。下一步：有正式发布计划时，核公开包/Skills依赖和Changelog，按现行流程发版、doctor及目标外部客户端验证。验收：指定npm版本的真实安装、built stdio/Skills及实际reader/共用审批宏调用成立；本地源码不能代替。不再验已删除的公开空骨架工具。代码：`locode-www/packages/locode-mcp`、`packages/locode-skills`。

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

类型/状态：关键短链已验收，扩展覆盖按需。2026-10-25 R10在Max/Mini真实GLM任务中完成停止→刷新原会话→明确继续；Mini同会话双标签互斥通过，第二提交0模型请求。刷新错误选择竞争失败的问题已修复，原记录再次刷新正确；详见[进度](process/promote/progress.md#r10真实恢复与结果选择)。未知写保护复用原隔离证据，不制造真实丢回执。长期连续压力、完整断网组合尚未新验，只有实际需要时重开，不再阻塞该小范围收口。现在和以后均不要求关闭页面后台工作，worker或后台检查点服务不是交付项。历史Max/Mini各14隔离矩阵保留原结果；扩展检查发现的旧终态/账本断言已于2026-10-26迁移，最终vendor全套1902/1902通过；机制回归不替代上述现场覆盖边界。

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

后续状态已替代10/20暂缓清单：R07按用户决定不设累计断网上限；重复正文请求投影与选定单表关系定向读取已实现，边界见[上下文](Description/context.md)。剩余发现开销先测量，不预设缓存工程；Skills入口/系统指令缓存、本体选定子集治理仍未安排。正式外部分发继续属于A01，不把已完成优化列回待办。

## A12 2026-10-24 能力复核与第一批实施

2026-10-25按用户要求重读最初目标，第一批R01/R12/R02/R06/R04/R03/R05已按[按目标验收方案](process/promote/acceptance-plan.md)的必要能力收口。实际修改、真实父子交付及原生验证见[进度](process/promote/progress.md)；原20格及历史失败保留在[评测记录](process/promote/evaluation.md)，不改为全通过。

剩余为非阻断覆盖/后续事项：复杂治理/流程应用的自主模型生成与同质量效率收益；Trace旧镜像pending/500根因，以及尚未承诺的真实浏览器容量边界（当前5000条fixture已通过）；原生根null返回政策。逐项证据和重开条件见[问题清单](process/promote/acceptance-issues.md)，不为补齐历史矩阵反复开模型。

本次真实小修已将既有查询从`[null]`修为完整记录，原身份保留且实际保存/运行通过。精确业务结果继续作为底线，不恢复额外保存门禁或测试中心。R07保持可取消的持续重连，不实施累计断网上限；R08–R11不因本次收口自动获准实施。A01–A11原历史限制与未知操作保持。

2026-10-25用户后续批准的R10小范围验收、R11共用审批宏构造已完成，见[当前综合排序](process/promote/README.md#3-综合排序)。R11真实Agent为一次ID纠正后的辅助保存/原生读回，原生双终态由实际共享产物另行证明。R09原“单表全库关系放大”已修，剩余目录/发现开销先测量；R08和广泛拆分暂缓，不重开第一批。

2026-10-26已复核这20项旧失败：保留当前有效行为，删除废弃机制断言并迁移脚本；修复由此暴露的内部提示过滤遗漏、CLI输入状态事件遗漏，清理旧提示词及视口测试尺寸替身。逐项必要性和当前检查见[问题记录](process/promote/acceptance-issues.md#2026-10-26测试必要性与真实问题复核)与[进度](process/promote/progress.md)，不再将20项列为待迁移。

5000条Trace导出本次完整通过，镜像重试/确认和服务端导出、磁盘失败隔离定向通过；历史镜像pending/500根因仍未确定，不据此增加重试机制或声称旧数据已补齐。根null原生政策及复杂任务自主生成/效率收益保留原覆盖边界，不为它们重复开模型。

2026-10-26再次按原需求复核后，用户批准的N01/N02/N04已完成；N03通过隔离H2先确认部分采集回执缺口，再修复并6/6通过。范围与后续候选见[再复核方案](process/promote/reassessment-20261026.md)，最终标准入口测试/构建/类型证据见[进度](process/promote/progress.md#原需求再复核后的实施2026-10-26)。N05–N08未启动，不重开第一批或R10/R11。扩大CLI lint检查另有4项未改代码中的既存问题，已在`e470dafd9`同样复现；它们不属于新增业务缺陷，本次未扩大类型/错误处理改造。

## A13 重启检查中的无关模型输出

类型/状态：已观察，原因待定位。2026-10-26 master `7b8c0050e` 公司环境重启后，TestOnt01 / Max / `zhipu/glm-5.3` 的首次原生文件问题读取成功并 `end_turn`，但报告处于读取期间变化的 `stale` 状态。随后明确要求沿实际路径只读一次 `offset=0/limit=20`，模型却输出 `Z.ai Built-in Tool` 的无关图片/网页内容；Trace `trace_cff56f20-a861-43e9-8939-0494fc527aa0` 仅 1 次模型请求、0 次 ShenBi 工具执行，50s 时点击停止并得到 `aborted`。不能根据文字推断 ShenBi 执行了外部工具，也不能据此认定是本轮重构回归。

后续先分析现有 Trace 的供应商输出及接入配置，区分上游行为与引擎工具调度，再决定是否需要修复；不先增加关键词门禁、自动重试或另开完整业务评测。必要复验仅为同一只读请求确实调用原生 problems、返回稳定报告并自然结束。四端口、登录与原生问题面板已通过，完整现场边界见[本次加载记录](process/promote/progress.md#最新-master-重建公司配置重启与必要检查2026-10-26)，证据目录 `D:/tmp/shenbi-master-reload-20261026/`。
