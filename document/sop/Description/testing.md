# SOP 与 Markdown 计划持续开发验证

2026-10-19 18:56本批核验：trace_183c0408/run_97adda6d真实终态为18:50:37.476 batch_checkpoint，1687 metadata，171消息同刻持久。四个目标新鲜原生读回及独立账本复核通过：统计页7条、审批记录表draft 5条/metadata 5条/physical 8条；模型正文6/6/10为去重前口径，不据此累加。最终检查保持完整9列、4索引、主键/关联键和物理身份义务，四目标冻结expected/指纹不变。30目标顺序/scopes及21需求完整对象相等；原计划绑定内部unknown/pending未改。新消息真实工具仅TodoWrite、ToolSearch和三层db_read_context，无业务/DDL/工件提交调用。

当前19 completed、5 in_progress、3 pending、3 blocked；四个旧concern文本仍逐字保留，无resolveConcern审计，不能按模型汇总写为备注已清。当前仅证明保存/结构层，未证明经理真实统计、完整业务闭环或物理约束/触发器/运行时行为。原UI已核idle、无活动child/权限/输入，未自动续跑。证据：master-merge-1810/after-sop-batch-1850-agent.json、after-sop-batch-1850-summary.json、after-sop-batch-1850-ui.json。

2026-10-19 18:33维护验收：P088/P089合并提交 `428ff1bcbb03` 已推送master。core install、backend package、活动pnpm frozen install均exit0（前两者跳测，仅为构建证据）；受影响editor-ui4/Gateway2/ontology1/ResourcePublication1共8文件87项全通过，shell与preview两个标准生产构建均通过。原248项定向修复源码字节未变，直接复用既有结果，不重复计数。四服务恢复，正常刷新自动恢复原登录，实际TestOnt02快照/contents/formalflow及Agent代理均成功；clientBuildId以428ff1bcbb03开头。

保全：维护前后原160消息逐条相等，8元数据/8sidechains/7历史child/11附件、827stage（含原unknown）、draft links、revision1268快照/21工件及正式flow v1全等。session差异仅clientBuildId、hostInstanceId、toolRegistryFingerprint和projectName字段；两条工作区界面记录只更新时间，不声称整个session或工作区逐字节相同。UI导出ZIP中的messages是脱敏摘要，完整160消息另存before-agent.json/before-full-session.json；未把ZIP当完整IDB账本。

业务分层：用户确认详情数据显示与审批通过。原ShenBi恢复统计body并正常停止后，根独立正式定义读取200/code0，page/structure与当前草稿相同，正式URL表单/两表/日期输入和清空通过。管理员日期查询实际HTTP200/业务708，说明当前身份不满足部门经理规则，未作为成功聚合或A/M/B验收；经理M的已通过申请聚合、筛选及数据范围仍待真实测试。未猜测凭据、扩权、提交申请或再审批。证据为Temp/locode-p088-plan-receipt-20261019/master-merge-1810中的各result、formal-stats-comparison.json、stats-administrator-readonly-query.json及两张恢复截图。A02其余边界和A03–A08保持未完成。

2026-10-19 16:49：SOP非阻断修复已加载，并在TestOnt02原ShenBi会话实测通过。原会话正常完成3次模型请求、2次TodoWrite账本读取和1次checkpoint，工具全部成功，以batch_checkpoint正常结束；新trace为trace_dc4b433a-cdc4-402c-9f32-39c51df963c1，110条metadata。原131消息保留为新138消息的完整前缀；21需求、30目标的冻结内容及任务状态保留。运行重核更新了校验时间与部分重试计数，不宣称整个账本逐字节相同。原计划未知stage、pendingPlanSync及21工件/正式flow v1保持，未重放或提交业务。用户40字及61404字节原图片草稿已恢复，未由Codex发送。

已验证范围：隔离定向229/229与独立P089 19/19（共248项，不重复累计P088旧179或其中53项）；原完整shell106/preview154根类型检查及两个实际生产构建通过。将4个改动产品源全部纳入严格同图时，shell766→766、preview774→774，新增诊断0，存量问题完整保留，不表述为全源码严格检查通过。额外Bridge源别名/composite配置试验不构成标准包构建通过证据。core install、backend package、活动frozen install成功；跳测打包不当Java测试。实际浏览器单次PNG粘贴只新增1附件，复测附件已移除并保留用户原1图。证据统一在Temp/locode-p088-plan-receipt-20261019/minimal-nonblocking-load的preservation-result.json、verification-result.json、real-paste-result.json和verified-original-session.png；方案为同父目录sop-nonblocking-repair-plan.md。 本轮方案：修正MD回执误走API专用resolver，取消计划同步对send、TodoWrite及无关工件操作的全局前置；原unknown仅保护同一真实计划目标，原stage只读回执及其它工作继续沿既有权限/CAS。复用已有账本、状态与锁，不增加修复按钮、MD负证明、队列或SOP状态机。通用兜底建议限于未来复用上下文整理能力，不删除原请求、回执、账本或未消费输入来消除错误；本轮未实现该按钮。数据库默认稳定，不例行探测。业务T06/T07/T08及A/M/B闭环仍按真实结果单独验收。

2026-10-19 15:33故障核对：原run在15:29:35.848真实task_stalled，131消息持久；15:19:14原计划commit的MySQL CommunicationsException/EOF、rollback failed和15:19:44连接创建失败已从后台日志确证。原MD update stage的独立operation GET虽HTTP200/code0，status仍unknown，不能写为提交失败或恢复通过。P088自动计划恢复先进入仅新建API的resolver而被类型限制拒绝，旧mock未覆盖真实MD类型；正准备只读回执恢复及集成回归。P089用户图片粘贴重复附件正在隔离回归。当前仅保存原131消息/6metadata/fullstage和原回执；未清IDB、未重放、未刷新/部署、未发送用户图片草稿。按用户条件SOP及自动续跑暂停，服务保持；离线候选或后来只读请求成功均不解除暂停。证据 `Temp/locode-p088-plan-receipt-20261019`，候选验证结果后续按实际补记。

2026-10-19 11:58正式PC入口验收：原生根ModuleInfo回读pageCode=7ed4be7eb6382b45bffd5f56830ff658、lastUpdate11:51:14，确认ShenBi菜单提交已落库。runtime菜单对补入的未直接授权祖先会清空pageCode（UserAuthManagerImpl.completeModuleTree），不能仅凭runtime父项缺字段误报保存失败或自动扩权。正式PC定义200/code0；无draft参数的真实页面显示“新建申请”，点击打开“新建请假申请”的类型/起止时间/事由及提交按钮，取消关闭通过。仅管理员界面检查，未提交，不证明员工/经理/人事权限或闭环。首页GET/appSetUp与实际根入口仍指旧mobile，确认为P087能力缺口；已提供现有PC直达路径，不重建页面。证据maintenance-1114/navigation-formal-review-1155.json、raw-menu-root-1157.json和formal-pc-new-leave-dialog-1156.png。ShenBi11:58:13.232正常batch_checkpoint、98消息持久；11:57收尾纠正已实际消费，ToolSearch循环已止，保留原账本。

2026-10-19 11:43维护后核验：P086已加载并提交推送`11610dc16`；活动75/75、两个完整前端strict/typecheck和生产构建通过，原严格选项及106/154检查根保持。后台core安装/打包与活动frozen安装全0，跳测不算Java测试。四服务恢复后，两前端loginConfig200/code0、3100health200/ok、真实TestOnt02快照200/code0/revision1223。原293消息正文、6计划/队列元数据、7历史child状态、14草稿与正式flow v1全部对象语义全等；整个session记录不全等，仅正常reload引起的clientBuildId/hostInstanceId/topUnit三字段变化已独立列明。原绑定owner保持Toftxj8v，错误host已改为同owner，未写任何角色/授权或业务工件。11:41:49用户指定请求已在原会话正常发送，真实模型upstream200与Read/Grep成功，原预检阻断已跨过；新建正式入口与A/M/B业务仍待验收。证据maintenance-1114/preservation-result.json、after-owner-context.json、fix-commit-push.json及frontend-validation。只读批量回读曾误用对象包装得到not_found，保留原响应后按实际JSONArray合同纠正并核14/14，未发生业务写入。

最新现场限制（2026-10-19 11:29）：用户已恢复SOP工作，但外部A/M/B测试因缺少新建请假入口暂停。维护前TestOnt02快照HTTP200/code0、revision1223，15原生对象完整读取成功；数据库历史暂停不作为当前自动续跑依据。PILOT-086的错误host租户也导致11:02/11:03计划绑定模型前拒绝，原绑定owner仍正确，禁止重绑。原会话293消息、6元数据/91条applied输入及15原生对象、零outbox/冲突、空输入/无活动child已封存；实际IDB备份是指定记录子集，TraceZIP不是完整账本。11:29远端11文件及审阅修复9文件已逐写rawCAS/四端口零监听装载，独立回执保留；原停服即时检查曾见退出中的监听，随后fresh核六旧PID全部退出且端口零才执行源装载，没有重放停止或loader。当前按要求重建与跑活动检查，服务/原会话恢复及真实角色保存仍待；不将隔离75项、两个完整严格候选检查或跳测构建当业务验收。

所属领域：sop。状态：第一期实现已接线，集成与真实试点分别待核定。更新日期：2026-10-19。本文件维护验收矩阵，不预填现场长期模型通过；本期命令、结果、限制由 [执行计划](../process/01-sop-phase-one-plan.md)最终记录。遗留见 [backlog](../backlog.md)。

2026-10-19 08:24续接核验：用户已确认IDE修改完成，协同暂停解除，根于08:24:22从同一原session正常GUI继续；原99消息及83条applied输入保持。当前HEAD `d10053990`，fresh工作区HTTP200/code0、revision1030，三类发布状态HTTP200/code0，界面已稳定。下一批只先核“我的请假”弹层修复、依赖只读API正常发布与真实页面读回，之后继续其余功能。以上仅证明恢复入口与原生读取，不据此补记任何发布、UI功能或业务测试通过。

2026-10-19此前现场检查点与协同暂停：用户当时选择等待其他IDE修改完成再继续SOP集成，状态为paused_waiting_for_ide_changes，后续开发、测试及自动续跑暂停。自动监控当时PAUSED、实际UI idle；原session99消息及输入队列83条全部applied/pending0已实际核定。原生提交revision1028保存submit/detail/PC我的请假；发布状态只证明这些是当前草稿，my/todo/stats/approve/reject/detail及三PC仍unpublished，submit仅旧版本published而当前modified。08:02:48真实8890草稿浏览器渲染成功，但点击新建申请后dialog数0；实际my请求`/apis/locode/dde/run/ad68291ae431b406199080?pageNo=1&pageSize=20`为HTTP200/业务604“接口不存在”，不是列表数据通过。证据为Temp `locode-services-20261019/pc-my-first-runtime-check.json`、`pc-latest-readback.json`、`dependent-apis-readback.json`及`post-hmr-native-status.json`；未实际发布或执行请假/审批业务写。

外部IDE/Agent变动于08:04:49触发HMR/client_abort，原压缩96消息及1条待消费补充保留。08:06:57根正常GUI从原session续接，08:07:23再次HMR；新trace `2065449c-4180-4df7-821e-1a28aa69e7c5` / run `a35892a4-14a6-48eb-8c01-e43a042514f7` 于08:07:25.109真实agent.run.failed、stopReason=interrupted，末尾99条checkpoint已持久。当前数据库及原生读取HTTP200/code0，不能把此次协同暂停归为数据库故障。待恢复后实际验证PC顶层弹层打开/关闭、待办原flowInstId关联与翻页、统计yyyy-MM-dd和列渲染、submit审批链快照及残余包装收敛、approve/reject历史字段和流程/业务双终态，再发布并做独立身份运行；不得将静态发现、preview或管理身份读取扩大成正式A/M/B通过。

2026-10-19启动与续接实际核验（07:53–07:55）：四监听为8080/PID33208、3100/PID18320、5173/PID35348、8890/PID13428；后台直连及两前端代理loginConfig均HTTP200/code0，3100 health为HTTP200/ok。正常GUI刷新恢复原token，原session148消息及79条applied输入已只读备份；浏览器TestOnt02快照HTTP200/code0、v2/revision1013，耗290ms；原计划只读POST及submit/approve/detail原生GET均HTTP200/code0。fresh结构分别为21节点/20边/3Script、8/7/0、3/2/0，不当新增保存或业务通过。07:55:03根按用户授权在原session正常GUI显式继续一次，当前恢复准备/working仍不等模型请求成功。数据库若再次中断则按用户条件暂停整个工作。T06/T07/T08以真实保存、独立回读、发布和运行分别取证；当前没有新增业务通过结论。API采用最少原生组件、尽量少用必要业务Script，非功能校验交平台及组件承担，不再按零Script或业务图重复保护分支验收。

10-17暂停收尾的独立校准：只解析monitor游标558之后的metadata，原trace末尾共1281行，SHA256为`9448E4149B825F2005177A10F92F02B8384899B8406BEA77C82B36A413EFFBC2`。第1274行为10:31:16.344 user-stop，第1279行10:31:16.405真实agent.run.failed/Stopped by user（CLIENT_ABORTED），第1281行10:31:16.836持久148条检查点；旧运行中索引不再代表活跃。特定IDB记录备份`actual-session-ledger-queue-before-pause-1031.json`保存于停止前，仅含146消息而非最终148或完整IDB账本；其中两条纠正均已10:26:50.946标为applied，关联原run及同一model请求。第二个Edit实际tool.execution.failed，后续读取不等保存成功；恢复须核原生结果。DB快照超时触发的整轮暂停、输入消费、模型停止与业务验收分别记录。

2026-10-17用户明确恢复试点，昨日额度暂停已解除，原HTTP429终态及99消息历史保留。今日四服务已启动，P081–083/P039包含在当前master与运行依赖中；原会话已通过正常UI续接并保存100消息，但在首模型请求前遇ER测试文件触发的Vite重载，未观察到该run根终态。PILOT-085另确认远端MySQL主库不可达、连接池为空，public登录配置200未作为业务就绪证据。用户选择恢复现有数据库/网络后，原Java PID17548自然补建8条连接（09:53:09–09:53:26），09:54:59 Hikari等待由4归零；09:56前原浏览器实际GET `/apis/locode/app/workspace/TestOnt02/snapshot` 返回HTTP200/code0、mode=v2、generation=0、revision=1009，原页面、计划正文和云同步恢复，环境与原生读取恢复通过。本轮未改配置、重启服务或重放未知操作。09:56:48.183正常UI在原session显式继续一次，进入trace `e1931665-7664-48c2-98b8-b656e29b9b2b` / run `f7ad9be2-1c0a-4c2b-bd5a-bcde56345974`；当时只见启动/委派决策，首模型请求及T06/T07/T08业务运行验收仍待，不能据此宣称完成。故障及恢复dump分别封存在Temp `locode-resume-backend-wait-20261017-0949`，原故障与前run无根终态事实保留。构建、保存与真实业务验收仍分别记录。

2026-10-17 10:05续接覆盖：原数据库与原生读取保持已恢复。10:04正常UI已回到idle；同tab导航记录证明09:59:32.124发生页面reload（timeOrigin=2026-10-17T01:59:32.124Z），非本轮根代理调用，Vite日志无对应新HMR记录，来源未知，不推定为源码缺陷。第二次续接trace e1931665仍仅5条server metadata、client索引running，未见首模型、业务写或根终态，不将其认作当前仍活跃，也不补写failed/completed；原101条检查点保持。10:05:23根按既有授权在原UI从同session第三次明确继续一次，当时正在准备；随后实际trace_23d9d401-6d01-4d1e-832e-a9be22c32eea/run_a4ececa7-830c-4713-8dd1-e3977089f47d于10:11:53.220进入turn1，10:11:53.468发送glm-5.3模型请求，10:11:55.168上游HTTP200、.174收到首个message_start；10:13:27起真实TodoWrite及Read已执行，原检查点到107条。恢复校验约367秒，期间元数据读取及工作区提交处理栈有变化，不定性为死锁；未知提交仍不得重放。最新游标以monitor实际为准。此前中断证据保留，环境恢复和显式续接均不等于T06/T07/T08业务验收完成。

此前当前分支合并验证：Java53、P083原范围前端128、结构化提问87项分别通过，重叠不相加；后台JAR、3100和8890生产包构建通过。当时5173生产构建在严格检查阶段被既有PILOT-039的144项诊断阻断；合并前后只读CompilerHost逐项对照新增0、移除0，基线证据保留在Temp `locode-pilot-master-merge-20261016`。

用户随后将PILOT-039提升为P2并授权修复。原完整`@shenbi/locode-shell type-check`现为144→0，5173生产构建和3100生产构建通过；strict、exactOptionalPropertyTypes、noUncheckedIndexedAccess仍全为true，原源码/测试及引用依赖检查范围保持，未改tsconfig或依赖声明。相关8包构建/类型检查与Core/Node浏览器边界通过；Core相关201/201、MCP全量1058通过/0失败/1既有Windows符号链接权限跳过。新增18项已计入上述范围，覆盖显式undefined清空、键存在性/结构克隆/指纹、原生正文缺失诊断、零重放及false/0/null投影；不累加作者和独审的重叠结果。证据在Temp `locode-pilot-039-strict-fix-20261016`。构建仍有既有大chunk提示，未放宽类型或包大小阈值；当时四服务与真实模型保持暂停；10-17已按上述证据恢复，以上代码检查仍不替代业务运行验收。

## 验证口径

两个核心同时验证：六因素裁剪的自主 SOP 指导；指定 MD 计划在 IDE 内持续小批、实时本地记录、平台进度保存和刷新/中断原会话恢复。类型/构建、静态内容、HTTP200、旧恢复矩阵或模板可读，不能替代当前浏览器及真实模型验收。关闭页面后台续跑永久不在范围。

自动化夹具归 owning tests/code，运行不固定读取 document。历史终态样本与 unknown 操作禁止为了验收重放；真实写入只限当前授权环境/数据/切片。

## 确定性与浏览器矩阵

| 范围           | 必须核对                                                                                                            |
| -------------- | ------------------------------------------------------------------------------------------------------------------- |
| 指导裁剪       | 熟悉局改简化，陌生/未知有界确认，权限/数据风险增加相关核对；可跳过/关闭，无强制总体/本体                            |
| 阶段关口       | 生成计划时明确需求/设计/开发/验收的适用阶段和人工确认政策；缺失/冲突先澄清，免阶段确认不代替原生写入/发布许可          |
| ER 先设计      | 对应 ER 设计先原生保存并独立回读；按计划/会话中明确的审核策略，再走 DDL 预览和发布；设计变化重新核对，不重建已有表      |
| 文件入口       | 普通 docType=plan 创建/读写/过滤/目录；无独立进度工作台/命令及旧JSON依赖                                            |
| 页面端选择     | 新页面未指定默认 PC；显式双端独立身份/导航分别验收，仅移动按明确要求；编辑原页保留端类型，默认不冒充用户确认            |
| 助手新建计划   | create_plan显式path/source/expectedAbsent，实际plan类型与保存读回成立；同路径拒绝覆盖/改型，pending继续原ID，不重建 |
| 规划并选择本体 | 先locode/SOP裁剪，保留选定本体；reviewed draft与published路径分开，规划不自动授权实施/发布，无通用发布硬门禁        |
| MD语法         | 稳定T01/验收ID、清单字段、重复/缺依赖诊断、自由MD完整读写，不将状态当passed                                         |
| read/stage     | 列候选/全文native基线；过期source拒绝；stage未保存，原commit+独立读回                                               |
| 绑定           | bind/status/detach单工具、root-only；真实selectedTaskIds、scopes映射；空绑定不伪称范围登记                          |
| 内部验收       | requirementSource可读、requirementIds范围、local allocations、真实源/目标verify；未分配/unknown不通过               |
| 本地保存       | 原session完整BatchProgress先存，关键工具/批边界记录，不按token落盘；原pending写前保留                               |
| 运行中追加     | 同 run 下一安全请求只注入一次；未消费消息跨 checkpoint/Stop/error/压缩/刷新保留；回执丢失用原 clientID，不转重复 send |
| DB/ER 选择     | 两轴独立核零/唯一/多候选；多个须会话/计划明确，否则询问；失效/冲突不退首项；零 ER 创建保存回读及原 receipt 防重复      |
| 自动MD同步     | 只替换合法标记执行区，人工正文保留；原生CAS、独立readback后清pendingPlanSync；失败保留待同步状态，不阻断正常记账或无关工作 |
| 不确定计划写   | stage提交前存pending；已派发unknown只读原operation，零重放；明确未派发/拒绝单独归因                                 |
| 部分保存       | 工件成功而MD失败仅补计划；MD已committed读回失败继续读，不能重新写工件                                               |
| 人工变更       | 背景/选定任务意图变更记录conflict，相关目标重读评审/rebind；无关工作继续，进展文字不制造完成或删除历史账本            |
| 原会话恢复     | 同origin/浏览器存储/app/tenant/user/engine定位原session，用户继续才send；不跨端猜账本                               |
| 所有权         | Web Locks保护同owner plan/session send，重复send拒绝；无Web Locks明确拒绝，非浏览器进程锁不冒充跨端                 |
| 多计划         | 独立会话/进展，正文关联可选；重合工件依native CAS，无全局对象串行承诺                                               |
| 子代理终态     | 已有前台工具卡与小队均按实际 completed/incomplete/failed/canceled 更新；慢存储及密集 delta 不阻塞界面终态，显示终态不冒充持久回执；旧会话迟到事件不进入新会话 |
| 停止与引擎差异 | checkpoint真实停止，暂停不因刷新解除；Mini不支持的send policy明确拒绝，Max/Mini各自验证                             |

源码测试入口：[MCP/Bridge/Core owning tests](../../../locode-www/vendor/claude-lib/test)、[Skills 测试](../../../locode-www/packages/locode-skills/test)、[文件创建测试](../../../locode-www/packages/editor-core/src/create-editor.test.ts)。公开入口变化还须 browser-safe、build/export及 Browser/外部stdio协议检查；构建skipTests不作测试证据。 本仓根 POM 默认 `skipTests=true`，Maven 真实验收须显式传 `-DskipTests=false`，并核对 Surefire 的测试数、失败数和跳过数；默认跳过的 `test` 命令即使 exit 0 也只算编译。

## 真实持续开发与故障恢复

固定实际计划、任务/模型/引擎、平台/环境、身份与授权，至少两到三批穿过两个实际相关领域。每批保存、独立读回/verify并记录MD同步状态后继续，不逐批停止或等“继续”；pendingPlanSync不阻断正常记账或无关下一批，unknown仅保护原目标的新写。记录完整必需分母和未决项，不能用模型提前最终回答关闭未完成范围。

在模型等待、批间、verify后、工件保存或MD同步中刷新/中断；用户继续原session。分别注入工件响应未知、工件成功计划失败、MD CAS冲突、计划回执未知、MD已保存清pending前中断。核零额外业务POST、手工正文保护、原身份/结果/剩余工作；暂停、维护停止、transport/provider错误单独归因。

清本地存储或更换站点/用户/应用/引擎明确无完整恢复保证；重新核材料不冒充原执行恢复。关闭页面不派发新工具，原已受理操作按回执核，不推断为撤销。

## 本地受控加载核验

维护加载须先核真实主/子运行终态和原生回执，保存原会话及完整文档，确认无待授权、未知业务写、输入附件草稿和未保存编辑；正常关闭页面连接后，逐次实际写入前在同一进程复核四服务零监听与全部原字节 CAS。已知派生子代理状态队列等待必须与未知业务写分别审查，不伪造 IndexedDB 读取成功，不清存储。任何失败立即停止，保留锁、失败回执和暂存文件，依据已知结果另行评审恢复，不重跑原加载器。

PowerShell 的真实文件替换必须先在独立临时文件上验证：`[IO.File]::Replace(source, target, $null)` 在本机 PowerShell 7.6.5 会把备份参数绑定为空字符串而失败，不能只凭脚本语法检查通过；传递实际 null 值 `[System.Management.Automation.Language.NullString]::Value` 已实测替换成功。已有与新增目标分别验证原字节、替换后字节及新增碰撞拒绝；代码加载后再单独执行活动回归、重建、登录/代理及原会话/原生内容保留核验。

## 真实试点与成本

至少两个自然迭代共同观察指导与持续开发，按相近工作项或前后对比记录首个可用成果、人工提醒、跨工件遗漏/返工、MD维护、续接、冲突/unknown、质量和模型/环境费用。条件不一致只报观察；未取得真实数据不宣称净收益或长期压力通过。

采纳率、步骤完成率和Agent墙钟不能代替人工节省；修复、失败和重复测量计成本。无改善先缩提示或停止扩展，历史S0–S4预算/ROI不适用新一期。
