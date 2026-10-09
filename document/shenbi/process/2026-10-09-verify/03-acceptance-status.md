# 03 验收进度与剩余投入审计

审计日期：2026-10-09。只读基线 HEAD：`69750a6bd04276a2e348155bea985e493e37a095`。本轮只核仓库计划、分层报告、必要固定回执和后续交付差异；没有执行验收、HTTP、SQL、模型、浏览器或服务操作，也没有更新旧报告和通过数。下文“已通过”均带原证据范围与时点，不代表今日重新验收。

原能力优化计划应按[2026-09-28 review 第10.8节](../2026-09-28-agent-capability-efficiency-review.md#108-当前执行范围只保留明确收益和必要工作)的四项有效队列判断：第1、2、4项已有有界交付／收束依据；第3项机制验收有成果，真实五域质量闭环仍未完成。业务样本是能力证据，不能继续无限补业务，亦不能把样本局部成功称为通用优化全部完成。

## 1. 三个样本及其分母不能混用

| 样本 | 身份及范围 | 可保留的结论 | 不可扩大的结论 |
| --- | --- | --- | --- |
| 最初油料仓库重设计 | `TestOnt01`；监控历史 session `session_b30b13db-b563-451d-b567-dbe98da92ab4` | 原 review 记录用户确认业务重设计完成，原 `testont01-agent` 已暂停；这是原业务结束／转入优化分析的依据 | 保留元数据不覆盖全部历史；不能反推全量独立业务验收、生产工时或优化前后总成本 |
| `VERTICAL-001` 公司合成五域切片 | `TestOnt01 / Toftxj8v`，模块 `9608a7606877b2452a1cdc`，目录 `VE_20260928`，原 `TestOnt01:H2` 测试资源；原 UserA `Urlk7ejo`、UserB `Uscubjwi` | 固定 **15目标／12要求／20原生例／7API／4页面／11字段／2原流程**。历史原生运行 **19/20**，剩 `terminal-create-update`；两目标 API 示例修复及响应比对 **2/7** 的受影响层有独立证据 | 19/20不是15目标或12要求整体通过；没有本机41子检查分母；其余五API不能随两目标升级；原流程决定不重放 |
| `check-1003` 本机独立样本 | run `local-20261003-143730-6fb2`；租户 `Tydmpovh`，应用 `SC6FB2`，模块 `TUU-VzJYL-_uUWQzXXau7A`，资源 `KIjh8CsqOwq93LPR6eux4w`，schema `shenbi_check_1003_6fb2`；原 SID `session_807780bc-3751-4960-8a42-c8124ebbd9c6` | 固定 **15目标／12要求／41子检查／20原生例／7API／4页面／11字段／18账本／预期2实例**；计划正常3行、foreign1行。冻结结果 **8/41、legal-draft 1/20、父项0、11字段仅storage层**；最近已封本机scope为1业务行／0流程 | 公司19/20、公司两流程和隔离恢复28/28均不能加进本机通过数；本机真实作者成果、发布、fake、页面动作、字段存储不能互相替代 |

本机继承旧 R01～R12 语义，但另明确本人 draft 修改、终态修改的可测合同，并细分41子检查。因此“原15/12”和“本机15/12/41”不是同一套已执行矩阵。[原输入](../agent-evaluation/vertical-001/prompt.md)、[本机权威需求与用例](../check-1003/requirements-and-cases.md)、[本机原验收计划](../check-1003/acceptance-plan.md)都必须保留。

最早执行 summary 仅为2026-09-25保留事件的汇总（25 Trace、35,841事件，含未终止运行，productive time／cost未知）；原 review 已明确工具成功不等于语义验收。不能把 summary 的无采集问题或用户完成确认，换算成优化后的全范围质量与节省。见[旧监控summary](../2026-09-23-TestOnt01-execution-data/summary.json)及[监控说明](../2026-09-23-TestOnt01-long-task-evidence.md)。

## 2. 原有效四项队列：哪些完成、哪些局部

| 工作 | 已完成的具体层 | 当前判定与剩余边界 |
| --- | --- | --- |
| 1 重复发布预览与有界批次结束 | 通用合同／运行时修复；实际隔离发布小批4请求、2预览、1确认、独立回读和 `batch_checkpoint`；后续真实单次 checkpoint 也有记录 | **原限定问题已交付并有真实通过依据**。后续 Skill 循环、读取保护、作者通道失败是另有记录的问题，不能把此项升级为“全部循环／全部长期运行已解决” |
| 2 高占用工具结果定向减量 | 文件树／diff及重复文件读取按真实占用排名处理；原计划重复回读出站字节47,671→24,633，保留原结果、身份、计数、错误与新鲜度 | **该候选已收束**。这是实际返回字节减少，不是全任务token／账单收益，不再全面改 Skills 或建立新采集框架 |
| 3 最小必要能力与恢复验收 | 六类恢复的 Max/Pi 隔离组合各14，共 **28/28**；H2插入／更新／CHECK／触发器机制 **3/3**，MCP跨层 **12/12**；原生FLOW／NULL／节点日志等通用反例得到定向修复 | **局部完成，五域整体未闭**。上述机制不能代替真实作者跨域采用、完整API规范、页面交互、当前终态修改和未知提交安全闭合 |
| 4 小规模同条件token／质量评测 | 固定glm-5.3的3场景×2分支，共6只读请求；原分支门槛2/3，投影3/3；usage与缓存分列 | **冻结小对照已完成**，可以停止扩大。仅支持重复读取候选；原始分支误记目标分母的失败保留，不能外推五域生成总成本、统计显著收益或通用优化总节省 |

依据：[有界批次](../2026-09-30-agent-batch-boundary.md)、[文件读取投影](../2026-09-30-agent-file-read-projection.md)、[恢复矩阵](../2026-09-30-agent-recovery-matrix.md)、[数据库机制](../2026-09-30-agent-database-semantic-acceptance.md)、[六请求对照](../2026-10-01-agent-glm-paired-evaluation.md)。这些既有测试／抽验无需为本次重梳计划再跑。

## 3. 真实五域进度：层级通过仍未关闭父项

### 3.1 公司原切片

最新原生运行固定回执含20例、19 passed／1 unverified，`globalComplete=false`，仅原2实例。审批部分提交恢复只回写既有业务恢复分支，节点、流程、办理日志不再推进；恢复成功不是首次成功。[恢复报告](../2026-10-01-agent-partial-commit-runtime-recovery.md)、[固定20例回执](../agent-evaluation/vertical-001/native-partial-recovery-2.json)明确剩余 `terminal-create-update` 没有原七API中的修改／重开入口。

第33次两API示例小批保存、发布和独立输出检查成立；其余五API旧反例没有随之通过。原计划独立回读仍为15／12、唯一需求块、每条 `checkCount=0`、历史31～33保留、`globalComplete=false`。不能把12个编号齐全或内容包含“已验”当成12要求通过。见[第33次说明](../2026-10-01-agent-example-route-acceptance.md)、[计划真实读回](../agent-evaluation/vertical-001/attempt-33-plan-readback.json)。

P20公司只读增量核了原两终态业务行、完整11列、精确目标flowCode仅原2实例、B的节点与ES submitNode回执；这是管理／存储／绑定的当前读层，不能替代A/B业务权限或再办理。同阶段两API原OpenAPI构建证据在其当时合同下成立，MCP UserD目录空只表示当前可见集为空。[P20完整未完成报告](../check-1003/runs/local-20261003-143730-6fb2/p20-company-current-unfinished-report.md)明确公司整体仍未完成。

### 3.2 本机样本

P01真实部署已交付 Gateway 应用ID URL修复，P02补过受影响两API当前合同；后续相关源修复／样本发布／运行抽验分别封存。这些是已实施阶段，不能把后来运行身份变化抹成“从未交付”，也不能把源码清单当现运行全加载证据。原[优先计划](../check-1003/acceptance-priority-plan-20261004.md)要求按实际受影响层复用，不重复已交付的24／236用例、全前端矩阵或旧成本。

阶段完成门应精确复用：quality登记P01为 `passed-bounded-deployment`，已闭合当时三构建／新JAR与嵌入core／受影响class／运行身份、登录代理及8GET readiness层；不包含普通业务执行。P02为 `done / passed-current-two-api-contract-sublayers-only`，已补当时T05 revision142、T06 revision143的canonical／ApiDocView／消费者／MCP及当前入口权限合同层，不包括当前业务或fake执行。后来两草稿／发布漂移到147／148已有另封D入口合同补验；不能重做P02当作新成果，也不能把旧142／143四角色证据自动升级为147／148所有角色fresh通过。

T03／T04／T07已有成果不是待重新生成或待原样再发布：P11真实元数据与用户本人发布说明确认T03 revision146／digest `08c4825a…`、T04 revision145／`8dca4b81…`、T07 revision149／`cab14518…`均published，draftDigest等于publishedDigest；逐条点击时刻没有独立回执。本机T03／T04后来真实正向创建、draft编辑及N=1查询层可复用；T07首次提交仍被办理页／上下文、版本绑定等依赖挡住，不能用published当流程通过。旧T07 revision124已漂移失效，不能以旧摘要派确认。上述是最后已封本机状态，本轮没有重新GET证明今日仍一致。见[P11发布与作者边界](../check-1003/runs/local-20261003-143730-6fb2/p11-current-published-artifacts-review.json)。

P13 serializer也已有隔离源码提交／推送与定向检查交付，旧阶段明示未加载原运行。后续执行卡只需核当前origin集成及真正加载，不能再复制实现／重跑大包，也不能由今日HEAD直接宣称原作者通道已改善。见[P13源交付](../check-1003/runs/local-20261003-143730-6fb2/p13-serializer-source-delivery-review.json)。

冻结本机8项具体通过为：

| 子检查 | 已接受范围 |
| --- | --- |
| R02-01、R02-02 | 本体内容／结构来源诊断相应层；采用说明、真实映射尚未整体通过 |
| R03-01、R03-02、R03-03 | 三层字段、字段类型与受支持约束的已封比较／验证层；R03-04业务守卫仍未完成 |
| R04-01 | 真A UI合法创建quantity=2，服务端字段与null独立持久回读；随后同ID draft编辑quantity=5的实际层保留 |
| R05-01 | 真A普通本人详情／名称状态筛选／分页在现有N=1数据集成立；page1一行、page2空／total1，不外推foreign、多owner或大分页 |
| R11-01 | 完整需求源与账本登记相应层；真实inspect／检查点／完成及状态漂移仍另列 |

仍是15目标0通过、12要求0通过、7API父项0通过、4页面父项0通过；原生仅 `legal-draft` 1/20。正向draft编辑不关闭包含终态两分支的R06-03；R05-01不关闭含FOREIGN的 `owner-query` 原生例。T09／T12等失败生成、T13／T15未保存、T11／T14元数据及行为缺口、T08定义／节点绑定与错误响应、T07首次提交页／上下文门继续保留。不能手工补业务JSON／SQL，也不能在无相关通道改善时原样派失败批次。

最新指针仍是[P29机器报告](../check-1003/runs/local-20261003-143730-6fb2/p29-company-current-unfinished-report.json)，其冻结本机矩阵与[quality-summary](../check-1003/runs/local-20261003-143730-6fb2/quality-summary.json)、[run-manifest](../check-1003/runs/local-20261003-143730-6fb2/run-manifest.json)、[检查点](../check-1003/runs/local-20261003-143730-6fb2/priority-plan-checkpoint-20261004.json)分层一致。已封8/41的“current”是该冻结版本／原证据时点标签，本轮没有提供10月9日fresh运行证据。

### 3.3 P28／P29四组公司必要核验

| 分组 | 最近可保留通过／观察层 | 真正尚缺 |
| --- | --- | --- |
| FORM | 正式页可读；缺quantity提交被拦截，reset清三值／校验，已捕获窗口零POST | 全部required／decimal／正向服务端保存未通过。UserD开发访问不是A创建权限；不得借管理写入充数 |
| LIST／DETAIL | LIST草稿存在但当前未发布；DETAIL保原id，捕获业务GET HTTP200/code403；七API授权回执是ID字符串且UserD无匹配 | LIST旧单次PUB500 ACK仍unknown；没有原页面发布的持久workspace票据，不重放POST、不推rollback。DETAIL作者未注册div／错误空卡仍缺；403不计业务成功、不扩权 |
| REVIEW／mapping／版本绑定 | REVIEW草稿存在、moduleNULL、两div，formal404／definition604；两原实例version1/C、F、节点C及agree／reject嵌套JSON明确 | 正式页、标准组件、真实办理上下文／业务id、最终导航、动作后刷新、真实采用映射未闭。精确mapping候选604不推全域不存在；params[]合法，不作为自动根因；不重提／重办终态或加第三实例 |
| terminal-update第20例 | 当前保存API接受三业务字段，uuid新id、draft、`updateType=new`，确认create-only | 没有可核既有终态更新／重开业务入口。管理PUT、SQL、新建、终态提交拒绝都不能代替该用例；公司19/20历史保持 |

P28当前canonical顶层extProps是权威：两个response声明schema／200但未声明media，ApiDoc装配器默认补application/json；合法GET无requestBody。当前消费端已移除旧OpenAPI构建／导出合同，parse／callPath纯消费证据不能冒充旧export仍通过。UserD MCP完整scope返回tools0不是全部用户MCP失败，也不是业务授权。见[P28报告](../check-1003/runs/local-20261003-143730-6fb2/p28-company-current-unfinished-report.md)与[P29报告](../check-1003/runs/local-20261003-143730-6fb2/p29-company-current-unfinished-report.md)。本轮不重复两API已封文档／纯消费采集。

## 4. 10月8日后交付是否关闭P29缺口

只读Git范围显示最新check-1003验收记录仍为P28提交 `7f1edd380`、P29提交 `92625008f`。随后有以下相关代码交付；本次没有发现其后的新部署、真实作者成果／页面回执或验收报告证明P29缺口已关闭。以下只说明交付可供下次按影响核验，不宣称本HEAD测试已执行。

| 后续交付 | 对P29可能有用的范围 | 未关闭的边界 |
| --- | --- | --- |
| `b14ffc227` Gateway角色匹配去掉排序假设 | 角色集合交集的通用权限机制；有针对无序角色的回归源码 | 尚无此包实际加载及目标授权／调用新回执。不能以源码修复覆盖真实UserD403或自动新增七API授权 |
| `298ceac02` 未知新增API提交核验 | 固定原请求／身份、单目标新API、完整历史核验，不重放原写 | 源合同明确排除update／batch／publish；不能解决LIST页面旧PUB失回执。原未知stage也须先证明满足该限定，再实际核验，不能自动标closed |
| `a022dcd7b`／`1181a4671` 流程发布校验与发布历史／版本审计 | 为后续首次提交提供更明确的定义／版本准入合同 | 不补REVIEW正文、业务id、最终导航、映射；不需要对公司原2终态实例再作决定 |
| `2523d7c6f`、`490c31833`、`d0b77b021` 数据库初始化／H2比较／DDL预览、版本／映射及发布恢复 | 可在精确新反例出现时复用机制 | 仓库通用模板／映射能力不是已保存的原评测采用映射；不能因此晋级11字段业务维度或terminal-update |
| `69750a6bd` 模型目录加载及偏好修复 | 若下一次确有模型选项加载失败，可作为有界通道改善候选 | 不证明历史Skill循环／partial-read拒绝根因已解，更不直接授权连续重发失败样本 |

P29最后HTTP观察截至10月8日02:37:37Z；随后用户／另会话更换后台，旧PID28840消失，新PID13252及不同target JAR只被观察到，未完成新源码／配置／DB／身份准入。监听或仓库HEAD不是真实加载证据。本轮未确认其后用户修复的实际运行结果。原8077 IDB318消息／18账本的保存证据与公司0070会话02:28面板ready是不同身份；不能写成原作者今日live／idle，也不能用公司会话绕过原本机身份。

## 5. 高收益剩余与可降优先级项

剩余投入先为能力提供必要证据，不将业务项目全面补齐自动变成优化计划的无限前置：

1. **恢复执行前只核真实当前准入。** 用户后台修复完成后，精确确认运行来源／身份／公司配置／受影响代理；原8077与公司0070各自scope保留。这里只是下一实际段依赖，本轮不启动、登录、验服务或派模型。
2. **先推进已有成熟成果的独立层。** 当前LIST需新鲜digest／generation的独立发布准入，与旧unknown恢复分开；DETAIL／REVIEW只修可复现的通用问题或由真正ShenBi窄修原成果。允许现存成果定向发布／只读验收，不等待全部失败生成；不得手补正文、改ID或扩权。
3. **作者失败只做有依据的一次抽验。** 新通用修复必须与真实参数／拒绝点相关；1目标、最多15完成普通请求／10分钟，3次无变化Skill／读取或首个max_tokens且无作者工具进展即止。先完整源读取、真实保存／回读、原意图与历史保留；若通道仍无改善，保存阻碍即可，不把图片400、params[]或新模型目录提交当已知根因。
4. **最小跨域闭环聚焦尚缺机制。** 优先真实页面API／上下文绑定、动作后刷新和版本采用映射；terminal-update先核原需求与七API中的正当修改合同，缺口由真实作者在原范围补齐。不得为了用例默认新增第八API；若须改变业务合同／分母，需用户新的业务决策。公司原2终态实例可只读复用，不重办、不创建第三实例；本机首次提交继续受T14真实办理页／上下文与T10版本门约束。
5. **每段按受影响层失效、归并未完成结果。** 保留ledger漂移、缺inspect、checkpoint超限、历史unknown与失败来源；未知提交先读原身份，不把新事务／DB rollback当旧事务结果。只有新增真实Trace才增量采成本。

可降优先级／不再扩大：重复全包24／236回归或八模块矩阵、全65API目录、重复封装旧57～64成本、缺usage估算、全模型／驱动／引擎大矩阵、额外缓存、完整worker、全库Skills重构、无相关改善的历史失败重派、管理SQL造业务通过、为了页面动作重建公司终态流程。保留冻结六请求对照和28/28机制证据即可；P29公司分层观察也不要求原样重采。

当前run登记Trace64保持；P29没有新增作者／模型／Trace／成本采集，`newCostIncrement=null`。完整长期usage、失败／压缩缺失量、backend往返、可比总节省仍unknown；不能由部分已知input推出总优化收益。原完整验收与通用能力优化均应按各自完成门报告，当前真实五域整体验收仍unfinished。
