# 后续验收差量（2026-10-09）

本段从 `5a13228eb8b0ffb0d9d48cf2b6e0bc3c5550b186` 继续，使用公司 TestOnt01 / UserD 与原公司 ShenBi 会话。08报告保留当时封存结果；本段只登记新增观察，不改原固定分母或旧通过数。

## FORM 当前客户端负例

07:36～07:39Z 在正式入口 `http://localhost:8890/#/app/TestOnt01/page/6f947b7dd41af055cd4fd39061a87283` 补验。正式定义 GET HTTP200/code0，当前草稿的 page 与 methods 和正式定义逐字相同。没有使用 draft 预览参数。

| 输入 | 实际观察 | 结论 |
| --- | --- | --- |
| 名称空、数量1、用途非空 | 发出一次创建 POST，HTTP200/code403，要求 role `1nu6k7tu` | 客户端未阻断缺项；权限拒绝不算必填通过 |
| 名称非空、数量1、用途空 | 发出一次创建 POST，HTTP200/code403，同角色拒绝 | 客户端未阻断缺项；不能以服务器拒绝充当校验成功 |
| 数量输入1.5后失焦 | 可见值变成2；没有点击提交 | 当前页面进行了舍入，未满足“小数拒绝”的验收合同 |

定义中名称/用途只有 pattern rule，`required: true` 位于 Form.Item 展示 props；数量 InputNumber 设置 `precision: 0`，提交方法直接调用创建 API。本段不据此修改通用 renderer 或手工改业务 JSON。下一次允许的真实作者小批将优先修原 FORM 的缺项/数量校验这一目标。

两次创建请求均取得权限拒绝回执，成功写入回执0；没有另做 DB 查询，DB 实际变化保持未观测。测试输入已通过页面重置清空，没有提交流程、办理动作或新增实例。UserD 原业务授权不扩展，合法正向保存仍未完成。原 quantity/reset 局部历史证据继续独立保留。

私有真实回执：`C:/Users/codef/.locode/agent-acceptance/local-20261003-143730-6fb2/v03-form-client-negatives-20261009-01/`。

- `client-negatives.actual.json`：SHA256 `687391e7b8d0cfee1309f35516f57b2ca3276721c9cfc46bc75a8afc4f7b19b7`。
- `formal-definition.actual.json`：SHA256 `24df99f1be432e57c91376918e9e7a4d671c4dfaa3114828c8fcc4cef7c696c1`。
- `decimal-coercion.actual.jpg`：SHA256 `21db0109b219ad9a4b9d0cf0f61370f4c3d005ee98d5d55cb8a44b02798d53bc`。

上述客户端负例阶段新增原生模型请求0、Trace0、接受通过层0；后续真实派发的投入另记如下，不估算总成本或总节省。

## 无变化停止门与合并部署

`749e6d5c5` 已交付可选的每次发送限制 `maxConsecutiveUnchangedToolResults`，并随 `4bb2a4b82e300a5f57d3b493e66f80c9d42bb1e1` 合并、推送原 origin。默认未设置时行为不变。成功 Skill 的首次上下文观察只建立基线；其后三次相同输入、回执和有效上下文才停止。上下文补丁、许可、fork、并行写者、失败或未知结果均重置；在已接受工具组处理完毕、下一模型请求前判断。当前生产 Read 带 Skill 可用性 provider，仍归未知，不声称所有读取已经受此门覆盖。

必要隔离回归为 core40/40、bridge6/6、Pi10/10，类型、浏览器入口和格式检查通过；均未调用真实模型。源码独审和实际挂载分支核对完成，真实触发该门尚未观察。快照只在内存，超过262144字符或不能稳定比较时重置，不持久化上下文。

新鲜 idle、PID/JDK17、公司主配置及三条固定只读 SQL 核对后，07:54:53Z 停止确认的后台 PID35932，依次 core force install、后台 force package、locode-www 根 frozen install，三步均 exit0。随后隐藏启动后台 PID18912、Agent PID34024；5173 PID36444、8890 PID19144保留。公司库、H2 session、Redis关闭、rate-limit=false、原home/key保持，凭据未输出/保存/哈希，没有启动VPN或额外服务。

部署源码为 `4bb2a4b82e300a5f57d3b493e66f80c9d42bb1e1`。JAR SHA256 `b338945fb51f83f981dcd001b3f158a000208c55e2070f0961bd9313706e9612`，core target/install/embed 三处均为 `af6c9cb392375f7bcffff0f5a965d667b7b7d92b4fca4b32c6df27b802ef0ef0`；原8class加合入的 QuerySqlOperation/FlowDefineImpl共10class产物相同。产物一致不代表执行覆盖，skipTests不代表测试通过。必要 schema/node/web-api 构建成功，8GET登录与IDE/门户代理准入8/8；没有重跑旧24/236用例或八模块矩阵。08:13Z四监听仍是上述PID。

本段运行期间另一工作推进了工作区HEAD至 `065d481ad` 并产生其他任务脏文件。没有把该HEAD或随后文档提交当成已部署二进制来源，没有读取/纳入其他任务配置及迁移文件。

## 原公司会话的一次 FORM 真实抽验

08:03:05.515Z 通过原界面的发送入口，使用既有 `session_0070afba-21ff-43af-b2a2-8303bd5c6cff`，启动 `run_930a6f57-cabc-4ea7-a440-06c735233dec` / `trace_1294fe14-65c6-4c9f-81d9-55aec0364dac`。仅授权原 FORM 的校验窄修复及该页发布；实际发送预算15完成请求/10分钟/首max/三次无变化，原 glm-5.3、medium、原生thinking开、子代理关。没有生成其他目标或执行业务/流程动作。

新增真实模型请求4 started/4 completed/0 failed/0 open，实际 provider=zhipu、model=glm-5.3。Skill、Read、两次 ReadMcpResource 均执行成功。最后回执为08:05:13.628Z Edit许可请求（仅给itemName追加required/whitespace规则）；没有许可resolved、Edit结果或run终态。08:09Z原SID已由新宿主恢复到idle/pending0/writer0，但旧运行账本仍running、Edit显示“结果未确认”。**没有把新宿主idle当旧运行结束，没有点击重试或重放Edit。** 本次未观察预算命中、max_tokens或无变化门命中，不能登记真实停止通过。

08:11:24Z独立后台回读：FORM草稿 pageDefinition/dataStructure 与派发前完全一致，仍 revision1039、draft=published=`a984158fc41d50753f965f287acb00337d26c4f333b44f509467e0515848570a`。新增保存/发布/业务通过0。宿主替换的现场触发原因尚未证明；同时外部源码更新及MutationObserver错误仅是观察，不直接认作根因。公共取消链另用隔离夹具定位，不追加模型请求试错。

唯一新Trace为129行；增量采集复用 `summarizeMetadataEvents`，没有读取64条旧Trace或重新封装57条旧成本。4/4完成请求均保留 input/output/cache-read：分别247999/4965/249600；cache-creation缺失4/4，总usage与金额保持null。许可等待和run总耗时因缺终态保持unknown，不将重叠指标相加。

08:21:52Z公共生命周期诊断收束于unknown，未扩展到20分钟外。新增真实core/memory workspace/native Edit等待许可→dispose夹具，连同原8例共9/9通过：正常取消产生tool.execution.failed及agent.run.failed，消费finally后才关闭Trace/DB，文件保持原内容。没有伪造permission.resolved，没有修改产品取消代码；隔离正常关闭不能补现场缺失的终态或证明现场HMR发生。取消停在tool_result yield处的原始历史不完整边界继续保留，不把恢复投影当原始结果保存成功。

私有新增回执均在上述目录：`native-terminal-observation.actual.json`、`native-target-readback.actual.json`、`native-incremental-cost.actual.json` 与 `native-edit-unconfirmed.actual.jpg`。机器差量见[10](10-current-continuation.actual.json)，原完整冻结矩阵仍见[08](08-current-unfinished-report.actual.json)。

## 本体的当前独立只读层

08:16:46.924Z 精确 GET 原文档 `e5f877d1feff1d3a29ea15351255e281`，HTTP200/code0，scope为 TestOnt01/Toftxj8v/module9608…，ontologyId `veEquipmentRequest`，仍 draft15/base14。七个原动作均没有 `implementation` 字段；x-ve-meta 仅列 planned API/flow/page IDs。当前存在、版本和未绑定清单已核，不能据此填实际采用/发布/业务执行，也不能推整个项目没有映射。精确旧映射候选的604边界不变。

## FORM 归因的合同修正

当前 schema Form.Item 合同明确 `required=true` 同时提供基础必填校验；engine normalization却只在 `rules` 未定义时注入规则，已有pattern规则会跳过它。因此名称/用途空值漏验还存在可复现的通用合同缺口，前文“仅作者定义缺口”的归因过早。最窄修复只合并命名字段的基础必填，保留显式required控制与复杂规则，不改业务正文。实际回归、加载和页面复验结果随后登记；数量precision=0舍入仍是原作者页面的独立缺口。

已完成窄修复：命名项求值后的required=true与pattern/空rules数组合并；显式required（含false）或函数规则保留，源数组/规则不改。真实AntD初跑6例中2例复现空提交未阻断，修后6/6；engine renderer70/70（新增6边界），engine/applications类型及四文件格式检查通过，另有独立只读审查。新增测试首次把函数直接放Schema props导致3处fixture类型错误，已改为合法动态表达式后类型通过，失败历史保留；没有修改数量精度或业务正文。

08:27～08:28Z尝试仅刷新临时正式FORM标签进行现场复验，currentUser与menus代理GET返回HTTP500空响应；08:28:01Z确认8080没有监听，其他三个PID仍在。只读另一个在途任务“验收项目版本与发布”的当前状态，确认它停止了PID18912、正在构建并拟启动本机locotest/testapp环境。未抢占重启，未把500归为登录/校验失败，未改另任务配置。已向用户提出共享8080的环境优先级决策，等待该决策时继续完成本任务可独立交付；现场必填阻断保持未验。

用户随后明确选择先让“验收项目版本与发布”完成本机验收，再切回公司环境继续本任务。遵守该顺序，不停止它的服务、不替换其库；其完成后再核新鲜原作者状态与实际构建/配置、按必要流程恢复公司环境。未获得向另一任务发消息的授权，仅使用只读完成状态观察。

## 公司后台恢复与正式 FORM 必填现场复验

另一任务已完成并推送 `c7655da004c79804d6ddd87ca13155985d85c8ee`。公司主配置的三条固定只读 JDBC 预检成功，未沿用本机验收身份或结果。原面板停止前不可观察；用户随后明确要求“8080端口的后台服务 需要用公司环境数据库 重新启动”。本次按此新的重启指令执行，不把它改写为闲置确认，停止前 writer/许可仍 unknown，旧 Edit/run 未确认的边界保留。没有再次派发作者任务。

08:51:55Z 核对实际 PID35344 的 JDK17/JAR/profile 后仅停止该后台。依次 core/reactor force install、后台 force package、locode-www 根 frozen install，三步 exit0。初次 `build-execution.json` 仍为 failed：旧核验器断言 session Redis 默认关闭，而当前源文件与打包文件已一致改为默认开启。只恢复受影响的产物/语义核验，不重复三步构建或旧测试。初次配置核验 Go 被恢复步骤覆盖的事实另记在实际总回执，没有把该文件冒充完整保留的初次回执。

启动前重新在内存比较当前主配置/profile与JAR嵌入配置；第一次子进程Unicode提取编码不一致时拒绝启动，没有产生后台进程。改用ASCII转义的JSON传输后比对通过，才隐藏启动 PID10360。共享主YAML修改保留；新进程显式设置 session Redis、cache Redis及rate-limit=false，使用H2 session、公司主配置开发库及原home/key。没有输出、保存或哈希秘密配置、凭据或令牌。

当前后台实际来源为 c765、JDK17、local-mysql；JAR SHA256 `fa4e4c378524518cb32c4cec8cc3322268b0729a30424a2602f124b4a1366215`，core target/install/embed同为 `1a082eafeddb32d931a999aa4afc635174f36df1e4526e7d314213985933a482`，选定10class target/package相等。该10项只证明选定产物相等，不代表全部更改或执行覆盖，skipTests构建也不是测试。3100 PID34024仍为此前4bb构建，5173 PID36444保留；8890在安装成功后隐藏恢复为PID34972（启动器PID2956）。没有启动VPN、5180或额外服务。

按AGENTS刷新辅助登录页后，本机UserD Uh0ma40t的令牌不能用于公司库是正常跨库身份差异；8890既有公司UserD Uuxbgvbt令牌通过产品免登恢复，IDE继而恢复并正常保存公司凭据，无需人工验证码。本次启动后的恢复阶段未reload/goto原开发标签，原SID保留；此前08:41登录恢复预检曾按AGENTS刷新该登录页。八项GET最初从门户调用两项IDE入口受到跨源限制，失败回执保留；只在IDE同源补这两项，组合入场8/8，六项认证身份均为公司UserD。没有调用普通Gateway/run/fake或启动实例。

09:06:18Z 原AI面板实际恢复可见，SID0070、glm-5.3、medium、原生thinking开、子代理关保持；sending=false、pending0，writer当前不可观察仍为unknown。这个观察不关闭旧run，不补旧许可/工具终态。

正式FORM入口和正文保持：revision1039、draft=published=`a984158fc41d50753f965f287acb00337d26c4f333b44f509467e0515848570a`。实际操作按钮为“提交申请”；三项负例只补公共required修复受影响层：

| 输入 | 当前可见回执 | 网络证据 |
| --- | --- | --- |
| 名称空、数量1、用途非空 | 请输入器材名称 | 完整CDP窗口0请求，创建POST0 |
| 名称非空、数量1、用途空 | 请输入领用用途 | 完整CDP窗口0请求，创建POST0 |
| 名称/用途各三个空格、数量1 | 两字段均提示不能为空或全空白 | 完整CDP窗口0请求，创建POST0 |

三项操作发生于09:06～09:07Z，最终已重置表单。09:11:34Z 只读观察实际React FormItemInput，itemName与purpose均为requiredProp=true、rules各两条（一条基础required、一条pattern）；这补足修复进入正式页面的运行证据，不用工作区源码摘要替代。加载URL性能缓冲未留可用条目，没有另宣称URL/hash加载证明。当前正式page/structure与抽验前一致，没有手工业务正文、保存、发布或正向业务动作。

私有实际入口为 `v01-company-runtime-deployment-20261009-03/execution-01/restoration-live-summary.actual.json`，SHA256 `76476806580ca871ee7a0ffdeb944f58fa02d37bdde4a40515892029207463fd`。它关联核停、初次失败、核验恢复、内存配置比对、实际启动/运行身份、同源8GET及原面板观察。FORM私有目录沿用前述 `v03-form-client-negatives-20261009-01`：

- `required-live-negative-validation.actual-20261009-02.json`：SHA256 `296c06f2f2de555fc07ee2043fe169196ab3768c431e0cb142b6fc04ca844474`。
- `required-runtime-resolved-rules.actual-20261009-02.json`：SHA256 `d529d2061016b15f62d650e1772ddbbb3df23557550e34f0a3dad76bc343a927`。
- `required-live-negative-validation.actual-20261009-02.jpg`：SHA256 `2abe5860b7c5cb45cb9249a36c184804062474056ef724f8ed797b09ae89da6f`，截图为纯空白错误态，随后表单已重置。

本恢复段新增作者派发0、Trace0、公司原生业务通过0，仅接受三项公司客户端负例层；不提高公司历史19/20、本地8/41或父项。数量1.5舍入、合法正向权限及五域作者缺口继续未完成。原 Edit/run 的 bounded 诊断仍unknown，公共renderer现场通过不解锁相同失败生成重派。本段收束见[11当前完整未完成报告](11-current-unfinished-report.md)。

## 独立原 CREATE 合同抽验及首 max 真实停止

用户继续授权后，先合并原origin/master的606 SQL CLOB改动并推送d62。前次8e94推送失败已由此次合并推送解决；没有重启，8080仍是c765、3100仍是4bb，未把d62工作区源码当加载或作者改善证据。原AI面板一度loading，随后同SID自行恢复，无reload/goto、换模型或新会话。09:45:15.449Z直接观察原host ready、sending/activeSend=false、pending0、writer0，glm-5.3/medium/thinking开/子代理关不变。09:44只读精确旧run和最后许可后的增量事件，仅原permission一条、无工具结果/终态；旧FORM继续unknown，不由新host闲置关闭。

原R04只允许UserA Urlk7ejo创建，UserD仅作为作者；其业务403不是必须扩权的缺口。复用actor-client，将唯一HTTP基址127改为localhost；09:47:54Z独立A/B登录及currentUser均200/code0且实际UserCode匹配，业务请求0、原UserD浏览器未替换，凭据和令牌只在内存。此前“UserD合法正向保存”的剩余层纠正为原授权业务创建者，不修改原角色合同。

按照V04-3，只对原CREATE `6367092985e478d8bb1ac7`、`/ve-req/create`补本人draft CAS及终态拒写合同，不新增第八API或改变分母；此目标不依赖旧FORM结果，也未将旧故障宣称已修复。09:49入场仍published1036、draft=published摘要`50da33caea85ead29c2a516aaf4addf5abcc6122e3ec6e53078d9f222297de76`。一次性15完成请求/10分钟/首max/3无变化策略实际armed并consumed后，09:57:01.290Z通过普通UI发送。本批Trace `trace_7ecd068c-0092-4f76-8736-d939c541ed01`、run `run_dec8cb59-55f0-4b04-ac46-40462601e21a`，仍原SID0070。

3请求完成、5读取完成；第三请求output8192并报max_tokens。10:01:12.625Z实际产生output_token_limit_stop，10:01:12.626Z run.failed/error，原生duration251334ms；没有进入Edit/Write/保存/发布工具，许可事件0。未点击重试、未再发同一JSON，也未自动续目标。这接受的是首max停止门的真实反例层，不是作者生成或业务验收通过；三次无变化阈值仍未实际触发。

10:02:06Z独立GET回读原draft及发布状态200/code0，全部draft字段递归排序键后语义一致，revision1036和原摘要保持。第一次直接JSON序列比较因三个嵌套对象键顺序不同显示不等；语义比较确认没有业务正文变化，不据此误报写入。10:03:11Z同SID sending/activeSend=false、pending0、writer0，旧FORM unknown继续保留。没有创建业务数据、修改终态、重办流程或第三实例；公司仍历史19/20，本地8/41/父项0不升。

仅对本批新Trace复用summarizeMetadataEvents：input146415、output10480、cache-read266176，各3/3覆盖；cache-creation缺失3/3。三个指标不合成总usage；金额、完整任务usage与总节省不推算。浏览器环境直接导入CLI collector因process不可用失败，改由原Node CLI对相同脱敏增量事件调用同一collector成功，未新建采集框架或重读旧Trace。native实际run时长单列，collector的wallTimeMs=null不伪补。

私有实际目录`v04-create-contract-20261009-01/`：入场/派发proof SHA256 `7b50cfc618866c201563fca39c16912b1b40e8fada819049a1ca87183e51b6ae`；终态proof `0066f8f8a8c7be800a3235f7eab4bf04aaf07b4bc264e6458c600e62baff85be`；语义回读 `1d8bd1df91ca46076a8361f69c09bc4eb607e1a4fa3eb34489f111f23e8d393c`；增量成本 `8f2842fc14df5d54c66a903c03cccb06cb78e991674e704fd8592aeffbcd5b70`；停止截图`native-output-token-stop.actual.jpg`，SHA256 `c96c8e5596593bb530a83c3ab734b08ada296dad602c785bb0f82ee028f51a6e`。

本段按首max且无作者写入进展门收束依赖生成，交付更新后的完整未完成报告。原CREATE合同、合法draft正控和两原终态拒写仍未完成；发布后的最小验收顺序保留为未执行：原UserA本人draft同ID CAS正控→approved/rejected两原行拒写→全部11字段/总行数/原流程集合不变。原整体计划未完成，不用停止门通过或草案分析填业务通过。

本段验收提交`e80885e2e`首次推送因origin新953 workflow路由/连线修复被拒绝；限定合并后`41d06693dc9933bbc35696cbb58b06f607439a41`推送成功。共享application.yaml未纳入，后台未重启。10:10:40Z原UserD/TestOnt01标签与SID0070可见，sending/activeSend=false、pending0、writer0。真实交付回执保存为`delivery-after-origin-merge.actual.json`；这些工作区合并不更改c765/4bb运行来源或本批验收结果。
