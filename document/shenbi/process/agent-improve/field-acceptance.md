# B15 现场闭环验收准备

本地代码、隔离夹具、模型试跑及安装包检查见 [执行进度](progress.md)。本表记录最终现场验收的准备与实际观察。用户已指定直接使用当前登录的UserD（测试开发）及当前TestOnt01应用；本轮使用独立B15工件和测试数据，不重放旧审批实例。

2026-10-13 用户明确授权本测试项目中所有计划相关操作，包括同步。本轮新增唯一约束测试数据的插入、重复拒绝和精确清理依此进行；每次写入仍绑定新鲜目标与期望，旧实例不因授权扩大而重放。

## 当前证据入口（2026-10-13）

批次唯一状态见 [执行进度](progress.md)。按用户调整后的当期mustscope，B01–B15产品合同、正式回归与代表性现场已收口；本页原严格F01–F10任务及历史false没有统一升级为passed。下方历史观察保持原时点，当前入口以本节引用的实际原件为准。

- F01 身份/作用域：UserD/Uuxbgvbt、TestOnt01/Toftxj8v及独立普通UserB/Uscubjwi已由原生currentUser、开发stdio与正常运行页确认；应用关联资源/模块、菜单权限与版本按各轮新鲜证据绑定。见[UserD原生观察](field/userd-testont01-20261010/f01-observations.json)、[UserB独立身份](field/f06-userb-independent-login-20261013.json)、[F07实际授权](field/f07-b15-testont01-20261013.md)及[普通角色LIST拒绝](field/f10-userb-normal-browser-list-denial-20261013.json)/[CREATE拒绝](field/f10-userb-normal-browser-create-denial-20261013.json)。外部UserB PAT未建立，真实跨租户样本未field，不冒称整套矩阵通过。
- F02/F03 材料/需求/计划：文本需求、跳过本体、真实模块和计划已保存原生回读；Word/PDF完整提取、来源/hash及公开stdio全文已完成，原模型v3及人工候选分开，32条款仍未批准/验收，见[需求草案保存](field/f02-oil-requirements-native-draft-20261013.md)和[质量审计](field/f02-user-anthropic-model-v3-quality-audit-20261013.md)。采用本体多轮、竞品/规范全正向场景不伪造现场。B07原[stdio v7](field/f02-b07-stdio-research-readonly-result-v7-20261013.json)339/340、整体false：官方域名公司DNS198.18.0.47被公网门禁拒绝，同URL正向配对仍待外部条件，见[网络判读](field/b07-stdio-v7-materials-and-network-boundary-20261013.md)。
- F04/B03 数据库：旧[F04](field/f04-b15-testont01-20261012.md)保留物理结构、唯一索引和19位主键精确查询/更新/删除证据。另选f068隔离设计的[共享草稿创建96/96](field/b03-live-source-create-v2-20261013.json)、[候选87/87](field/b03-live-source-candidate-readonly-v2-20261013.json)、[单件保存96/96](field/b03-live-source-save-v2-20261013.json)实际完成，tableId1aj61t98Sq-I8cVrvwlFng及fingerprint只取成功原回执/native回读，ID/NAME两列挂载真实sources.draft；stage一次commit、1151/app129/gen1、unpublished，native/publicstdio全文相等。19份可读正文包含所选f068，18份未选旧正文含dirtyf57保持，另testStats仅summary；无DDL/DML、全局sync/outbox。多文档Browser选择及错提案拒绝、正式多库/同名表回归保持，新f068本轮未单独取得UserD Browser正文，不计自主模型生成或物理发布。
- F05 页面/API：本人页面/API加载、输入拒绝、单次有效POST及本人GET读回、已保存/发布正文见[F05记录](field/f05-b15-testont01-20261012.md)。原失败及未知结果不自动重放；这些代表性结果不覆盖全部油料系统功能。
- F06 审批双终态：[普通UserB页面与本人待办](field/f06-userb-two-terminals-and-own-todos-20261013.json)确认两次正常通过/驳回HTTP200/code0和三个旧todo保留/新节点缺席；随后正式built CLI [v4完整原生回读](field/f06-patfix-new-requests-terminal-readback-v4-20261013.json)1175/1175，UserD申请、UserB审批，approve为instance C/node C/agree/业务approved，reject为instance F/node C/reject/业务rejected，fullPostProtectionVerified=true，零新业务/审批/模型重放。七journal[独立回放](field/f06-patfix-journal-terminal-offline-audit-20261013.json)36/36、7/7闭合。v2/v3原失败保持；未传登记acceptancePlan，官方acceptance仍unverified/fullF06Acceptance=false，不计计划ledger或全业务验收。
- F07/F10 菜单/权限/恢复：真实角色单次原生CAS保存、30未选菜单/18原授权保护、旧指纹拒绝、完成幂等及UserD允许/普通UserB业务403已取得，见[F07](field/f07-b15-testont01-20261013.md)及[撤权独立判读](field/f10-guard-readonly-adjudication-20261013.json)。未知写入/恢复/跨身份门禁由正式回归与原只读恢复证据支撑；原错误包装断言、非拒绝首次反例和历史失败不改写。未新增外部UserB PAT或权限专属网络故障现场。
- F08 Bubble：应用内单次补参/POST、本人查询、问答、已核页面ID导航和真实统计图表见[F08](field/f08-b15-testont01-20261012.md)。操作日志页四span仅改Typography.Text，保存48/48、发布28/28及普通UserB实际一行[DOM/截图](field/f08-userb-log-page-repaired-visual-20261013.json)通过。正式runtime-forms/selection/四方法transport回归与实际POST支撑当期通用办理能力，见[四方法回归](field/f08-business-transport-verification-20261013.json)；多轮补参、撤权重发现、活动待办导航及对应业务PUT/DELETE没有新增现场验证，不将参数卡PUT/DELETE或MCP数据CRUD计为业务修改/删除。assistantWriteEnabled=false仅为保留声明，不是强制拒绝开关，本轮未通过Bubble执行审批；不要求Bubble MCP。
- F09/B08/B10 计划与开发跨入口：Browser原生计划五目标/16REQ审阅、单次原stage提交1146及保护667/667见[工作台实际接续](field/f09-public-progress-native-plan-20261013.md)；[fresh builtstdio重启恢复16/16](field/b08-b10-plan-restart-stdio-readonly-v1-20261013.json)确认完整source/identity/投影一致、零写/模型。12未分配REQ、两API runtime stale、其余三目标runtime unverified及全publication unverified保持；计划合同完成不等于全部计划目标完成。B10按共用合同和代表性原生链路收口，不宣称所有工具现场双入口各写一次。

本轮新MCP修复仅本地公开CLI构建/分发/部署验证；同事原npm4.1.0已发布，本轮未再npm发布，外部客户获得新修复仍需实施人员后续正式发布。F06+B08阶段b91f67a20已提交、推送并fetch0/0；最终阶段交付包括B03、最终文档及原始证据；对应提交号与远程同步结果以Git实际记录为准。所有历史strict all-required原false、未覆盖样例条款、B07网络边界、计划acceptance未验证和Browser新f068正文未单独取证保持。

### F08 参数编辑与业务生命周期的验收范围

[实施计划 3.2](implementation-plan.md#32-bubble-业务链路)要求补参保留已知值和来源，并区分待补、待提交、执行中、未知回执及业务完成；本表 F08 的“参数更新”包括提交前多轮修改参数后仍保留意图、已知值和来源。补参编辑与已保存草稿的更新、撤销是两个不同层面的行为，各自需要相应证据。

实施计划未为当前测试应用明确规定新建“本人草稿更新”和“本人草稿撤销”两个业务动作。2026-10-12 目录观察确认当前没有这两类已授权能力，且本轮成功办理只覆盖 POST，该不可用与未覆盖事实继续保留。用户列举的 POST/PUT/DELETE 办理能力仍须按真实接口效果和授权范围验收；已知能力的补参编辑不能证明业务记录已更新或删除，单次 POST 也不能证明所有写操作路径通过。若为后续验收新增草稿生命周期能力，应先绑定独立需求、目标与期望，不由 HTTP 方法推导业务动作或终态。

## 所需现场信息

- 一个可用于测试的隔离应用ID、租户及数据库资源ID。
- 数据库设计文档ID；若有多个资源或文档，由开发人员分别选择。
- 申请人、审批人两个测试账号名称，以及可用于菜单/接口访问检查的测试角色。无需在文档或会话中提供密码。
- 已有业务能力的标识和测试数据范围；新建测试工件使用独立名称与真实模块，不覆盖现有业务成果。

当前应用、租户、UserD、唯一关联资源、两个设计文档候选及UserB账号和独立登录态已记录，不需要重新提供这些名称或登录；执行前仍读取新鲜授权/版本。用户已授权计划相关测试操作，以上旧候选许可保留为历史范围，不自动将旧审批实例纳入本轮重放对象。

若本轮确定只交付本地代码、隔离夹具和安装包，下表保持“现场未验”，不将该范围转换为现场通过。实际部署、发布或业务办理结果须按本表另行记录。

## 2026-10-10 历史候选与只读前提

2026-10-10继续审计确认，缺口是当前验收范围与新鲜原生证据，不是仓库完全没有目标或账号。以下历史身份可帮助后续选择和读取，不能直接扩大旧授权或重放原流程：

| 候选                    | 已知身份与来源                                                                                                                                                                                 | 当前限制                                                                                                                                                                                                   |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 公司VERTICAL-001        | TestOnt01 / Toftxj8v、模块9608a7606877b2452a1cdc、数据库TestOnt01:H2；UserA / Urlk7ejo、UserB / Uscubjwi；[历史最小授权](../agent-evaluation/vertical-001/access-change-proposal.md)           | 仅七个旧评测接口及VE*20260928_REQUEST / AI_TEST*数据，不包含新B15工件、菜单或扩权；[今日未完成报告](../2026-10-09-verify/17-current-unfinished-report-20261010.md)要求原两流程不重决、不重提、不加第三实例 |
| 本机check-1003          | SC6FB2 / Tydmpovh、模块TUU-VzJYL-\_uUWQzXXau7A、资源KIjh8CsqOwq93LPR6eux4w、schema shenbi_check_1003_6fb2；[历史run manifest](../check-1003/runs/local-20261003-143730-6fb2/run-manifest.json) | 今日公司环境不提供原本地目标；不能自动切库、启动另一环境或重新准备资源来替代原分母                                                                                                                         |
| TestOnt01数据库设计文档 | [2026-09-30只读记录](../2026-09-30-workflow-module-contract.md)中ER文档f57f68e259323e623ad0b5e256174a1f                                                                                        | 当时唯一不代表今日唯一或本轮已选择；仍需当前资源/doc归属与候选发现                                                                                                                                         |

本轮只读观察当前IAB已有标签：URL为TestOnt01，标题“库存管理系统”，工作台“测试与演示”，当前显示“测试开发「组织管理员」”。现有领用申请创建Gateway引用VE_20260928_REQUEST，界面显示正式版已发布、草稿未同步及4项待发布。没有刷新、执行、保存、发布或改权限；页面没有WebMCP工具。这些UI信号只证明当前可见登录和既有编辑状态，不能代替native userCode、tenantId、generation、资源/doc发现、业务能力目录或申请人/审批人运行身份；F01仅有部分前提观察，未通过。

### 用户指定范围后的新鲜只读发现

用户明确回复“当前登录的就是UserD 测试开发账号，直接用这个”。本轮直接复用该登录态，不要求重新登录或重复提供账号；当前身份先按用户确认记录，不能由应用的lastUpdator字段推断。

2026-10-10 14:29～14:31，当前ShenBi Max执行F01只读任务，trace为`trace_de028111-ae2f-46e8-9b5e-4fc7233ac82b`，约75秒结束，当前目录显示110工具、11技能、0子代理。原生GET响应独立核对如下：

- 应用`TestOnt01`、租户`Toftxj8v`；generation=`1`、projectIdentity=`1DBvOfOKQgy8pnMmUL93cg`、projectRevision=`48`、gitConfigRevision=`3`。这些版本是本次读取，不沿用历史记录。
- 应用关联资源目录只返回`TestOnt01:H2`（D/H2），不是以租户总目录的第一项作为目标。现有`read_context`指定该应用/资源成功读到19张表，未执行DDL或业务查询写入。
- 本轮`tableDesign`目录只返回`f57f68e259323e623ad0b5e256174a1f`，moduleId=`TestOnt01_TestOnt01:H2`；文档草稿标识为`6b3e1f22f4a65cfebb6df27c9969faeb`。因此当前资源与文档各有一个候选，无需多选。
- 原生模块目录可读，共32个；未创建B15模块。旧`9608a7606877b2452a1cdc`及其成果仅作识别，不能据此重放旧实例。

该轮同时暴露两个未完成点：`mcp__locode_db__list_resources`依赖租户级资源目录而被拒，尽管应用关联目录和指定资源上下文可读，正在修正应用发现路径；业务persona能力目录尚未读取。模型曾以两处lastUpdator=`Uuxbgvbt`交叉印证当前userCode，这不构成登录身份的原生证据，F01不因此记通过。以上观察没有保存、发布、修改权限或调用业务接口。

后续使用所发现的唯一资源/文档，并创建独立B15模块及工件；仍需取得原生当前身份和两persona目录，记录版本、权限、原生行为与双账号审批的实际边界。旧最小授权和旧未知回执仍保留，不自动扩大或重放。

### 2026-10-10 F01 阶段状态：原生身份与修正后的应用发现

以上为第一轮观察及当时缺口，后续证据保存在 [F01原生观察](field/userd-testont01-20261010/f01-observations.json)。正常工作台导航触发`GET /apis/locode/sys/auth/currentUser`，HTTP200/code0独立确认loginName=`UserD`、userCode=`Uuxbgvbt`、userName=`测试开发`；证据只保留身份白名单，不保存凭据。该读取取代lastUpdator推断，第一轮错误推断和拒绝记录仍保留。

应用`TestOnt01` / `Toftxj8v`的generation=`1`、projectIdentity=`1DBvOfOKQgy8pnMmUL93cg`、projectRevision=`48`、gitConfigRevision=`3`只代表已记录的这次GET，不能沿用于后续写入。应用关联资源目录返回唯一`TestOnt01:H2`；当前设计文档目录返回唯一`f57f68e259323e623ad0b5e256174a1f`，草稿标识`6b3e1f22f4a65cfebb6df27c9969faeb`；模块目录本次为32个。这些对象已由新鲜原生读取确认，不再列为当前未知身份或待选范围。

DB资源发现代码已改用应用关联目录，第二轮14:39～14:40的ShenBi Max trace=`trace_c9d4d968-5265-4863-a3e8-99da911c8576`通过`list_resources`和宿主设计文档发现取得一个资源、一个文档，界面未报告工具错误；110工具、11技能、0子代理是界面显示，不能替代业务persona授权目录验证。网络捕获有截断，不能据此证明期间没有任何写入；两轮UI近似耗时也不构成匹配的效率比较。

F01仍缺当前业务persona授权能力目录，`f01FullyPassed`与`b15FullyPassed`均保持false。独立B15需求、计划和模块生成正在进行，尚未收束并完成对象/版本/内容的独立回读，F02/F03不记成功。Word/PDF与网络资料、物理结构、页面/API/审批/权限/业务运行和双账号终态仍未验；旧两审批实例与旧未知回执不重放。

以上是 2026-10-10 14:40 阶段的判断。业务目录在下节取得；F02/F03 最小样例及后续 F04/F05/F08 部分结果见本页顶部“当前证据入口”。这些后续结果不改写本轮失败，也不使 B15 整体完成。

### 正式门户业务目录（15:02）

独立正式门户`http://localhost:8890/#/app/TestOnt01`自动恢复为UserD，native currentUser再次取得`Uuxbgvbt`，没有draftPreview参数。当前实际菜单中助手模块`mu4wn98v`指向正式页`mu4w7smip6i4mi`，正式definition包含AgentBubble/default。业务API目录本轮50+8完整分页，共58个唯一能力ID，末页nextCursor为空；当前导航11项。身份、scope、requestId、定义摘要和全部能力标识保存于 [新鲜业务目录](field/userd-testont01-20261010/f01-business-discovery.json)，不是由旧聊天或developer ToolSearch推断。

本轮只读消息因恢复的10月8日会话权限/定义变化被拒绝，UI要求新建会话；当前页面未显示新会话控制，继续核实入口。目录发现不代表本轮问答、查询、办理或图表已通过，F08仍未验。未删除旧会话或扩大授权；网络截断不作零其它写入的证明。

## 验收顺序与证据

| 序号 | 小闭环               | 执行动作与检查                                                                                                          | 必须保留的实际证据                                                                                                         |
| ---- | -------------------- | ----------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| F01  | 当前身份与应用       | 用当前账号读取应用、租户、资源、模块与原生generation；Browser ShenBi与外部stdio发现开发能力，Bubble在应用内发现业务能力 | 原生身份/对象ID/版本及各自目录；不保存token                                                                                |
| F02  | 材料→需求            | 提取选定Word/PDF/text，检索可访问规范和竞品资料；保留来源并确认歧义                                                     | 来源hash/版本/引用、稳定REQ编号、确认与待决；不可读资料明确失败                                                            |
| F03  | 本体选择→计划        | 分别观察采用与跳过本体；显式绑定原生计划基线，保留完整目标和需求分母                                                    | plan/doc/module IDs、CAS版本、结构化projection和可读计划一致                                                               |
| F04  | 数据库目标→结构      | 多资源/多文档时观察未选不得隐式写；选定后生成独立测试表并按真实层验收                                                   | resourceId/docId/tableId、原生metadata与物理结构回读；逻辑保存不算物理通过                                                 |
| F05  | 页面→API小闭环       | 保存/发布版本分别回读；实际页面操作加载、查询和一次指定测试提交                                                         | 当前页面与实际加载API定义摘要、native版本、真实调用目标/HTTP结果/断言及run身份                                             |
| F06  | 单级审批双终态       | 两个不同账号分别申请和审批；通过与终止拒绝各一个独立测试记录，回读原生实例/节点和业务记录                               | published flow/node/version、真实申请人/审批人、instance/node IDs、同一主键记录的双终态；退回/条件拒绝策略不冒充已支持终态 |
| F07  | 菜单与角色访问       | 指定角色权限预览、原生CAS保存并回读；不同角色实际进入菜单和调用接口                                                     | 完整授权快照、变更范围、fingerprint、访问允许/拒绝结果；未选授权保留                                                       |
| F08  | Bubble应用内业务闭环 | 同一应用和账号经8890应用内运行时执行问答、导航、本人查询/待办、参数更新、一次测试办理及统计图表；不调用外部MCP          | 当前授权能力、完整参数/意图、真实办理回执、ChartSpec与原始查询来源；撤权后重新发现；不要求业务MCP                          |
| F09  | 跨入口计划接续       | 内置Agent产生可审阅进度stage，MCP读取同一plan；明确提交后相互回读                                                       | 原生plan版本、需求/依赖/成果ID、已保存/发布/运行分别记录；当前可信证据与重启后的历史证据区分                               |
| F10  | 冲突与未知回执       | 隔离目标上观察版本变化、当前账号撤权、重启/压缩及未知写入恢复                                                           | 原始失败与stage保留；只读恢复记录、没有重放写入；已有通过不验证新版本                                                      |

每个用例在执行前固定目标、需求、输入和期望；执行后追加对象身份、版本、层、结果和证据位置。失败不修改分母，不人工补成果后记自动通过。不可用保留原因；普通JSON、持久lastRun或旧通过记录不能注入本轮可信验收。

## F02/F03 首轮现场观察（14:43～14:53）

本轮在当前UserD/TestOnt01运行文本需求、跳过本体和模块前置任务，保留 [原始观察](field/userd-testont01-20261010/f02-f03-initial-observations.json) 与 [停止状态截图](field/userd-testont01-20261010/f02-initial-run-stopped.jpg)。模型实际发现了模块创建工具，不能把多次泛搜索解释成工具不存在。新需求Write经单次批准后显示文件已创建；来源hash仍缺，两个native file read参数错误，后续内置Read仅显示前40/89行，尚未取得完整后台source、原生ID/版本和模块绑定。

指定新需求路径的stage受到旧Gateway的optDesc校验阻断。代码审计确认前置prepareArtifactStage会flush整个应用的待同步队列；后续刷新也可能校验无关草稿。本轮正在修正显式目标的同步就绪检查与只读刷新隔离，保留CAS及未知回执恢复。网络事件已截断，不能证明旧队列没有任何写入。旧接口不因新文档失败而被代修或重放。

随后错误路由到file_operation提交，被本任务操作者拒绝；操作者停止该轮生成，UI的CLIENT_ABORTED不表示用户取消总体计划。原始现场prompt未区分嵌入式Markdown自动同步而要求额外stage/commit，这一指引也需纠正。F02文本分支、F03跳过分支均未通过；模块和计划尚无创建及原生回读证据，后续修正按辅助继续另记，不改写首轮失败。

后续辅助继续已在 2026-10-12 取得需求、模块和计划的完整原生保存/回读，详见 [文档与模块验收](progress.md#2026-10-12-b15-userdtestont01-文档与模块原生验收)。首轮失败保留；该后续最小样例不能代表 Word/PDF/网络资料或采用本体分支通过。

## 本地服务恢复

如现场验收前发生pull/sync/分支切换，后台重启遵守根AGENTS的停止旧进程、core/reactor install、后台package和前端frozen install顺序。`-DskipTests`构建不算测试通过。后台重启后若前端显示登录页，先刷新恢复已有token，再检查登录态、API代理及受影响模块；刷新仍失败时才由用户手动登录。

未知业务写入先独立GET核对，不重复调用原写入接口。关闭页面或重启服务不是已提交、未提交或成功验收的证明。
