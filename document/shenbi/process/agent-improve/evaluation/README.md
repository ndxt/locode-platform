# API 专用子代理与并发评测

评测使用真实模型、现有运行时/子代理协调器、真实分发 Skills 和 canonical 工具；平台应用读取及本地草稿使用隔离夹具。不会执行实际业务、保存到原生后台或发布应用。模型只能获得需求与真实合同，没有参考答案图。

同一批次冻结需求、模型、Skills、平台快照和验收条件，记录父代理及全部子代理的实际 terminal usage，缓存单列。缺失终帧的 usage 保持未知。原始失败不覆盖、不静默重跑；修复后的复测采用新目录。

## 2026-10-13 当前原生执行器与追加观察

当前生产 `RunScriptOperation` 使用 **GraalJS 25.0.1**。下文旧批次对“Nashorn”的表述是当时未经核对的执行器假设，不能描述当前实现；历史 Worker 结果及缺失的完整 API 验收仍保留。

新增 [受限 Java/GraalJS 观察](native-script-observation-20261013.md) 使用真实生产运行器、BizModel 和 Fastjson 请求体，原样执行冻结脚本，仅在测试中缩小 host 权限，未修改生产行为。两轮独立报告均保留 11 个目标 ×18 用例 =198 分母和原文件摘要；第二轮返回 32、异常 85、拒绝必需 host lookup 9、静态失败未执行 54、产物缺失 18，十次非法输入仍被正常返回。异常没有逐项审定业务拒绝意图，受限权限不等于生产 allowAllAccess，完整 Gateway/HTTP/数据库/双账号行为仍未验。该追加观察不重算历史模型质量、成本或并发收益；B13 仍为显式 API 试点，B14 保留默认 3 并发。

| 批次                                                   | 状态                           | 结果与用途                                                                                                                                                                               |
| ------------------------------------------------------ | ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [api-paired-001](api-paired-001/frozen.json)           | 修复前诊断完成，未证明效率收益 | 单代理12次调用/115.3秒，文件采用非canonical节点形状；专用profile18次调用/360秒中断，无产物。发现profile使用编辑态data.kind、静态门禁宽接受nodeType、missing native draft被当空base的问题 |
| [api-paired-002](api-paired-002/frozen.json)           | 配对与独立计算观察完成         | 两份产物均通过格式/结构门禁；单代理91.6秒/12次，专用profile305.4秒/22次。Worker发现双方非法输入校验缺口，尚无质量或效率收益证据                                                          |
| [api-concurrency-001](api-concurrency-001/frozen.json) | 1/2/3实测与独立观察完成        | 整批429.4/273.6/172.2秒、35/34/35请求；有效结构交付仅2/3、1/3、2/3；Worker90例发现8次非法输入接受。未证明同质量效率收益，保留默认3，不试更高值                                           |

第一批的[原始单代理结果](api-paired-001/single.json)、[专用代理结果](api-paired-001/specialist.json)和[追加判定更正](api-paired-001/assessment-amendment.json)全部保留。更正说明初始评测器错误读取moduleId，且不能把不支持的节点格式、VM异常或超时当业务失败/成功拒绝。原始模型输出未修改。第一批未冻结dirty源码字节，仅作为发现具体缺陷的诊断；不可作为可比的收益样本。随后确认的[宿主隔离限制补充](api-vm-safety-limitation.json)独立保存，不覆盖第一批文件。

当前评测器只观察编辑器保存格式、实际 canonical 静态校验结果、明确的单链结构、请求归属与需求 ID 的待审查清单。18 个正常计算和非法输入用例保留为计划，全部报告 `status: "unavailable"`、`passed: null`、`executedCases: 0`；不能据此判断通过或失败。需求条款的脚本实现需单独人工审查，人工审查也不代表原生 Nashorn/API 验收。

静态评测器中生成脚本的编译和执行已停用。此前 `vm.createContext({bizModel})` 注入宿主函数，无害探针 `bizModel.getDataSet.constructor("return typeof process")()` 返回 `"object"`，证明可跨到宿主。100ms VM 超时不能保证文件、网络、异步任务或宿主权限隔离；原记录中的“isolated Node VM”不能作为隔离证据。探针未读取环境变量、凭据、文件或发网络请求，现有资料也未证明曾发生这些访问。

本地工作区、vendor 和已知工具依赖目录未找到可用的 QuickJS、js-interpreter、isolated-vm、SES 或 vm2。已安装的 Acorn 是语法解析器，不提供运行隔离；本轮未新增依赖。静态评测器反例测试仍证明生成源码完全不执行。

另用已安装 Playwright/Chromium 创建空 opaque-origin context 和 DedicatedWorker，所有 BizModel 读方法均在 Worker 内定义，无 Node binding。固定 bootstrap 与生成源码是独立 Blob 的词法域，私有端口返回观察；继承 CSP、HTTP/WebSocket 拒绝路由和父进程期限共同限制本轮观察。constructor/async、私有变量/消息篡改、文件/网络与无限循环反例已执行验证，详见[边界与限制](browser-observer-safety.md)。这不是原生 Java/Nashorn/API 验收，也不是通用安全证明。

第二批的[独立浏览器观察](api-paired-002/browser-semantic-observation.json)执行原样脚本与冻结的18个输入/gold；[追加判定](api-paired-002/browser-semantic-assessment-amendment.json)明确双方存在观察到的非法输入接受失败，`allObservedFixtureCasesPassed:false`，与 `nativeSemanticAcceptance:unavailable` 分开。有效计算各匹配4例；错误意图仍需人工审查。原始模型报告、静态判定、草稿及gold全部保留，额外多小数风险输入独立标为未冻结观察。

第二批[完整父子汇总](api-paired-002/assessment-amendment.json)记录以下已报告用量；22次profile调用包含父代理11次和子代理11次，两组均无终帧缺失。缓存创建字段没有报告，保持未知，不记为零；没有价格或账单金额结论。

| 方式                |             总耗时 | 模型请求 | 新输入tokens | 输出tokens | 缓存读取tokens |
| ------------------- | -----------------: | -------: | -----------: | ---------: | -------------: |
| 单代理              |           91,559ms |       12 |       23,888 |      5,959 |        196,864 |
| 专用profile：父代理 | 包含在整任务耗时中 |       11 |       24,552 |      2,824 |        165,824 |
| 专用profile：子代理 | 包含在整任务耗时中 |       11 |       23,820 |     11,968 |        149,632 |
| 专用profile：合计   |          305,364ms |       22 |       48,372 |     14,792 |        315,456 |

这是一个按单代理→profile顺序运行的固定样本，不是统计收益结论。profile本次约耗时3.34倍，并多用输入和输出tokens。单代理接受了非数组items；profile还接受quantity、unitPrice和discountRate的数字字符串。因此B13保留显式API试点，不推广其它领域profile。只根据实际轨迹修正父代理重复预读和通用严格输入规则；修复后的收益必须在新目录保存的新固定样本中验证，不能改写本批产物或判定。

运行脚本位于本目录。使用仓库已安装的tsx，从 `locode-www/vendor/claude-lib` 运行 `node --import tsx <本目录绝对路径>/api-paired.mts <新的结果目录绝对路径>`。追加汇总使用 `summarize-pair.mts`；它拒绝覆盖已有评测结论。

## 固定1/2/3并发实测

[冻结合同与源码](api-concurrency-001/frozen.json)中的三个独立目标为goods、service、labor，使用相同报价需求、原生身份/模块/接口合同、glm-5.3/medium和分发Skills。现有Max生产typed dispatch与coordinator负责委派，只有maxConcurrent分别为1、2、3；每组上限66次模型请求、660秒，未突破3并发/一层嵌套。各组实际源码稳定，只在隔离夹具读取原生上下文及写本地指定草稿，没有原生保存、发布或业务办理。

| 并发上限                                    |  整批耗时 | 模型请求（父/子） | 有效结构交付 | 新输入tokens | 输出tokens | 缓存读取tokens |
| ------------------------------------------- | --------: | ----------------: | -----------: | -----------: | ---------: | -------------: |
| [1](api-concurrency-001/concurrency-1.json) | 429,395ms |        35（6/29） |          2/3 |       76,028 |     33,254 |        396,480 |
| [2](api-concurrency-001/concurrency-2.json) | 273,611ms |        34（6/28） |          1/3 |       69,795 |     32,609 |        405,632 |
| [3](api-concurrency-001/concurrency-3.json) | 172,171ms |        35（6/29） |          2/3 |       65,278 |     30,432 |        395,520 |

104次实际请求均有且只有一个terminal；三项usage字段逐请求完整报告，缓存创建未报告、计费金额未冻结，保持未知。有效结构交付要求真实最终产物、canonical门禁、显式end选择和父代理成功回执一致；child会话完成或root的`failure:null`不代表全部目标成功。

1档labor最终optDesc超256 UTF-16且返回配置键带尾随空格；2档goods第二次提交把已合法描述改为330 UTF-16，最终校验拒绝；3档service描述352 UTF-16，父代理同样保留WORKFLOW_INCOMPLETE。2档labor三次提交分别缺失或错绑原生name/module/routeUrl，全部在写前拒绝，因此没有产物；未耗尽请求、时限或委派预算。失败不自动归因于并发，也不以先前合法中间稿替代最终失败。

三个child实际活跃峰分别1、2、3。coordinator排队分别为1/134811/261981ms、0/0/112876ms、全0；server admission与writer锁分别记录，writer未观测保持null。模型区间、工具区间有重叠，inclusive总和与union分开保留，不能相加冒充整批关键路径。整批root耗时包含runtime.dispose收尾，不包含后验静态assessment与Worker观察。

[独立Worker观察](api-concurrency-001/browser-concurrency-observation.json)只执行5份满足结构及显式end门槛的原样产物，共90例：有效输入20/20匹配；70个非法输入中8次被正常接受、62次抛错，超时0、unsupported0。1档goods接受三个数字字符串，service接受非数组；3档labor接受非数组和三个数字字符串。2档service与3档goods机械观察满足18例，但抛错意图仍需审查，`allObservedFixtureCasesPassed:null`，不能记作原生业务通过。静态失败的3份及缺失的1个目标未执行，不缩小整批交付分母。Worker追加前后原有14个文件摘要一致，gold和产物未改变；执行边界见 [观察器限制](browser-observer-safety.md)。

这些是顺序运行的一批固定样本，没有3/3完整结构交付基线，三组有效目标也不完全相同。不能从耗时下降计算同质量加速比或宣称并发提高准确率；原生Java/Nashorn/API语义仍unavailable。B14决定保留默认3/一层嵌套，不扩至3以上；B13继续保留显式API pilot，不推广其它领域profile。后续若修正原生合同保留与严格输入，应以新目录、新固定样本验证，不能覆盖本批失败证据。

[独立计量终审](api-concurrency-001/measurement-review-final.md)重新核对原始请求、父子账本、时间区间、原生合同及最终本地写入，确认成本字段与上述交付分母一致；2682个生产/分发文件及Worker冻结的14个证据文件摘要全部一致。先前阶段审阅保留原样，终审另存新文件。

运行命令为 `node --import tsx <本目录绝对路径>/api-concurrency.mts --run <新的结果目录绝对路径> 1,2,3`。并发harness离线6项、Worker批次观察runner离线6项及类型/格式检查通过；这些检查不算模型收益或原生验收。

## 继续审计：原生参数合同与评测补齐

typed writer的旧guard比对`extProps.parameters`，原生API、动态文档及业务MCP读取的真字段为`extProps.params`。已修正活动writer及Skill，并复用既有metadata validator校验工单描述符；工单自身仍叫`contract.parameters`。错误旧字段、OpenAPI name/in-only或body paramIn不会静默改写后通过。新增非空query、完整合同修复与错误输入零IO回归通过。

旧评测器的六项结构判断没有完整params/requestBody/responses/effect比较。当前评测器新增`nativeContractMatches`及具体诊断，两个Worker入口也纳入新门槛；配对观察去掉旧源码prefix恢复分支，未来要求冻结文件全文摘要精确匹配。原样gold提取仍不执行生成源码。[旧assessor原字节](api-concurrency-001/assessment-source-before-native-metadata-fix.mts)保留其冻结SHA，不用新代码重新计分旧模型成绩。

[配对追加metadata判断](api-paired-002/native-metadata-assessment-amendment.json)与[并发追加metadata判断](api-concurrency-001/native-metadata-assessment-amendment.json)保留全部原文件hash。所有旧工单的非body参数列表为空，原产物也没有错误`parameters`字段；因此此次guard缺陷不能解释旧报价行为失败，也不能用这些空合同样本证明非空参数正确。并发8份现存产物静态metadata与工单匹配，不改变2/3、1/3、2/3的原六项结构分母。配对single的严格完整metadata比较不匹配，差异为11个新增description，未发现其中数量/类型约束差异；specialist匹配。严格工单等值、canonical格式和业务语义仍分别记录，不把description差异说成原生运行失败。

本次评测/原gold/批次观察/harness离线18项、类型与格式通过；未重跑模型或Worker，不修改旧产物/输入/gold。修复后的成本、质量和效率收益尚无新固定样本，API仍显式pilot、并发默认3，不推广或扩容。
