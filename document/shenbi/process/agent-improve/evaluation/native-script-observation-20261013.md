# 冻结报价脚本的受限 Java / GraalJS 观察（2026-10-13）

本项补齐旧 Chromium Worker 观察之外的原生计算证据。它直接复用当前生产 `RunScriptOperation`、`ScriptDataSnapshot`、真实 `BizModel`、`DataOptContext` 和 Fastjson 数据容器，只在测试子类中替换 GraalJS Context 的访问许可。未调用完整 Gateway 图、真实数据库、模型、Provider、后台 HTTP 接口或已发布应用；`productionHostAccessEquivalent=false`、`fullGatewayAcceptance=false`。JUnit 通过表示观察过程与隔离检查通过，不表示所有报价接口通过验收。

## 输入与范围

- [首轮最小许可原始观察](native-script-observation-20261013.json) 与 [第二轮纯数值读取观察](native-script-numeric-observation-20261013.json) 独立追加；首轮未覆盖或重写。
- 复用 API-PAIRED-002 的两份和 API-CONCURRENCY-001 的九个原目标，始终保留 **11 个目标 × 18 个 gold 用例 = 198** 的分母；每个目标有四个期望返回用例及十四个期望拒绝用例。
- 在首次执行前逐份完整读取十份已存在脚本，确认仅有有限循环、请求数据读取和纯计算，无数据库、文件、HTTP、环境、进程或线程副作用。原脚本原样执行，严格绑定测试源码中的十个 SHA-256 allowlist；空格变化也被拒绝。安全 probe 也绑定测试内固定源码的精确 hash。
- gold 直接来自两个已冻结的浏览器观察报告，校验原报告 LF hash、两份 gold 完全相同，以及原 `casePlanSha256=6c920c71731001207c4d40c007f33263cffbbc9a659ec96f69884dc5d4b98217`。没有修改或重新计算业务期望值。
- Windows 工作树已被 Git 转为 CRLF，因此同时记录磁盘字节 hash，并仅对 CRLF→LF 后的文本 hash 要求精确匹配原冻结清单。两次观察均校验原目录全部文件的磁盘 hash 前后不变，第二次同时校验首轮报告不变。
- 请求体用 `JSON.parse` 构造，匹配 `DoApiController.java:174` 的 JSON 请求体解析方法。传给脚本的是原生 Fastjson `JSONObject` / `JSONArray`，没有 ProxyObject、JS 包装对象或替代 `BizModel`。产物中的 script 节点以真实 `OptNode` 调用；没有把这一步等同于整个 API 元数据或 Gateway 图已保存、发布、验收。

## 许可与安全验证

首轮从 `HostAccess.NONE` 仅放行 `BizModel.getDataSet`、`JSONObject.get`、`JSONArray.get/size` 和 List 索引访问。第二轮独立增加 `BigDecimal` / `BigInteger` 各自的 `doubleValue`、`toString` 四个纯读取方法。没有放行 `Number` 类、class lookup、`getClass` 或反射。

两轮均拒绝 host class loading / lookup、IO、环境读取、native access、进程、guest 线程和 polyglot access。无害 probe 仅尝试取得 `java.lang.System` / `java.net.URL` 类与 `BizModel.getClass`，三者均拒绝；没有实际读取环境或访问网络。无限循环 probe 经 `Context.close(true)` 取消后，等待执行线程退出成功。

纯类型 probe 解释了两轮差异：Fastjson 小数是 `BigDecimal`；首轮的 `typeof` 为 `object`，`Number(value)` 为 `NaN`，`String(value)` 为 `[object Object]`，`doubleValue` 不可见。第二轮 `Number(value)` 与 `String(value)` 为 `12.5`，`doubleValue` 可见且返回 `12.5`，而 `typeof` 仍为 `object`。因此首轮小数失败不能归因于生产脚本语义。本轮亦观察到真实 `JSONArray` 的 `Array.isArray` 为 `true`，不能沿用旧 Worker 或一般 Java List 的推断。

## 观察结果

| 原始状态（不是验收分数）                    | 首轮 | 第二轮 |
| ------------------------------------------- | ---: | -----: |
| 返回                                        |   17 |     32 |
| 抛异常，业务拒绝意图尚未判定                |  100 |     85 |
| 拒绝必需 host lookup，`sandbox_unsupported` |    9 |      9 |
| 原静态失败，未执行                          |   54 |     54 |
| 原产物缺失                                  |   18 |     18 |
| 完整用例分母                                |  198 |    198 |

第二轮中，paired-single、paired-specialist、concurrency-1-goods、concurrency-3-goods、concurrency-3-labor 各有四个正例返回值与原 gold 吻合。concurrency-1-service 在 normal/default-discount/rounding 因 `typeof BigDecimal` 的原生类型检查抛异常，只有 zero-price 正例返回；这仍是脚本与原生输入类型的待解决诊断。concurrency-2-service 对九例试图查找 `java.lang.Number`，保留 `sandbox_unsupported`，没有打开类查找来使其通过。

第二轮亦保留十次不符合拒绝 gold 的返回：paired-specialist 与 concurrency-1-goods 各接受 quantity-string、price-string、discount-string；concurrency-3-labor 另接受 not-array，共四例。它们是本次受限原生计算观察到的缺口，不能以其余抛异常代替逐项业务拒绝审查。

concurrency-1-labor、concurrency-2-goods、concurrency-3-service 原 `optDesc` 静态失败保持未执行；concurrency-2-labor 缺失保持缺失。paired-single 原元数据字段说明核对失败也未被本次计算返回修复。原交付成绩、生成耗时、并发效率、Worker 结果、发布状态、完整 Gateway 验收均不重计分；本项不改变默认并发或证明并发增益。

## 实现与执行

仅新增测试文件 [FrozenQuoteNativeObserver.java](../../../../../locode-platform-core/src/test/java/net/locode/platform/dde/engine/bizopt/logic/FrozenQuoteNativeObserver.java) 和 [FrozenQuoteNativeObservationTest.java](../../../../../locode-platform-core/src/test/java/net/locode/platform/dde/engine/bizopt/logic/FrozenQuoteNativeObservationTest.java)，未改生产 `RunScriptOperation` 权限或实现。

在后台构建已完成后使用 JDK 17 与本地 Maven 缓存执行，未停止或重启后台：

```powershell
$env:JAVA_HOME='C:\Program Files\Eclipse Adoptium\jdk-17.0.18.8-hotspot'
$env:Path="$env:JAVA_HOME\bin;$env:Path"
& 'C:\develop\maven-3.9.8\bin\mvn.cmd' -o -pl locode-platform-core -am test `
  '-Dtest=FrozenQuoteNativeObservationTest' '-Dsurefire.failIfNoSpecifiedTests=false' `
  '-DskipTests=false' '-Dmaven.repo.local=D:\appdata\maven3\repo' -B
```

初始最小许可安全验证：5 项，4 执行成功，1 追加项按默认配置跳过。随后首次在同命令追加 `'-Dlocode.quoteObservation=true'`：5 项全部执行，0 failure / error，产生首轮观察。增加纯数值读取和类型 probe 后，追加 `'-Dlocode.quoteNumericObservation=true'`：7 项，6 执行成功，1 首轮追加项跳过，0 failure / error，产生第二轮观察。执行为普通 JDK 的 GraalJS 25.0.1 interpreter fallback，不记录或比较脚本吞吐。

报告写入使用 `CREATE_NEW`；上述两个追加开关各自只能在输出文件不存在时执行。已有证据不能覆盖重跑。后续现场完整 Gateway、业务拒绝逐项判定、原元数据缺口及模型重跑仍分别保留，不由本项替代。

## 首轮 executor 源码留存限制（追加核对）

首轮 JSON 记录的 observer 源码磁盘 SHA-256 是 `6a70f7699e717f966095d17767fc74a0037e70e9ca6a19503375e1be9e329fb0`，test 源码是 `cfbce3312d1d3537ac18bc41a6e32d96c448039b194ba12d2077ca2e6eab0aca`。之后进行了 numeric 方法白名单及纯类型 probe 迭代；首轮对应的确切 executor 源码没有在当前快照另行保留，因此当前源码不能再现首轮 executor。原输入脚本、gold、首轮报告及前后文件 hash 仍可核验，但不应由此宣称首轮 executor 可从当前仓库快照完整复现。

第二轮记录的 observer SHA-256 `08ecac7ed67615095aa5cb997d9e8de9c79da374eb7959b4ca2e16797089c70e`、test SHA-256 `6d4279b0d64641393e04162b72eeb1e73f82d13ff44ae0821946dcd409272332` 均与本次核对时的当前文件匹配。第二轮保留首轮报告并验证其 hash 不变，不能补造或替换首轮 executor 留存证据；两轮本就使用不同许可，继续分别解释。
