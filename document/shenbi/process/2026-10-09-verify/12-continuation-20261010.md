# 2026-10-10 续验差量（独立只读层与 GLM 合同修复）

本段补已有成果的独立只读层、公共模型合同修复、公司服务恢复和UserA一次真实页面保存后的存储回读；新增仅一条草稿。修复部署后的唯一CREATE作者抽验完成15个普通请求后按预算终止，保留local revision6，服务器草稿/发布未变，尚无新原生用例或父项通过。当前完整入口为[14当前完整未完成报告](14-current-unfinished-report-20261010.md)，本段与[13机器差量](13-current-verification-20261010.actual.json)、[11历史完整未完成报告](11-current-unfinished-report.md)及[08冻结矩阵](08-current-unfinished-report.actual.json)一起读取，不替换旧 FORM unknown 或原分母。

## 本轮已观察

- 07:50～07:52（UTC 10月9日23:50～23:52），公司 UserD `Uuxbgvbt` 的 currentUser 为200/code0。原 LIST `5cbf395fd649f6a735b064c721fda2ff` 的正式元数据、definition与draft均200/code0，正式摘要仍为`3518bca4181e6a1915a2ff30131b828412ca56589d3a36f76cbd766e60c44fa0`。没有重放发布。
- 原operation `locode-stage-muo8lcfr-6be95b3e5e3ff` 查询200/code0，status=unknown、currentRevision1101。回执缺少与历史P22 LIST REST500的目标/请求关联，不能由相同operation ID认定它就是该次发布，也不能由当前正式摘要补出历史ACK。
- 原本体 `e5f877d1feff1d3a29ea15351255e281`、`veEquipmentRequest`、draft15/base14已有10个属性源引用；对原资源`TestOnt01:H2`、表`4_yRNFbJQGeJWUrkck-lrw`当前完整11列metadata逐项比较，resource/table/column/propertyName/required/type相容均10/10。物理主键id与本体业务key requestNo分开；没有补造第11个本体属性。原模块published scoped context returned=0、hasMore=false；它只说明该入口的当前发布上下文，不能推项目本体或映射全部不存在。本体发布/下游采用、动作实现与五域语义映射仍未完成。
- 08:00:07（UTC00:00:07）直接观察原SID `session_0070afba-21ff-43af-b2a2-8303bd5c6cff` ready、sending/activeSend=false、pending0、writer0，glm-5.3/medium/原生thinking开/子代理关保持。旧FORM结果仍unknown；此新鲜闲置不补旧run终态。

私有证据目录为`C:/Users/codef/.locode/agent-acceptance/local-20261003-143730-6fb2/v06-independent-verification-20261010-01/`。只读批次、operation/身份、本体引用对照、11列metadata和新鲜作者闲置各自保留，精确hash见13。本文只读取非秘密回执；部署需要的配置由执行器在内存中核对，秘密配置、凭据及令牌没有输出、存入本报告或哈希。

## 公共 GLM 合同与压缩边界

GLM Coding原生思考强度透传修复已提交并推送`2bcc1cac14dd9c36c78d02e8506e6490cc97407c`；13/13定向测试及core/browser类型检查通过。08:08以后已取得新Agent进程、bundle中的GLM分支及HTTP200服务端buildId同为该commit的证据；这补足本轮服务产物与来源身份，尚未观察原作者的新upstream wire，不能回填实际思考参数透传。浏览器模块采集为`modules: []`，不能冒充模块加载证据。历史CREATE三请求正文只有redacted摘要，不能据此回填当时实际thinking参数，也不能证明max_tokens由该缺口导致。

上下文自动压缩已有实现，处理输入预算压力；本次首max策略处理单次输出额度，二者分开。准确分支为`locode-www/vendor/claude-lib/packages/core/src/vendor/claude-code-core/QueryEngine.ts:847`：`stopOnOutputTokenLimit=true`记录output_token_limit_stop并结束，不自动续发；截断工具在同目录`modelTurn.ts:515`被丢弃。输入自动压缩在`modelTurn.ts:145`发送前按输入阈值判断；Locode Max默认80%触发，目标60%，可由autoCompactBufferTokens提前。本批08:21:20（UTC00:21:20）实际自动输入压缩188962→139468；终态collector区分15个普通请求与16次proxy请求、1次压缩完成，不相加，也不推算压缩缺失usage。压缩不能扩大输出额度或补齐截断JSON，未自动重发旧CREATE或直接执行业务工具。

## 公司服务恢复回执与待执行的独立层

8890最初监听缺失、connection refused的观察保留；08:10的实际runtime目标及下述代理/身份回执已证明本次服务恢复。恢复没有全包前端重建、重测旧矩阵或新建采集框架。

- 核停原后台PID10360后，按仓库顺序core/reactor force install、后台force package、locode-www根`pnpm install --frozen-lockfile`均exit0，完成后才启动。新后台PID2472/JDK17/local-mysql、JAR摘要`a990180d1d516838df13b032b4d60a935ad758b7ea7b774fb6efa308649efcaf`；core target/install/embed同为`e1dc9453d13dc9f76cae647789751f783207189ed9e356671e229479597dbfa8`。10个选定class的目标/嵌入产物相等只证明这些产物对齐，不是全部改动或运行执行覆盖；三步构建跳过测试，不记为测试通过。
- 启动前source main/profile与JAR配置在内存做语义核对。源session Redis默认仍true，本公司进程显式关闭session Redis、cache Redis及rate limit，实际H2 sessionsPool已启动。未改共享YAML；不输出或哈希秘密配置。
- Agent最窄core→Node runtime→web API→bundle四步exit0，旧PID34024正确停止，新3100为PID28668/source2bcc；8890恢复PID6128并指向`http://localhost:8080/`，5173保留PID36444。实际四项依赖链接均存在。08:08:44（UTC00:08:44）8GET共8/8 HTTP200/code0，6项登录/代理身份均为公司UserD `Uuxbgvbt`；未调用普通业务Gateway/run/fake，也未启动流程实例。08:11:06的Agent配置HTTP200/buildId与bundle证据独立于首次spawn时`ready:false`，没有改写旧spawn回执。
- 停服务前guard曾因日期解析、两份文档脏状态及Node路径斜杠关闭式拒绝；均未误停进程，修正后才执行实际核停。这些是执行夹具的入场校验，不计业务故障或作者故障。

部署证据为`C:/Users/codef/.locode/agent-acceptance/local-20261003-143730-6fb2/v07-company-runtime-deployment-20261010-01/execution-01/`的六项非秘密JSON，8GET与Agent身份仍在v06目录；精确hash见13。

UserA独立Chrome已登录（截图），工具尚未连接。用户在原正式FORM按约定只提交一次数量2、marker=`AI_TEST_UI_20261010_0809`，回复“已经提交，提示已成功”。08:13:42（UTC00:13:42）的独立回读只新增草稿`a036267346e54874831acd91cde24b37`：11字段完整，数量2、applicantId=`Urlk7ejo`、status=draft，flowInstId/decision/reviewedAt均null；服务端id、requestNo及createdAt存在。动作前2行业务/2流程，动作后3行业务/2流程，旧2行业务和原2流程的JSON值均不变，没有第二次创建API请求。首次比较器使用归一化对象身份的错误已用同一已读取证据的稳定序列化值纠正，未重跑HTTP。

本次只通过“人工成功回执+独立存储/流程回读”层；没有捕获独立Chrome的原HTTP ACK或最终导航地址，不能升20原生例或父项，也不关闭数量小数、edit/终态拒绝缺口。没有用UserD扩权或替代原创建角色，新草稿不是第三流程实例。旧两终态流程的只读页面上下文/导航仍待当前入口核验，禁止重决、重提或第三实例。

08:14:14对原CREATE元数据、本体草稿和原草稿revisions实际3GET均200/code0；原CREATE仍`6367092985e478d8bb1ac7`、route=`/ve-req/create`，原本体仍draft15/base14，无设计批准。mature_artifacts的独立源审查保留9项inferred和7动作缺实现，不能据只读预检提升采用。先前fill遇用户配置页隐藏AI面板时未填、未发送，没有推导产品故障；08:18:34已展开原有AI按钮，未保存内容保留，并新鲜核原SID ready、sending/activeSend=false、pending0、writer0及原模型设置。

08:19:00.577（UTC00:19:00.577）仅原CREATE单目标实际发送一次，executionPolicy已consumed：最多15完成普通模型请求/600000ms、首次max即停、连续3次无变化工具结果即停。实际Trace=`trace_8d7f3c7f-e488-4fbc-af93-1487b44ac860`、run=`run_158023cb-3b71-4348-bfa5-33d4050fc81b`于UTC00:19:00.596开始，00:27:30.517以error、`budget_exceeded`终止，原生duration509919ms、15个普通请求完成。run record的errorCode仍为历史工具字段`AGENT_FILE_READ_INCOMPLETE`；终态以实际`agent.run.failed`预算回执为准，字段差异保留，不把部分读取错误冒充最终停止原因。

首次Edit错误后作者Read，后续局部Edit经根代理逐项审diff许可；最终6次成功Edit、local workspace为`6367092985e478d8bb1ac7:revision:6`。没有原生validate/diff/stage/commit/publish回执，也没有native账本inspect/checkpoint，本地作者内容不能当服务器保存、发布或验收通过。`new-create-edit-receipts.actual.json`是当时保存的5条Edit回执截面，非最终全部Edit；三类确切错误为未做原生Read、替换字符串不匹配、partialRead未完成整份Read，均不足以归公共bug。没有据这些回执新增通用修复或原样重派。

最终独审仍有四个局部合同缺口：非法但存在的id可回退创建；expectedDraft缺类型/非空白/整数校验；valid→mode存在两条重复边（仅静态重复，不推实际双执行）；顶层extProps仍为旧create-only合同，edit响应缺requestNo/createdAt。CAS只SET三字段、本人+draft+三旧值WHERE、typed参数与affectedRows门静态正确，但未运行，不能抵消上述缺口或据此发布。

08:28:28独立比较：服务器draft所有字段语义未变，revision1036、draft/published摘要50da均保持；local workspace确已变化且尚未发布。现3业务行和原2流程的JSON值不变。原SID随后ready、sending/activeSend=false、pending0、writer0，旧FORM仍unknown。本批只有原API本人draft CAS合同修复目标，没有新增API/业务本体或重放旧FORM未知操作。

08:29:34新Trace metadata collector最终为15started/15completed、0failed/open，tool-success12/tool-fail3/open0。input534583/output10242/cacheRead1386688均覆盖15/15；cacheCreation覆盖0/15、缺失15，完整总量为null，不能把observed subtotal0当真实总量0。仅增量采这一新Trace，旧Trace读取0；不与engine cumulative重复相加，不推算总节省或未知压缩usage。

08:20:47的原CREATE draft/publication与本体generation-context三GET中，前两项200/code0，CREATE仍revision1036、正式和草稿摘要均`50da33caea85ead29c2a516aaf4addf5abcc6122e3ec6e53078d9f222297de76`；本体入口HTTP200/code611、`ONT-REV-702 当前草稿尚未完成有效设计评审`。此错误只对应本体设计review门，不能静态归因本轮CREATE结果。

08:22:58原两流程nodeList与正式REVIEW definition三GET均200/code0；两审批节点状态C，实际optParams均mode=view、params=[]、viewPageId=null，pageId/optCode指向原REVIEW `5cc6abd2fcd4cb53a98579457cfe3bae`。REVIEW paramsSchema当前要求id与nodeInstId，structure.params初值为空。节点完成及静态参数合同不证明最终页面拿到了这两个值或实际导航成功；仍需原终态入口只读核验，不补造导航参数，不重决定。

本地保持原15目标/12要求/41子项/20原生例/7API/4页/11字段/18账本/预期2实例，仍8/41、legal-draft1/20、父项0；公司保持15目标/12要求/20原生例/7API/4页/11字段/2原实例及历史19/20。本段10/10源引用是独立草稿对照层，运行恢复是基础设施层，UserA一次保存只补人工回执与存储层，均不提升父项、原生业务数或五域采用状态。新增草稿1、新流程0、新作者派发1、新Trace1已预算终止，只有该Trace的真实usage增量；原native账本漂移、缺inspect/checkpoint、旧FORM unknown及成本缺失边界继续保留。
