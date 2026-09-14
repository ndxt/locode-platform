# DDE P0 收尾工作计划（性能精简约束版）

> 状态：实现与本地门禁完成；生产 P95 与真实外部资源压测仍需持续验证。本文件是本 session 的唯一执行依据；历史提案与当前精简实现冲突时，以本文件的性能红线为准。
>
> 日期：2026-08-01
>
> 适用基线：`9e14bf7a refactor(dde): simplify runtime execution and serialization`

## 1. 结论先行

P0 的通用运行时精简已经确定为更高优先级的设计约束。进入阶段 1 前只补齐不破坏该约束的事实性能力：具体算子的轻量统计和限额调用、阻塞资源的实际 timeout、算子级失败不发布测试，以及可靠审计和增量能力的项目边界。

前面收尾清单中与性能精简相冲突的部分必须舍弃，而不是通过兼容层、旁路模型或配置开关保留。尤其是：

- 不恢复通用 Copy-on-Write、全量数据快照、隐藏回滚副本或引擎级回滚工作区；
- 不恢复 `NodeOutcome`、`NodeExecutionMetrics`、运行期 `DatasetDescriptor` 或按节点/循环保存的历史对象；
- 不把诊断字段塞入 `ResponseData.data`、`BizModel` 数据集、`__last_return` 或 `__last_error`；
- 不为统计、截断、metrics、descriptor 或未启用的 `maxBytes` 做 JSON 序列化；
- 不在没有生产消费者时恢复 checkpoint/record-batch/ack 公共模型，不建立平台 checkpoint 表；
- 不把 `CallApiLog` 异步队列改造成同步高可靠审计存储；
- 不为了证明“支持流式”而新增 Kafka/RabbitMQ 消费器或通用背压框架。

因此，五项工作应作如下裁决：

| 原收尾条件 | P0 裁决 | 进入阶段 1 前的实际要求 |
| --- | --- | --- |
| 具体算子补齐 `inputCount`、`truncated`、`algorithmVersion`，调用输入/候选限额 | 保留，但改为 primitive/有界明细 | 六个高频算子有明确口径、真实调用和契约测试；不增加 outcome 对象 |
| `deadline` 映射数据库、HTTP、文件 timeout | 保留 | 资源调用使用剩余时间和资源 timeout 的最小值；不能映射的文件调用明确为协作式检查，不虚假宣称强制中断 |
| 高风险原地节点失败不发布、输出超限回滚测试 | 保留，但舍弃引擎 COW 回滚 | 算子采用先校验后应用、局部输出一次发布；超限在发布前失败，禁止“修改后恢复快照” |
| 真实增量/流式消费器、checkpoint、幂等、重放、背压、死信 | 不作为本 P0 实现任务 | 只固化“不支持可靠消费”的边界和独立立项门槛；项目有真实需求时由项目表/服务负责 checkpoint |
| 高可靠审计不能依赖 `CallApiLog` | 保留为边界和项目接入要求 | `CallApiLog` 继续是可丢失诊断日志；真实审计写项目表或审计服务，并定义幂等/事务/失败语义 |

### 1.1 性能与资源红线

所有实施和测试都必须同时满足：

1. 同步 API 的正常路径不增加全量遍历、全量复制或额外 JSON 往返。
2. 不引入随节点执行次数、循环次数线性增长的集合；`CallApiLogDetail` 继续有固定上限。
3. 可精确使用 O(1) 类型信息时，不把数据转成 JSON；显式启用 `maxBytes` 时最多为同一目的序列化一次，并复用结果或使用可提前终止的计数 writer。
4. 不用 `Map.copyOf`、`new ArrayList<>(input)`、深拷贝 JSON 等方式伪装成回滚；局部输出只能是算子本来就要产生的结果。
5. 资源 timeout 必须在阻塞调用之前生效；节点返回后才检查 deadline 不能算完成。
6. 保持 `BizModel`、`ResponseData`、`DataOptResult`、`__last_return`、`__last_error`、branch、`exitWhenError` 和事务错误策略的既有语义。

## 2. 当前基线和已知缺口

### 2.1 已完成且不得回退的部分

- `BizModel` 和 `BizOptFlowImpl` 已删除通用 COW；
- `DataOptResult` 不再保存 descriptor/outcome 历史列表；
- 节点汇总使用 `DataOptContext` primitive counters；
- 未配置 `maxBytes` 时不计算完整输出 JSON 字节数；
- DEBUG 数据先取有界样本，再脱敏和序列化；
- `CallApiLog` 明细有 100 条内存上限；
- checkpoint/stream 预留模型已经退出运行时；
- 后端契约测试和性能基线已经通过；同一机器/JVM 的修订前记录约为 100K 循环 0.312 秒、10K 循环 0.019 秒、1000 节点 0.028 秒、100 并发 0.022 秒，本次验收数据在第 9 节门禁报告中给出。

### 2.2 需要在执行 session 首先复核的事实

当前 `DataOptContext` 已有 `maxInputRows`、`maxOutputRows`、`maxCandidates`、`maxBytes`、`maxNodeExecutions` 和 `deadlineEpochMillis`，但 `checkInputRows`、`checkCandidateCount` 尚未由全部具体算子真正调用。引擎目前在 `putDataSet` 后统一检查输出行数和显式 `maxBytes`，这不能为原地修改节点提供失败不发布保证。

HTTP 节点目前只合并节点 `timeOut` 和资源 `extProps.timeout`，没有与 DDE deadline 取最小值。SQL 查询、元数据服务和文件读取主要通过底层服务直接执行，尚未把剩余时间传入 JDBC、文件/流读取或远程文件协议。

`CallApiLogManagerImpl` 使用容量 1000 的异步队列和守护线程，队列满时丢弃日志；它只能作为诊断通道。当前项目没有生产增量/流式消费者，不能把页批查询误称为可恢复消费。

## 3. 依赖顺序和交付物

执行必须按以下顺序进行。每一阶段完成后先运行该阶段的最小测试，再进入下一阶段；任何性能门禁失败都暂停功能扩展并回到精简设计评审。

| 阶段 | 名称 | 主要交付物 | 是否修改生产代码 |
| --- | --- | --- | --- |
| 0-A | 事实盘点和契约冻结 | 算子统计/限额矩阵、资源 timeout 能力矩阵、当前基线报告 | 否，除必要文档更正 |
| 0-B | 轻量统计和限额接入 | primitive 当前节点字段、六个算子真实口径和调用、受限输出路径 | 是 |
| 0-C | deadline 到资源 | HTTP/JDBC/文件协作式 timeout 和资源释放测试 | 是 |
| 0-D | 原地节点安全发布 | 先校验后应用实现、失败/超限/重试测试 | 是 |
| 0-E | 审计与流式边界 | 项目审计契约样例、CallApiLog 丢弃边界测试、流式独立立项门槛 | 仅项目样例/测试；不建平台公共模型 |
| 0-F | 综合验收和阶段 1 放行 | 文档一致性、全量测试、性能/内存报告和放行结论 | 视前阶段结果 |

## 4. Phase 0-A：事实盘点和契约冻结

### 4.1 必做核对

新 session 开始先记录 `git status --short`，保留用户已有的 `document/dde/improve/todolist.md` 修改，不覆盖、不 reset、不清理无关改动。随后核对：

- `locode-platform-adaptor/.../DataOptContext.java`、`DataOptExecutionLimits.java`、`BizModel.java`；
- `locode-platform-core/.../BizOptFlowImpl.java`、`HttpServiceOperation.java`、`QuerySqlOperation.java`、`MetadataQueryOperation.java`、`MetadataUpdateOperation.java`、`WriteSqlOperation.java`；
- `LoadFileOperation.java`、`ReadCsvOperation.java` 以及 `FileManager`/`FileStore` 实现；
- `CallApiLog.java`、`CallApiLogDetail.java`、`CallApiLogManagerImpl.java`；
- 现有 DDE JUnit 契约测试和 `BizOptFlowPerformanceTest`。

同时建立真实算子清单。P0 收尾的重点算子是：

```text
check       -> CheckRuleOperation
desensitize -> DesensitizeOperation
query       -> MetadataQueryOperation
update      -> MetadataUpdateOperation
sqlQuery    -> QuerySqlOperation
sqlWrite    -> WriteSqlOperation
```

文件、HTTP、SQLite、ES、Redis 等节点纳入 timeout 盘点；不得因为只改六个统计算子而遗漏实际阻塞调用。

### 4.2 统计口径冻结

| 字段 | 口径 | 未知值处理 |
| --- | --- | --- |
| `inputCount`/`inputPieces` | 本次节点实际读取/处理的输入行数；源查询节点没有上游数据时为 0 | 只有确实无法取得时才标记 unknown，不能用 0 掩盖未知 |
| `truncated` | 只有业务主动返回部分结果（分页、明确候选上限）才为 true；硬限额失败不是 truncated | 用 primitive 的 known 位表示 unknown，不能额外创建包装对象 |
| `algorithmVersion` | 算子使用的稳定规则/实现版本常量，如 `check-rule-v1` | 未定义算法的节点不伪造动态版本；版本变更必须同步契约/测试 |
| `outputCount` | 实际发布或准备发布的输出行数 | 使用 Collection/数组长度等 O(1) 信息 |
| `maxCandidates` | 只有真正生成候选集合或规则评估组合时计数 | 不为普通查询/写入凭空把行数称为候选 |

`inputCount`、`truncated` 和 `algorithmVersion` 只写入已有的有界 `CallApiLogDetail`，或用于 `DataOptContext` 的 primitive 当前节点状态；不新增 `NodeOutcome` 返回值，不改变 `BizOperation.runOpt` 的 `ResponseData` 返回类型。

## 5. Phase 0-B：轻量统计、限额和不必要序列化控制

### 5.1 运行时改造边界

在 `DataOptContext` 中只增加当前节点的 primitive 状态和 known 位，例如：

```text
currentInputCount (long)
currentInputCountKnown (boolean)
currentTruncated (boolean)
currentTruncatedKnown (boolean)
currentAlgorithmVersion (String，指向静态常量)
```

节点开始/每次 retry attempt 前重置，算子执行中写入，节点结束时直接填充已有 `CallApiLogDetail` 并清理当前引用。不要保存节点历史列表，也不要在每次循环分配度量对象。`CallApiLogDetail` 可以增加 `truncated` 和 `algorithmVersion` 字段；这只影响有界日志明细，不进入普通业务数据。

引擎的通用输出检查保留为旧节点安全网，但高风险/新增节点必须在 `putDataSet` 前调用轻量输出检查。为了避免显式 `maxBytes` 被检查两次，可在 `DataOptContext` 保存当前节点已检查对象的引用和一次字节结果，节点完成后清除；这不是数据副本，也不得用于回滚。

### 5.2 算子接入矩阵

| 算子 | `inputCount` | 输入/候选限额 | `truncated` | 版本常量 | 资源/发布要求 |
| --- | --- | --- | --- | --- | --- |
| `check` | 目标数据行数；逐行/逐规则检查时更新真实处理数 | 开始前 `checkInputRows`；每次规则评估累计 `checkCandidateCount`；输出错误列表在生成时检查 `maxOutputRows` | 完整检查为 false；配置为明确部分检查时为 true；超限抛错而非截断 | `check-rule-v1` | 先完成全量校验，再应用 `appendResult/appendMsg`，最后一次发布错误列表 |
| `desensitize` | 目标数据行数 | 开始前 `checkInputRows`；按实际脱敏字段/单元格累计候选（若实现没有候选概念则记录 N/A，不伪造） | 完整处理为 false；不静默丢行 | `desensitize-v1` | 先验证所有规则和字段路径，再原地应用；不使用快照 |
| `query` | 源节点为 0；返回对象/列表的结果计数单独记录 | 不把查询结果称候选；页面/输出上限下推服务层或在发布前验证 | 有 totalRows 时可准确判断是否还有后续页；没有证据则 unknown | `metadata-query-v1` | page size 与 `maxOutputRows` 合并，超限前不发布 |
| `update` | `DataSetOptUtil.objectToDataList(data)` 的真实行数 | 写入前 `checkInputRows`；逐对象循环检查 deadline；不额外生成候选 | 不允许静默截断，失败即 error | `metadata-update-v1` | 先校验数据范围、字段和限额；数据库提交继续由既有事务策略负责 |
| `sqlQuery` | 源节点为 0；结果行由查询/分页统计 | 分页/SQL 查询在数据库层使用有效上限；不把查询行数冒充候选 | 由分页 totalRows/hasMore 证据决定，否则 unknown | `sql-query-v1` | JDBC statement timeout；有输出上限时使用 `limit+1` 检测或等价数据库策略 |
| `sqlWrite` | 写入输入列表真实行数 | 写入前 `checkInputRows`；merge 的存在性查询只有实际作为候选时才计数 | 不允许静默截断 | `sql-write-v1` | 事务/批处理逐批检查 deadline；输出回填不超限后一次发布 |

`maxCandidates` 不应成为所有算子的强制虚假计数器。未来 `recordMatch` 或真正候选算法必须沿用同一 primitive 计数契约；本阶段只接入确有候选语义的 `check` 规则组合。

### 5.3 输出限制实现原则

- 纯计算节点先在局部结果中生成，检查行数和（显式配置时）字节数通过后再 `putDataSet`；
- 原地节点在变更前计算最终行数/结构是否超过上限；无法证明安全时拒绝配置，不得先变更再恢复；
- `maxBytes < 0` 时绝不调用 `JSON.toJSONBytes` 或等价完整序列化；
- `maxBytes >= 0` 时，同一结果最多序列化一次，优先使用可在超过上限时终止的 writer；不得为日志再序列化一次；
- 超过硬限额返回 `limit-exceeded`/既有错误码，`truncated` 不得被用来掩盖失败。

### 5.4 Phase 0-B 测试

新增或扩展 JUnit 契约测试（建议仍放在 `locode-platform-core/src/test/java/net/locode/platform/dde`）：

- 每个重点算子验证真实 input count、版本常量和 truncated 口径；
- `maxInputRows`、规则候选上限和 `maxOutputRows` 在发布前生效；
- 未配置 `maxBytes` 的路径不触发完整 JSON 序列化；显式 `maxBytes` 只序列化一次；
- 节点循环 100K 次后，context 不持有 per-node 列表，detail 数量仍不超过 100；
- `ResponseData.data`、`BizModel` 数据集和 `__last_return/__last_error` 中不出现诊断字段。

## 6. Phase 0-C：将 deadline 映射到实际资源

### 6.1 统一剩余时间规则

在 `DataOptContext` 提供 primitive 的剩余毫秒读取和有效 timeout 计算：

```text
remaining = deadlineEpochMillis == null ? unlimited : deadlineEpochMillis - now
effective = min(node/resource timeout when configured, remaining when configured)
```

调用前 `remaining <= 0` 直接失败并释放已取得的资源。负数/缺失仍代表“不设该项限制”，但不能覆盖已有更短的资源 timeout。避免 ThreadLocal 保存请求上下文；跨服务调用必须显式传递中性 timeout 数值/对象。

### 6.2 HTTP

修改 `HttpServiceOperation` 和 HTTP executor 适配层：

1. 合并节点 `timeOut`、资源 `extProps.timeout` 与 DDE remaining，取最小值；
2. 同时覆盖连接请求、连接建立和响应读取 timeout，不能只设置总请求超时；
3. timeout 到期前检查 cancellation/deadline，异常统一映射到既有 DDE 失败状态；
4. 上传文件、multipart、SOAP 和普通 JSON 请求都走同一有效 timeout；
5. HTTP 客户端返回后清理请求体/流，测试连接池没有泄漏。

### 6.3 数据库/JDBC

重点核对 `QuerySqlOperation`、`WriteSqlOperation`、`RunSqlOperation`、`MetadataQueryOperation`、`MetadataUpdateOperation` 以及 SQLite 路径：

1. `PreparedStatement`/`Statement` 在执行前设置 query timeout；JDBC 秒级参数要有明确的向上取整和极短 deadline 语义；
2. 连接获取 timeout 与 SQL 执行 timeout 分开处理，不把 `setQueryTimeout` 误当连接池 timeout；
3. `DatabaseAccess.findObjectsByNamedSqlAsJSON` 等公共 helper 若无法接收 timeout，增加窄幅 overload 或在资源层补充参数，保留旧调用的默认行为；
4. `MetaObjectService` 通过显式 timeout overload 贯穿到 JDBC，禁止用请求线程共享的 ThreadLocal；
5. 批量写入、存在性检查、count 查询和离线文件查询都必须检查 deadline；
6. 事务失败/超时关闭 statement、result set 和连接，验证连接可以回到连接池。

### 6.4 文件和流

文件资源必须先分类，不做无法兑现的“强制中断”承诺：

| 类型 | 处理方式 |
| --- | --- |
| 本地 `FileInputStream`/临时文件 | 在读取块、CSV 行、Excel/ZIP 迭代边界调用 `checkExecutionAllowed`；关闭流后返回超时。阻塞系统调用不能被 Java deadline 强杀，文档明确这一限制 |
| 可配置 socket/FTP/远程文件流 | 将 effective timeout 传给客户端的连接/读取设置；超时后关闭流和客户端连接 |
| 只提供无 timeout 接口的 `FileManager`/`FileStore` | 增加中性 timeout overload，或仅提供协作式包装流；不得复制整个文件到内存来获得“可回滚” |

覆盖 `LoadFileOperation`、`ReadCsvOperation`、`OptNodeParamUtil.getFileParam`、FTP 下载/上传、SQLite 导入导出和文件写入节点。大文件解析在行/块级检查输入、输出和 deadline，不以完整 JSON 序列化统计大小。

### 6.5 Phase 0-C 测试

- 节点 timeout 大于 deadline、资源 timeout 大于 deadline、资源 timeout 小于 deadline 三种最小值组合；
- deadline 已过时不会发起 HTTP/JDBC/文件调用；
- 模拟慢 HTTP、慢 JDBC、慢文件流，验证实际底层 timeout 和资源关闭；
- cancellation 在阻塞调用返回后立即可观察，连接/流没有泄漏；
- timeout 不改变正常无限制执行的响应和事务语义。

## 7. Phase 0-D：高风险原地节点的失败不发布

### 7.1 适用节点和禁止方案

重点覆盖 `AppendFieldOperation`、`AssignmentOperation`、`DesensitizeOperation`、`CheckRuleOperation`，以及会先改输入对象再写库的 `MetadataUpdateOperation`/`WriteSqlOperation`。禁止引擎复制 `BizModel`，禁止保存旧列表/旧 JSON，禁止在失败后恢复快照。

### 7.2 算子级安全模式

1. **参数和结构预检**：先解析规则、字段路径、数据类型、租户范围、输出形态和限额；预检阶段不写任何输入对象。
2. **全量可失败计算先行**：对可能在中途抛错的表达式/规则先完整遍历验证；为了节省内存可再次计算，但不保存全量中间结果。两次遍历的 CPU 成本必须用基准测试评估，不能用全量副本换取原子性。
3. **一次应用/发布**：纯计算结果在局部结果完成且限额通过后只调用一次 `putDataSet`；原地修改仅在预检全部通过后应用。
4. **硬限额提前失败**：`maxOutputRows`、显式 `maxBytes` 或候选上限在应用/发布前判定。若某原地模式无法在不复制数据的情况下证明 `maxBytes`，应返回配置不支持，而不是修改后回滚。
5. **外部副作用分开处理**：数据库继续使用 `TransactionScope`/既有事务策略；HTTP、ES、Redis、FTP、文件和工作流不宣称具备数据库式回滚，retry 只有在显式 `retrySafe` 且幂等时允许。

### 7.3 算子具体要求

- `check`：第一遍只记录违规数和候选计数，不写 `appendResult/appendMsg`；违规数超过输出上限立即失败；第二遍生成错误列表并最后发布。
- `desensitize`：第一遍验证所有规则、字段路径和可处理值；第二遍才调用脱敏工具；禁止规则错误导致前面行已被部分脱敏。
- `append`：先验证全部表达式可计算，再逐行应用；不缓存所有派生值。
- `assignment`：先验证目标类型、属性和 append/merge 形态及最终行数，再应用；目标为根数据集时仍禁止直接破坏 `BizModel` 根结构。
- `update/sqlWrite`：写入前完成输入计数、字段/数据范围检查和 deadline 检查；逐批写入遵守事务策略，输出回填通过限额后一次发布。

### 7.4 必测失败场景

1. 最后一行规则/表达式错误，验证前面行没有部分追加、脱敏或字段修改；
2. `maxOutputRows` 小于结果，验证旧数据集保持原值且超限输出没有发布；
3. 显式 `maxBytes` 超限，验证纯输出节点不会重复 JSON 序列化，原地模式不会先改后回滚；
4. `exitWhenError=false` 时后续节点仍按原契约执行；
5. retry 发生时不会重复 append、脱敏、写库或远端副作用；
6. `commitPartial`、`rollbackOnError`、手动 commit 和逐行失败与现有事务测试一致；
7. 所有测试明确不使用 COW、数据快照或深拷贝 fixture。

## 8. Phase 0-E：可靠审计和增量/流式边界

### 8.1 `CallApiLog` 的定位

保留 `CallApiLog/CallApiLogDetail` 的低成本、有界、异步诊断用途。队列满时丢弃是可接受的诊断降级，但必须在文档、测试和对外能力说明中写明。不得把它改为同步写入、无限队列或高可靠事实库；否则会把同步 API 的延迟、线程和内存风险重新带回来。

### 8.2 项目侧高可靠审计契约

当某个项目/流程需要不可丢失的业务事实时，使用项目已有 `sqlWrite`/`query` 或项目审计 HTTP/service，至少包含：

```text
runId, nodeId, eventId/idempotencyKey, tenant/topUnit,
operator, eventType, status, input/output summary,
algorithm/rule version, result reference, commit status, createdAt
```

执行计划必须提供一个不新增平台 PO 的项目样例或文档契约，并明确：

- 唯一键和重复提交行为；
- 审计写入与业务事务的先后关系；
- 外部 HTTP 副作用和审计事实不一致时的失败/补偿方式；
- 审计写入失败不能被 `CallApiLog` 成功日志掩盖；
- 审计摘要不包含未经脱敏的完整数据和凭据。

没有具体项目表/审计服务时，只完成边界和样例，不伪造一个平台通用审计库，也不阻塞不需要高可靠审计的阶段 1 算子。

### 8.3 增量/流式能力的明确非目标

本 P0 不实现消费者、checkpoint 存储、ack/nack、幂等表、重放、背压或死信。不得恢复已经删除的 `DataOptCheckpoint`、`DataOptRecordBatch`、`DataOptStreamAck`、`DataOptCheckpointStore`、`DataOptStreamProtocol`。

只有在至少两个真实项目证明页批/项目游标 SQL 不足时，才单独立项。独立立项必须先由项目表/项目服务定义：批次、游标一致性、expected version、幂等键、成功与 checkpoint 提交顺序、崩溃恢复、重放、背压、重试、死信和外部副作用一致性，并配套故障注入测试。在此之前，DDE 对外只宣称“有界、物化、项目自持久化的批处理”。

### 8.4 Phase 0-E 测试/证据

- `CallApiLog` 队列满、守护线程退出、批量写入异常时，业务 `ResponseData` 不被改变；
- 诊断日志缺失不被测试当成业务审计成功；
- 项目审计样例验证唯一键/重复提交、事务提交状态和脱敏字段；
- 文档/manifest/AI 描述不出现“DDE 已支持可靠增量消费”或“CallApiLog 是审计事实”的表述。

## 9. Phase 0-F：综合验收和阶段 1 放行

### 9.1 功能门禁

- 六个重点算子都有真实统计口径、版本常量、输入/候选限额调用和最小契约测试；
- HTTP、JDBC、文件/流资源的 deadline 传递路径和不能强制中断的边界有证据；
- 高风险节点的失败不发布、输出超限和 retry 测试通过，且没有 COW/快照实现；
- 高可靠审计示例使用项目表/服务；CallApiLog 队列丢弃不会被宣称为审计能力；
- 流式能力仅保留独立立项门槛，没有平台 checkpoint 表或消费者；
- `phase0-contract-readiness-analysis.md`、`phase0-runtime-simplification-plan.md`、算子实施计划和本文件不再互相声称矛盾的 COW/outcome/descriptor/checkpoint 已在运行期完成。旧文档中与精简方案冲突的段落必须标注为历史提案或改为当前事实。

### 9.2 性能、内存和 CPU 门禁

在同一机器、同一 JVM 参数下执行 warmup 后比较精简基线和收尾版本：

| 场景 | 门禁 |
| --- | --- |
| 单节点同步 API | P95 相对基线增幅不超过 5%，或给出经评审的资源 timeout/安全逻辑例外 |
| 10K/100K 循环 | 保持现有 `<10s`/`<30s` 阈值，并报告实际值 |
| 1000 节点流程 | 保持现有 `<30s` 阈值 |
| 100 并发流程 | 无线程泄漏、无跨请求 context 数据、成功率与基线一致 |
| 有界日志 | detail 数量最多 100，内存不随节点/循环次数线性增长 |
| JSON | 未启用 `maxBytes` 的普通路径不做完整输出序列化；显式启用时每结果最多一次 |
| 输出限制 | 大结果在超限前失败，不因完整物化/快照造成 OOM |

使用现有 `BizOptFlowPerformanceTest`，必要时增加 JFR/分配采样报告；不能仅以功能测试通过替代性能证据。

本次验收记录（同一机器/JVM，Surefire XML）：100K 循环 `0.272s`、10K 循环 `0.018s`、1000
节点 `0.023s`、100 并发 `0.018s`、单节点 warmup/基准方法 `0.223s`；均低于硬阈值，
并发成功率为 100/100。该记录不代表 P95 生产流量分布，生产环境仍需持续监测。

### 9.3 建议验收命令

按仓库实际构建配置执行，至少包括：

```bash
mvn -pl locode-platform-core -am clean test
mvn clean compile
```

并运行 DDE 性能测试/基准（包括 10K、100K、1000 节点和并发场景）。如果项目没有统一测试入口，记录实际 Maven Surefire/JUnit 命令和通过数量，不把 ad-hoc 工具误报为 JUnit 测试。

## 10. 阶段 1 的放行条件

只有以下条件全部满足，阶段 1 才能开始：

1. 统计和限额接入是具体算子代码中的真实调用，而不是仅有字段或测试辅助方法；
2. deadline 在 HTTP、JDBC 和文件资源上有实际传递/协作式检查证据；
3. 高风险节点在不复制数据的情况下满足失败不发布和超限不发布；
4. 性能、CPU、内存和 JSON 序列化门禁通过；
5. 审计边界已写清，任何高可靠项目采用项目表/服务，不依赖异步 `CallApiLog`；
6. 对增量/流式能力明确“不在当前平台 P0 提供”，并有独立立项门槛；
7. 文档和代码一致，未重新引入已舍弃的重量级模型或预留协议。

阶段 1 可以在没有可靠流式消费者的前提下开始非流式算子增强；“不支持可靠流式”不是阶段 1 非流式工作的阻塞项，但在任何项目声称增量/流式能力前必须完成独立立项。

## 11. 新 session 执行提示词

将下面内容完整复制到确认后的新 session：

```text
你正在执行 DDE P0 收尾工作，唯一执行依据是：
document/dde/improve/phase0-closeout-plan.md

开始前请阅读：
1. /Users/codefan/projects/centit/locode/AGENTS.md
2. document/dde/improve/phase0-closeout-plan.md
3. document/dde/improve/phase0-runtime-simplification-plan.md
4. document/dde/improve/phase0-contract-readiness-analysis.md
5. document/dde/improve/data-governance-operators-revised-implementation-plan.md
6. document/dde/improve/dde-operator-current-state-analysis.md

本 session 必须先做只读盘点并报告 git status；保留用户已有的 document/dde/improve/todolist.md 修改，不覆盖、不 reset、不清理无关改动。先实现计划，不能自行扩大范围。

绝对约束：
- 性能、CPU 和内存优先；绝对禁止 Copy-on-Write、全量数据快照、深拷贝、隐藏回滚副本或引擎级回滚工作区；
- 执行过程中绝对避免没有必要的 JSON 序列化；maxBytes 未启用时不得为统计/日志/metrics 序列化完整输出；显式启用时同一结果最多序列化一次；
- 不恢复 NodeOutcome、NodeExecutionMetrics、运行期 DatasetDescriptor、checkpoint/record-batch/ack 公共模型或平台 checkpoint 表；
- BizOperation.runOpt 继续返回 ResponseData；不把诊断信息写入 ResponseData.data、BizModel 数据集、__last_return 或 __last_error；
- 不改变 BizModel、ResponseData、DataOptResult、branch、exitWhenError、事务和重试契约；
- CallApiLog/CallApiLogDetail 只是有界、可能丢失的诊断日志，不得作为高可靠审计；高可靠审计只能写项目表或项目审计服务；
- 本阶段不实现 Kafka/RabbitMQ 消费器、可靠流式消费者、checkpoint、重放、背压、死信；只输出项目侧独立立项门槛；
- 原地节点只能采用“先校验、后应用”，纯计算节点局部生成后一次 putDataSet；禁止修改后恢复；
- 使用 apply_patch 修改文件，保留现有用户改动；不要因为方便而新增重量级模型或通用 envelope。

执行顺序：
1. 盘点 check/desensitize/query/update/sqlQuery/sqlWrite 的真实代码落点，冻结 inputCount、truncated、algorithmVersion、输入/候选限额口径；
2. 用 DataOptContext primitive 当前节点字段和已有 CallApiLogDetail 明细接入真实统计；不创建 per-node outcome 列表；
3. 在具体算子发布前执行输入/候选/输出限额；硬超限失败而非静默 truncated；maxBytes 仅显式启用时检查一次；
4. 将 DDE deadline 与节点/资源 timeout 取最小值，实际传到 HTTP、JDBC、元数据服务和可支持的文件/FTP 流；本地文件使用块/行协作式检查并明确无法强杀阻塞系统调用；
5. 为 append/assignment/desensitize/check 及相关写入路径实现无 COW 的先校验后应用和失败不发布/输出超限/retry 测试；
6. 固化 CallApiLog 丢弃边界，提供项目表/审计服务的幂等、事务和失败语义样例；不要建立平台审计表；
7. 只写增量/流式独立立项门槛，不实现平台消费者和 checkpoint；
8. 修正文档中与性能精简方案冲突的历史表述，保留事实和范围边界；
9. 每阶段运行最小 JUnit 测试，最后运行 Maven clean test、clean compile、DDE 性能基准和并发/内存/JSON 序列化门禁；
10. 最终报告修改文件、每项门禁证据、性能数据、资源释放结果、未解决风险；只有全部硬门禁通过才报告“可以进入阶段 1”。

如果发现某项要求只能通过 COW、全量复制或额外 JSON 序列化实现，立即停止该实现，按本计划记录冲突和更轻量的算子级替代方案，不得偷偷恢复旧设计。
```

## 12. P0 遗留问题与后续门槛

本轮代码、契约测试和本地性能门禁已经完成，但以下事项没有被本地测试伪装成“已解决”。它们
属于 P0 的遗留验证/运行边界，不得通过恢复 COW、全量快照、平台审计表或 checkpoint 模型来
解决。

| 遗留项 | 当前证据与影响 | 关闭条件 |
| --- | --- | --- |
| 生产单节点 P95 未完成 | 现有 `BizOptFlowPerformanceTest` 是合成基准，记录平均/用例耗时，不代表生产流量分布；当前不能证明 P95 相对基线增幅不超过 5% | 在同一机器/JVM 参数和代表性生产负载下采集 warmup 后 P95，与精简基线比较并留存报告；或由性能评审批准资源 timeout/安全逻辑例外 |
| 真实 HTTP/JDBC/元数据/FTP 慢资源集成压测未完成 | 已有 timeout 入口、协作式流包装和单元契约，但没有真实慢服务验证最小 timeout、连接池行为及异常后的资源回收 | 使用可控慢 HTTP/JDBC/FTP/元数据测试资源，验证节点/资源/deadline 取最小、超时前不发布、statement/连接/流/FTP client 可回收；保留集成测试证据 |
| 量化内存/JFR/RSS 证据未完成 | 已证明无 per-node 历史集合、明细最多 100 条、无 COW/快照且本地测试无 OOM；本机 `time -l` 未提供可用 RSS 数据 | 在 10K/100K 循环、100 并发和显式 `maxBytes` 大结果场景执行 JFR/分配或可重复 RSS 采样，确认无随循环线性增长和超限 OOM |
| 遗留算子资源覆盖仍需持续盘点 | 本 P0 重点接入六个算子及相关 HTTP/JDBC/文件/FTP 路径；其它历史算子仍可能只有引擎通用安全网 | 阶段 1 按实际使用清单逐算子确认输入/输出限额、timeout、资源关闭和 maxBytes 语义；不能把通用安全网当作具体算子验收替代 |
| 本地文件阻塞系统调用不可强杀 | `DdeDeadlineInputStream` 只能在 read/skip 边界协作式检查；已经进入阻塞的 Java 系统调用不能由 deadline 强制中断 | 保持文档中的能力边界；需要强制中断时由资源适配器提供可取消 I/O，不在 DDE 引擎内增加线程强杀或隐藏回滚 |

上述遗留项不改变当前同步、有界、物化批处理契约，也不授权实现 Kafka/RabbitMQ 消费者、平台
checkpoint、ACK/NACK、重放、背压、死信或高可靠平台审计。关闭证据应追加到本文件或对应的
阶段 1 验收文档，并再次运行最小契约测试、全量测试和性能门禁。

## 13. 计划完成定义

本文件完成后，必须以测试、性能数据、资源 timeout 证据和文档 diff 逐项证明第 10 节放行条件；任何与性能精简原则冲突的收尾条目均视为已舍弃，不得以“兼容”名义重新引入。
