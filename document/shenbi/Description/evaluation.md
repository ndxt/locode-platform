# 专用代理与并发评测

所属领域：shenbi。状态：已完成有限样本观察；未证明净收益。更新/代码核验：2026-10-14；基线 `b9177d40d`。真源：[评测工具](../../../locode-www/vendor/claude-lib/test/agent-evaluation)、[冻结输入](../../../locode-platform-core/src/test/resources/agent-evaluation)。

## 可比条件与历史结论

每批冻结需求、glm-5.3/medium、运行时/分发Skills/源码、平台快照、身份和验收条件。父/子全部请求按terminal计量，缓存单列；缺终帧usage与未报告cache creation保持未知。原失败不覆写、不静默重跑；新样本用新输出目录。平台读取/草稿写入使用隔离夹具，不保存发布原生工件，不执行业务。

| 批次 | 实际结果 | 解释 |
| --- | --- | --- |
| api-paired-001 | single12请求/115.3秒，非canonical产物；specialist18请求/360秒中断无产物 | 修复前诊断，未冻结dirty源码字节，不能用于可比收益 |
| api-paired-002 | single91.559秒/12请求；specialist305.364秒/22请求；二者结构通过 | profile父11+子11，无终帧缺失；single新输入23888/output5959/cacheRead196864，profile合48372/14792/315456；本例约3.34倍耗时，存在非法输入接受，不证明收益 |
| api-concurrency-001 | 1/2/3并发429.395/273.611/172.171秒，35/34/35请求；有效结构2/3、1/3、2/3 | 顺序单批、有效目标不同，不能计算同质量加速比或准确率收益 |

并发活跃峰1/2/3。104请求terminal完整；input76028/69795/65278，output33254/32609/30432，cacheRead396480/405632/395520。缓存创建/账单价格未冻结，不估金额。inclusive、union、coordinator queue、server admission与writer锁分别计；未观察锁保持null。

静态失败保留：1档labor描述超256UTF16且返回key尾随空格；2档goods描述330，3档service描述352；2档labor三次合同错绑，最终无产物。child完成/root failure:null不替代最终结构；不以中间合法稿掩盖最终失败，不能把失败自动归因并发。

## 观察器边界

当前生产脚本引擎是GraalJS25.0.1，历史未核实“Nashorn”表述不描述现状。评测静态assessor不执行生成源码；此前Node VM把宿主函数注入bizModel，constructor无害探针能到process，不能认为100ms VM超时提供文件/网络/宿主隔离。该探针没有读取secret、文件或发网络。

浏览器空opaque-origin context+DedicatedWorker 使用Worker内部JSON读方法、独立Blob词法域、私有port、CSP/拒绝路由与父进程期限；constructor/async、篡改、网络、无限循环反例已有验证。它不等于Java宿主互操作、HTTP/DDE全图、数据库或通用安全证明。

paired Worker：正常计算各4例匹配；single接受非数组，specialist接受数字字符串，`allObservedFixtureCasesPassed=false`。并发只运行5份结构合格产物90例，20正常匹配、70非法中8被接受/62抛错；抛错意图仍需人工判，不记原生业务通过。3静态失败和1缺席仍在9目标分母。

受限Java原生观察使用真实RunScriptOperation/BizModel/Fastjson，测试HostAccess仅开放审核的只读方法，拒绝类查找/反射/IO/进程等。11目标×18例=198；第二报告32 returned、85 exception、9 sandbox_unsupported、54原静态失败未执行、18缺席，十次非法输入被正常返回。异常没有逐项业务意图判定；测试权限不等于生产allowAllAccess，不能升级完整Gateway验收或重算模型成绩。

原工单非body params为空，后来完整metadata比较不解释旧报价失败。并发8现存产物metadata匹配，结构分母不变；paired single多11个description导致严格等值不符，specialist匹配，不能把description差异说成原生运行失败。工单完整合同、canonical结构和业务语义分别记录。

## 可复验输入与运行入口

冻结Java输入14件原字节迁入core测试资源：paired2产物+browser gold、concurrency8现存产物+browser gold、两既有native观察。`concurrency-2-laborQuotePreview.api.json` 的缺席预期保持；不是遗漏搬迁。gold plan SHA256 `6c920c71731001207c4d40c007f33263cffbbc9a659ec96f69884dc5d4b98217`、paired gold LF SHA `01cdc4bd6d67dadb7ebcfbc4a067dc22d7435941639b6e5a7a0a1bfb83866569`、concurrency gold LF SHA `505ef24339c5849873c76ad13d497634e107cfadd7399961a31bcdb1142d021e` 仍由Java断言绑定。

工具与离线测试位于vendor/test/agent-evaluation。在vendor/claude-lib运行 `node --import tsx --test test/agent-evaluation/*.test.mts`。API paired和concurrency实际模型命令需显式新结果目录，常规指定core/target/agent-evaluation/<新批次>；`api-concurrency.mts --prepare` 是隔离离线准备，`--run`才调用模型。Browser观察runner读取明确的新评测结果目录，不在冻结资源中写产物。

Java默认测试 `FrozenQuoteNativeObservationTest` 不追加观察。只有明确授权另启observation系统属性才产生新报告，输出在core/target/agent-evaluation并拒绝覆写；历史输入/旧报告保持。历史raw模型报告、旧assessor源码与每次更正通过基线原路径Git检索，未常驻复制成代码档案。

决定：API profile仍显式pilot，默认3并发/一层嵌套，不新增其它领域profile或扩到3以上。修正后若要证明收益，必须用新冻结样本同时达到完整同质量门，再计所有父子模型/人工/维护成本；参见[遗留A08](../backlog.md)。
