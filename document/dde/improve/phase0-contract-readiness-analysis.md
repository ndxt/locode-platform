# 阶段 0：数据模型与执行契约适配性分析

> 日期：2026-08-01
> 范围：`BizModel`、`DataOptResult`、`DataOptContext`、`OptNode`、`DataOptStep`、`BizOptFlowImpl`、日志和资源访问
> 结论：**当前契约可以支持有界、物化、项目自持久化的首期增强；P0 曾补入旁路 descriptor、节点 outcome、执行限额/取消、节点级原子发布、日志脱敏和 checkpoint/ack 校验基础，但经性能复核后，运行期 descriptor/outcome/checkpoint 预留和通用快照不再进入热路径。**
>
> 精简实施以《P0 运行时精简与性能优先实施方案》为准：执行过程中禁止通用 Copy-on-Write，并禁止为 metrics、descriptor 或未启用的字节限额进行无必要 JSON 序列化。

> 本文前半部分保留“实现前事实分析”，第 10 节记录本轮落地结果；“协议基础已实现”不等于增量消费器、日志可靠投递或外部副作用回滚已经交付。

## 1. 判断标准

阶段 1～4 的增强不是简单增加几个 Java 类，而是会同时要求：

1. 数据集可以表达普通对象、列表、分页结果和离线文件，并能说明大小/截断/来源；
2. 节点可以区分“业务数据不通过”和“系统执行失败”；
3. 复杂算子可以在资源上限内执行、超时和取消；
4. 节点输出在发生异常前不会被部分发布；
5. 规则、匹配和结构分析结果可追溯到运行、节点、算法版本和输入来源；
6. 敏感值、密钥和 SQL 参数不会通过 DDE 日志泄露；
7. 分页、JDBC batch、离线文件、增量游标和流式消费的语义彼此不混淆；
8. 这些增强仍然兼容 `bizModel.putDataSet(nodeId, data)`、`ResponseData`、`DataOptResult.__last_return`、`__last_error` 和 `branch`。

## 2. 现有模型能提供什么

### 2.1 `BizModel`：数据集与内部栈已经分离

当前模型有两个容器：

| 容器        | 现有能力                                                            | 对后续增强的价值                                           |
| ----------- | ------------------------------------------------------------------- | ---------------------------------------------------------- |
| `bizData`   | `Map<String,Object>`，按节点 ID 保存任意对象/列表/分页映射/文件信息 | 保持数据集形态兼容；项目可以用普通 `map/sqlWrite` 组合结果 |
| `stackData` | 只允许双下划线键；保存请求、会话、API 信息、模块参数                | 可放运行上下文和内部控制信息，不污染业务数据               |

表达式层已经支持节点变量、当前行栈、`__row_index/__row_count`、`__topUnit` 和内部响应引用。这足以让 `check`、`map`、`filter`、`stat`、`recordMatch` 的输入输出保持普通数据集，不需要建立统一业务 envelope。

### 2.2 `DataOptResult`：最近响应和错误累计已经可编排

`DataOptResult` 当前保存：

- 最后一个 `ResponseData`（`__last_return`）；
- 非成功 code 的错误列表；
- 结果对象和返回类型（数据、状态、文件、原始值等）。

这满足现有 branch 的基本约定，也能让新增节点把摘要/候选/差异作为数据集，把成功数、错误数和系统状态作为 `ResponseData`。

### 2.3 `DataOptContext`/`OptNode`：有基础运行信息和重试配置

已有 API 信息、租户、日志级别、调用日志、调试 ID、事务错误策略、节点步号、异常转错误和 retry 配置。资源连接由线程级事务/连接 holder 管理，`sqlQuery`、`sqlWrite`、HTTP、文件等可以复用当前资源体系。

## 3. 不足和影响

### 3.1 数据集没有旁路元数据

`bizData` 只保存 `Object`，不保存以下信息：

- 数据形态是 row/list/page/file/stream；
- 输入/输出行数、估算总数、是否截断；
- 字段结构、来源资源、SQL/结构版本；
- 是否包含敏感值；
- 数据是否可重复读取、是否可分页；
- 节点生成数据的算法/规则版本。

影响：

- `recordMatch` 无法仅通过数据集知道是否允许重复扫描、候选是否已截断；
- `dataProfile`/`compare` 只能在运行时猜测列表大小，PageQueryResult 和 FileDataSet 还需要特殊解包；
- `schemaInspect/sqlAnalyze` 的警告、解析方言、输入来源无法可靠地随数据集传递；
- debug 日志无法根据数据集敏感标志决定是否输出。

**结论：已满足最小旁路适配。** `DatasetDescriptor` 作为运行期旁路信息已接入 `DataOptResult/BizModel`；设计期声明从 `schemaProps.dde.datasets` 读取，Gateway 保存会合并保留 `schemaProps` 的未知兄弟字段。分页总数、文件真实大小和流式形态仍需各节点显式填充，不能由通用推断冒充完整 schema。

### 3.2 `BizModel` 是可变引用模型，没有原子发布机制

当前 `putDataSet` 直接写 Map；`append/desensitize/assignment/check` 等操作可能原地修改对象。某些算子先修改目标再遇到异常，流程仍可能持有部分结果或同一对象的别名。

影响：

- `check(errorPolicy=stop)` 不能保证错误时目标完全未标注；
- `desensitize` 不能保证失败关闭；
- `recordMatch` 候选达到上限时可能留下部分候选；
- 重试时同一输入对象可能已经被第一次执行改变；
- 循环节点同一个 nodeId 的数据集会被覆盖，无法表示每轮输出历史。

**结论：节点级原子发布已具备基础。** `BizModel.beginCopyOnWrite/commitCopyOnWrite/rollbackCopyOnWrite` 会深拷贝常见 Map/List/Set/数组值，直接访问工作 Map 的变更也只在 commit 后发布；输出行数/字节限额失败会回滚。任意自定义可变 PO、已提前 `commit` 的外部资源和跨节点组合仍不构成全局原子事务。

### 3.3 `DataOptResult` 没有状态分类和节点度量

当前只按 ResponseData code 判断是否错误，错误列表是 append-only：

- 数据质量失败、配置错误、资源错误和系统异常没有统一分类；
- 只有最后一个响应可直接读取，早期错误需要 `makeErrorResponse` 合并；
- 循环多次执行同一节点时，响应只保留最后值，错误累计却跨轮次；
- 成功/错误条数依靠响应 JSON 中名为 `success/error` 的字段，字段不是强类型协议；
- 没有候选数、截断数、警告数、耗时、算法版本、输入/输出引用等度量。

影响：

- `check` 如果把“数据不通过”返回错误 code，会触发 `exitWhenError`，无法自然进入 filter/整改分支；
- `recordMatch` 的“候选被限制”无法只靠 `ResponseData` 表达；
- `schemaInspect/sqlAnalyze` 的部分解析警告容易被误判成流程错误；
- 日志只能从非类型安全的 Map 中猜测成功/失败数。

**结论：旁路度量已接入，语义保持分离。** `NodeExecutionMetrics/NodeOutcome` 记录输入未知值、输出行/字节、成功/错误/警告、耗时、重试和状态分类；`ResponseData` 仍决定错误累计、`__last_return/__last_error` 和 branch。未提供度量的旧节点仍可能留下未知/零值，不能把零解释成“没有输入”。

### 3.4 `DataOptContext` 缺少限额、截止时间和取消

当前上下文没有统一的：

- runId/nodeId（虽可间接从 CallApiLog 和 OptNode 取得，但不完整）；
- deadline/timeout/cancellation token；
- 最大输入行、最大输出行、最大字节、最大候选数；
- 采样/截断策略；
- 日志脱敏和敏感级别；
- 算法/规则版本。

影响：

- 解析恶意大 SQL、结构巨大的数据库、候选爆炸的匹配算法可能耗尽 JVM；
- HTTP/数据库超时和 DDE API 事务截止时间不一致；
- `callModule` 创建子上下文时没有统一传播运行关联和取消信号；
- 后续无法可靠地把项目保存的结果关联到一次 API/节点执行。

**结论：执行上下文基础已接入。** `DataOptExecutionLimits`、deadline、可取消 token、runId/parentRunId、redaction policy 已传播到模块调用；节点边界、重试边界会检查取消/截止时间，通用引擎执行节点数和节点 ID 输出行/字节限额，输入行/候选限额由具体算子调用。数据库/HTTP 阻塞调用的底层 socket 超时和项目级限额仍需阶段 1 按资源适配器补齐。

### 3.5 表达式和参数契约缺少静态 schema

`OptNodeParamUtil` 可以处理多种动态 `__type__`，但 `OptNode` 只保存 `JSONObject callParams`，运行前没有统一检查：

- 必填参数和互斥参数；
- 参数类型和数组行模型；
- 规则字段/资源 ID 是否存在；
- 输出是对象、列表、分页还是文件；
- `callParams` 为 null 或配置字段拼写错误的行为。

影响：Gateway 可以展示 props，但后端仍可能在运行中得到 NPE、空结果或不明确的参数错误；AI 生成新节点时尤其容易把 `page`、`data`、`rules` 等字段混用。

**结论：不满足新原语的可预测性。** 需要以 Gateway contract 为编辑侧 schema，同时增加后端轻量参数验证/互斥规则，不能只依赖前端。

### 3.6 大数据和离线文件不是统一数据流协议

现有 `sqlQuery` 有三条路径：列表、分页列表、离线文件；`FileDataSet` 实际是一个包含 `fileContent` 的 Map 包装。`DataSetOptUtil.objectToDataList`、排序、join、stat 等多数逻辑算子会把输入物化成 List。

影响：

- 离线文件不能直接透明地进入所有逻辑算子；
- `recordMatch`、profile、compare 需要显式设置上限或先采样；
- `PageQueryResult` 不能被普通集合工具当作列表直接处理；
- 大数据分页之间没有一致性快照或游标协议。

**结论：有界批处理满足，流式/增量不满足。** 首期禁止把普通 `bizData` 宣传成流；`incrementalRead/streamConsume` 必须另设 checkpoint、backpressure、重试和提交协议。

### 3.7 日志会暴露输入且不具备审计完整性

当前 API 日志记录请求参数/请求体；DEBUG 节点日志序列化数据集，最多约 10KB 但没有字段级遮蔽；SQL debug 还可能记录原 SQL、合并参数和翻译参数；日志异步队列满时会丢失。

影响：

- `desensitize` 之后的节点并不能清除此前节点/请求日志中的原值；
- `recordMatch` 的姓名、证件号等候选字段可能落日志；
- 日志缺失不能作为质量/血缘业务事实的唯一存储；
- 仅靠 `logWrite` 不能实现不可抵赖审计。

**结论：日志输出保护基础已接入，但不满足可靠审计闭环。** API 请求、HTTP debug body、数据集样本、异常对象和 SQL 日志现在使用字段遮蔽；SQL 只记录脱敏语句和参数名，不记录参数值。异步日志队列仍可能丢弃，非结构化异常文本和已由项目自行持久化的原文不可能由 DDE 日志层回收；审计事实必须显式写项目表或审计服务。

### 3.8 事务、外部副作用和重试不是同一契约

外层默认 `commitPartial`，`rollbackOnError` 只能回滚仍在 scope 中的资源；`commit` 可以提前提交；HTTP/ES/Redis/FTP/消息等外部副作用不受数据库回滚保护。重试只对 IOException 做有限判断，并且未声明 `retrySafe` 时忽略 retryCount。

影响：

- `incrementalRead` 不能把“读取成功”和“checkpoint 已提交”隐含在一个节点内；
- `streamConsume` 必须显式定义位点提交、幂等和死信；
- `recordMatch` 这类纯计算可重试，但包含项目写入的组合流程不能整体重试；
- 项目用 `sqlWrite` 保存结果时需区分数据已写入、事务已提交和外部通知已发送。

**结论：纯计算、节点级 COW 和协议校验满足；跨资源可靠处理不满足。** `DataOptCheckpoint/DataOptRecordBatch/DataOptStreamAck/DataOptCheckpointStore` 定义了项目侧 checkpoint/ack 边界和乐观版本字段，`DataOptStreamProtocol` 只做批次/检查点匹配校验，不执行消费、提交、重试或死信；后续增量/流式阶段不能复用普通节点的默认事务语义。

## 4. 面向阶段 1～4 的适配矩阵

| 后续能力                            | 当前是否可直接承载   | 主要阻塞                                             | 解决方案与时机                                             |
| ----------------------------------- | -------------------- | ---------------------------------------------------- | ---------------------------------------------------------- |
| `check` 输入规则/标注               | 部分                 | 原地修改、规则租户、数据失败与系统错误混淆           | 阶段 1：规则解析→计算→一次发布；增加规则租户查询和结果模式 |
| `desensitize` 策略输入              | 部分                 | 固定节点参数、失败时可能部分修改、日志原值           | 阶段 1：策略数据集、copy-on-write、统一日志遮蔽            |
| `query/update` 对象 CRUD            | 部分                 | 数组输出最后一条、级联默认、主键回填、参数无静态校验 | 阶段 1：输入顶层形态、relations/深度互斥、后端校验         |
| `sqlQuery/sqlWrite` 页批/JDBC batch | 可以有界承载         | 没有统一上限/取消，offset 不是游标，批次契约分散     | 阶段 1：固定三种模式和限制；不要引入统一 envelope          |
| `compare/stat/map/toTree` 增强      | 可以承载有界数据     | 全量内存、无 descriptor、结果度量弱                  | 阶段 1：输入/输出上限、摘要字段、旁路 metrics 设计         |
| `schemaInspect`                     | 可以承载有界输出     | 需要数据库方言结构访问、资源授权、截断说明           | 阶段 2：资源适配器 + descriptor/metrics                    |
| `sqlAnalyze`                        | 可以承载纯计算       | 需要 parser 限制、不可解析警告、版本关联             | 阶段 2：无数据库副作用、固定 parser 版本                   |
| `recordMatch`                       | 只能在严格上限下承载 | 候选爆炸、算法版本、敏感值、取消                     | 阶段 2：阻断/候选上限、copy-on-write、metrics              |
| `dataProfile`                       | 当前可组合但不完整   | 字段摘要/分位数/采样没有稳定模型                     | 阶段 1 `stat(profile)`；必要时阶段 4 独立节点              |
| `graphTraverse`                     | 只能树/森林          | 任意图、环、路径上限和拓扑结果缺失                   | 阶段 1 先增强 `toTree`；阶段 4 通过门禁再新增              |
| `incrementalRead`                   | 不可直接承载可靠增量 | checkpoint、游标一致性、提交/重试                    | 阶段 4，先定义项目 checkpoint 协议                         |
| `streamConsume`                     | 不可直接承载         | 当前没有消息消费注册、位点/背压/死信协议             | 阶段 4 独立接入工程                                        |
| `policyEvaluate`                    | 可做简单条件         | obligations、版本、审计和敏感处理缺失                | 先 `query/check/filter/branch` 组合，按实际场景立项        |

## 5. 建议的兼容解决方案

### 5.1 保持现有外部契约，增加旁路运行信息

不把所有节点数据改成 envelope。建议在 `BizModel` 中增加可选的内部 descriptor Map（名称待实现时确定），概念上包含：

```text
DatasetDescriptor
  nodeId
  shape: scalar | row | list | page | file
  materialization: memory | file | stream-reserved
  inputCount / outputCount / warningCount / truncated
  schemaHint / sourceRef / sensitive
```

`getDataSet(nodeId)` 仍返回原始对象；descriptor 只供引擎、日志、调试和新算子读取。旧节点不写 descriptor 时按未知/兼容默认处理。

### 5.2 增加内部 NodeOutcome，不替换 ResponseData

建议保留：

```text
runOpt(...) -> ResponseData                 // 现有分支/错误兼容视图
engine metrics -> NodeOutcome               // 新的内部度量和诊断视图
```

`NodeOutcome` 最少包含 successCount、errorCount、warningCount、inputCount、outputCount、truncated、diagnostics、algorithmVersion 和 statusClass。`ResponseData` 仍决定 `DataOptResult` 是否累计错误；数据质量失败默认不应伪装成系统错误。

### 5.3 为 `DataOptContext` 增加可选限额/关联字段

建议新增一个向后兼容的执行限制对象，而不是在每个新节点重复参数：

```text
runId / parentRunId
deadline
cancellation
maxInputRows / maxOutputRows / maxBytes / maxCandidates
samplingPolicy
redactionPolicy
```

初始默认值保持当前行为；阶段 1/2 的新节点必须显式读取并执行限制；阶段 4 的增量/流式节点再定义 checkpoint/ack。

### 5.4 原子发布和敏感数据策略

- 纯计算节点：局部结果全部计算成功后再 `putDataSet`；
- 原地节点：先复制/记录变更，再一次性应用；失败不发布；
- 大结果：先写受控临时文件，数据集只保存文件引用；
- 日志：统一根据 descriptor/redaction policy 决定是否写样本；SQL 参数默认不记录；
- `results`/debug：增加敏感路径提示，但不承诺物理内存擦除；
- 项目审计：使用 `sqlWrite/http/logWrite` 显式持久化，不依赖异步 DDE 日志。

### 5.5 后端参数校验与 Gateway contract 双门禁

Gateway contract 负责编辑体验和 AI fixture；后端在 `runOpt` 入口仍需检查：

- 必填、互斥、类型、上限、资源引用；
- 输出模式和 PageQueryResult/文件模式互斥；
- 规则字段、算法版本和数据形态；
- `callParams == null` 的安全默认。

manifest 只负责发现名称/契约漂移，不能替代运行时安全校验。

## 6. 阶段 0 的实际范围

阶段 0 本身不应提前改造所有运行模型；它需要完成两件事：

1. **把上述不足变成已记录、可追踪的架构约束**，作为阶段 1 的输入；
2. **建立可复核的算子清单基线**，持续发现后端、Gateway、fixture 和 AI prompt 漂移。

本阶段的 manifest 必须至少记录：

- 82 个后端具体注册、7 个控制类型及注册来源；
- Gateway contract 的后端 `nodeType`、`componentType`、文件和控制别名；
- fixture 是否存在；
- AI prompt 是否存在及 `returnData` 描述；
- 后端/Gateway/fixture/prompt 的差异集合；
- 可重复生成的计数，不写生成时间和机器绝对路径。

当前预期基线（以代码生成结果为准）：

```text
backend concrete types : 82
control types          : 7
backend runtime types  : 89
gateway contract files : 90（jumpCycle 有两个控制契约）
gateway unique types   : 89
fixtures               : 89
prompt descriptors     : 89
backend missing prompt : none
backend missing gateway: none
backend missing fixture: none
```

`flowQuery`、`flowStats`、`viewFlow` 已按后端实际参数和租户约束补齐 Gateway contract、fixture、AI 描述及 manifest；没有新增后端算子，也没有改变流程实例租户守卫。

## 7. 阶段 0 之后的进入条件

只有以下条件满足，才进入阶段 1 的代码契约修复：

- manifest 能在干净工作区重复生成，且默认检查能在漂移时非零退出；
- 后端和前端的控制别名（`end→results`、`loop-*→cycle/finishCycle/jumpCycle`）已显式记录；
- 本文列出的“不满足”项有负责人/阶段/测试入口，而不是只写在评审意见中；
- descriptor/NodeOutcome、限额/COW/脱敏和 checkpoint/ack 基础有真实测试入口；
- 阶段 1 先实现 `check/desensitize/query/update/sqlQuery/sqlWrite` 的节点级输入校验、资源超时和业务度量填充；
- 不以 manifest 通过为由宣称数据模型已经支持流式、增量或审计闭环。

## 8. 参考代码位置

- `locode-platform-adaptor/src/main/java/net/locode/platform/dde/model/BizModel.java`
- `locode-platform-adaptor/src/main/java/net/locode/platform/dde/model/DataOptResult.java`
- `locode-platform-adaptor/src/main/java/net/locode/platform/dde/model/DataOptContext.java`
- `locode-platform-adaptor/src/main/java/net/locode/platform/dde/model/OptNode.java`
- `locode-platform-core/src/main/java/net/locode/platform/dde/engine/impl/BizOptFlowImpl.java`
- `locode-platform-core/src/main/java/net/locode/platform/dde/utils/OptNodeParamUtil.java`
- `locode-platform-core/src/main/java/net/locode/platform/dde/utils/DataSetOptUtil.java`
- `locode-platform-core/src/main/java/net/locode/platform/dde/engine/impl/RunOptApiImpl.java`
- `locode-platform-core/src/main/java/net/locode/platform/dde/service/impl/CallApiLogManagerImpl.java`
- `locode-www/packages/schema/contracts/gateway/nodes/index.ts`

## 9. 已建立的可复核基线

### 9.1 机器可读 manifest

- 生成文件：`document/dde/improve/dde-operator-manifest.json`；
- 生成/检查脚本：`locode-www/scripts/check-dde-operator-manifest.mjs`；
- 生成命令：`pnpm dde:operators:manifest`；
- 漂移检查：`pnpm dde:operators:check`。

脚本会解析后端五个注册器、`ConstantValue` 控制常量、Gateway 实际
`gatewayNodeContracts` 数组、fixture JSON 和 AI prompt JSON。它同时校验：

- 后端重复注册；
- Gateway contract 文件是否进入实际导出数组；
- Gateway 导出是否缺少 contract 文件；
- fixture 是否为合法 JSON，且包含对应节点描述和 `callParams`；
- prompt descriptor 是否包含 boolean `returnData` 和 string `describe`；
- 后端、Gateway、fixture、prompt 的未知项和缺失项。

manifest 不写时间戳和绝对路径。在任一源文件变化但未重新生成 manifest 时，检查命令以非零退出。

### 9.2 最小执行契约测试

新增 `BizModelExecutionContractTest`，锁住后续增强不能破坏的事实：

1. 尚未执行节点时 `__last_return` 为空，`__last_error` 暴露成功响应；
2. 节点数据集和 ResponseData 分离，错误响应不会替换节点数据；
3. 后续成功响应只更新 `__last_return`，不会清除已有 `__last_error`/错误累计；
4. HTTP 200 响应按当前 `DataOptResult` 语义视为非错误；
5. 调用栈数据和业务数据集通过双下划线键分离，非内部前缀写入会失败。

`DataOptContextTransactionPolicyTest` 同时锁住 `exitWhenError` 默认开启、显式关闭可继续执行，以及
`commitPartial/rollbackOnError` 的默认和未知策略回退事实。

`DataSetDebugStringContractTest` 锁住大列表调试输出不超过 10 KiB 的采样上限；`SensitiveDataRedactorTest` 锁住字段、Bean、URL 查询值、SQL 字符串字面量和参数名输出策略。

已有测试继续覆盖事务默认策略、retrySafe、branch、loop、return、module call、exception 和基础数据流。本轮新增/扩展 `BizModelExecutionContractTest`、`DataOptExecutionContractTest`、`DatasetSchemaPropsSupportTest`、`SensitiveDataRedactorTest`、`DataOptStreamProtocolTest`、`CallApiLogObservabilityContractTest`，锁住 schemaProps descriptor 读取、COW 提交/回滚、deadline/取消/限额、敏感字段/URL/SQL 参数保护、checkpoint/ack 匹配，以及节点次数与数据 pieces 的分离。它们不声称底层流式消费、日志可靠投递或外部副作用可回滚已经满足。

### 9.3 当前公开差异

```text
backend missing prompt : none
backend missing gateway: none
backend missing fixture: none
```

三项差异已按“补齐现有事实”处理：后端仍是唯一执行实现，Gateway props 仅描述真实参数，fixture 使用占位值，AI 描述补充租户/分页/分组边界；未增加新的后端能力。

### 9.4 三项差异的处理建议

这三项本轮按用户明确要求补齐，处理结果如下：

| 类型        | 代码事实                                     | 阶段 0 处理                                             | 后续约束                                             |
| ----------- | -------------------------------------------- | ------------------------------------------------------- | ---------------------------------------------------- |
| `flowQuery` | 后端已注册；查询类型、分页和租户约束已有实现 | 补齐 Gateway contract、fixture、prompt，并纳入 manifest | 后端参数变化时同步更新四端并通过漂移检查             |
| `flowStats` | 后端已注册；分组字段和租户约束已有实现       | 补齐 Gateway contract、fixture、prompt，并纳入 manifest | 统计字段变化时同步更新四端并通过漂移检查             |
| `viewFlow`  | 后端已注册并执行租户流程实例守卫             | 补齐 Gateway contract、fixture、prompt，并纳入 manifest | 新视图类型先补后端返回形态/权限测试，再扩展 contract |

因此，阶段 0 的验收口径是“四端集合可机器复核，且补齐内容不改变后端执行事实”。三项补齐均不得改变当前 `BizModel`、`ResponseData` 或工作流租户守卫语义。

## 10. 本轮实现契约与边界

### 10.1 `schemaProps` 与运行期 descriptor

`OptApiInfo/OptApiDraft.schemaProps` 正是设计期 API/bizData 元数据的合适持久化入口，但它不是运行期 descriptor 本身。当前分层为：

```text
schemaProps.dde.datasets.<datasetId>  -> 设计期声明，可随 API 草稿/正式定义保存
DataOptResult.datasetDescriptors     -> 单次运行实际观察值，不进入普通 API 响应
BizModel.getDataSet(datasetId)       -> 原始业务对象，形态不变
```

建议的声明结构如下；`gatewayEditorDocument`、`dde` 和其它功能的兄弟字段在 Gateway 保存时无损合并：

```json
{
  "gatewayEditorDocument": {},
  "dde": {
    "datasets": {
      "orders": {
        "shape": "list",
        "schema": { "orderId": "string" },
        "sourceHint": { "resourceId": "project-db" },
        "schemaVersion": "v1",
        "materializationHint": "memory",
        "repeatable": true,
        "pageable": false,
        "sensitive": true,
        "sensitivePaths": ["customer.email"]
      }
    }
  }
}
```

运行时会保留声明字段并补充 actualShape、rowCount、byteSizeEstimate/revision 等实际信息。descriptor 标记整个数据集敏感时，DEBUG 样本不输出；只声明敏感路径时，路径对应字段加入遮蔽策略。

### 10.2 outcome、限额和原子发布

- `NodeOutcome` 不替代 `ResponseData`；同一节点循环执行产生多个 outcome。
- `extProps.executionLimits` 可声明 `maxInputRows/maxOutputRows/maxBytes/maxCandidates/maxNodeExecutions/timeoutMillis`；负数或缺失保持原有“不设限”行为。
- deadline/cancellation 是协作式检查：在节点和重试边界生效；长时间阻塞的驱动调用仍需要资源层 timeout。
- 每次具体节点执行进入独立 COW 工作区；成功响应且输出未超限才发布，错误响应、异常和限额失败均丢弃工作区。
- COW 只保证内存数据集发布；数据库、HTTP、消息、文件等外部副作用仍遵守各自事务/幂等契约。

### 10.3 日志计数

API 主日志的计数口径固定如下：

| 字段                                               | 口径                                                  |
| -------------------------------------------------- | ----------------------------------------------------- |
| `successPieces/errorPieces`                        | 保留既有 API 一次调用成功/失败兼容计数                |
| `nodeCount`                                        | 引擎访问的节点总次数，包含控制、return 和循环重复访问 |
| `nodeOutcomeCount`                                 | 产生结构化 `NodeOutcome` 的具体操作节点次数           |
| `nodeSuccessCount/nodeErrorCount/nodeWarningCount` | 按 outcome 分类的节点执行次数                         |
| `nodeSuccessPieces/nodeErrorPieces/warningPieces`  | 节点 ResponseData/metrics 报告的数据条数汇总          |

节点明细在现有日志级别允许时补充 statusClass、input/output pieces、warning、duration 和 retryAttempts。日志仍是可丢失的异步诊断渠道，不是 checkpoint、质量结果或审计事实的唯一存储。

### 10.4 增量与流式协议

本轮只建立独立协议边界：`DataOptStreamProtocol` 校验批次 ID/序号/记录上限，有界 `DataOptRecordBatch` 携带 next checkpoint，ACK 必须匹配 batchId、sequence、streamId、token、checkpoint sequence 和 version；项目实现 `DataOptCheckpointStore`，通过 expectedVersion 做乐观并发，并可校验 checkpoint 单调前进。NACK/ABORT 不推进 checkpoint。平台没有自动建 checkpoint 表，也没有新增 Kafka/RabbitMQ 消费节点。

### 10.5 P0 完成度和阶段 1 入口

P0 的代码基础与可复核测试已经完成；进入阶段 1 前仍需把以下内容作为具体节点验收条件，而不是继续修改通用 envelope：

1. `check/desensitize/query/update/sqlQuery/sqlWrite` 显式调用输入行/候选限额并填充真实 inputCount、truncated 和 algorithmVersion；
2. 数据库、HTTP 和文件资源把 DDE deadline 映射到底层 timeout，并验证取消后的资源释放；
3. 高风险原地节点增加“变更后失败不发布”和“输出超限不发布”的引擎级测试；
4. 项目增量/流式实现提供 checkpoint 存储、幂等、重放、背压、死信和故障恢复测试后，才能宣称可恢复消费；
5. 审计要求高于普通诊断日志时，使用项目表/审计服务并明确可靠投递，不依赖 `CallApiLog` 队列。

## 11. P0 文件与代码变更清单

以下清单覆盖本次 P0 实施涉及的全部新增和修改文件；`todolist.md` 是用户已有的独立修改，不属于本次 P0 提交。

### 11.1 基线文档、manifest 和 AI 描述

- `document/dde/improve/phase0-contract-readiness-analysis.md`：P0 事实分析、实现边界、计数口径、文件清单和阶段 1 入口条件。
- `document/dde/improve/data-governance-operators-revised-implementation-plan.md`：更新 P0 状态和阶段路线图引用。
- `document/dde/improve/dde-operator-manifest.json`：后端、控制节点、Gateway、fixture、prompt 的机器可读清单。
- `document/ai-prompt/template/optNodeList.json`：`flowQuery`、`flowStats`、`viewFlow` 的 AI 节点描述。
- `locode-www/scripts/check-dde-operator-manifest.mjs`：manifest 生成与漂移检查脚本。
- `locode-www/package.json`：`dde:operators:manifest` 和 `dde:operators:check` 命令入口。

### 11.2 后端执行模型和契约

- `locode-platform-adaptor/src/main/java/net/locode/platform/dde/engine/IOptApiInfo.java`：增加兼容的 `extProps/schemaProps` 读取入口。
- `locode-platform-adaptor/src/main/java/net/locode/platform/dde/model/BizModel.java`：数据集旁路 descriptor、COW 工作区和 JSON 类型保持。
- `locode-platform-adaptor/src/main/java/net/locode/platform/dde/model/DataOptContext.java`：runId、deadline、取消、限额、重试和脱敏策略。
- `locode-platform-adaptor/src/main/java/net/locode/platform/dde/model/DataOptResult.java`：descriptor、NodeOutcome 及聚合计数。
- `locode-platform-adaptor/src/main/java/net/locode/platform/dde/model/DatasetDescriptor.java`：设计期/运行期数据集元信息。
- `locode-platform-adaptor/src/main/java/net/locode/platform/dde/model/NodeOutcome.java`：节点状态结果旁路模型。
- `locode-platform-adaptor/src/main/java/net/locode/platform/dde/model/NodeExecutionMetrics.java`：节点输入/输出/耗时/重试度量。
- `locode-platform-adaptor/src/main/java/net/locode/platform/dde/model/DataOptExecutionLimits.java`：执行限额模型。
- `locode-platform-adaptor/src/main/java/net/locode/platform/dde/model/DataOptCancellationToken.java`：协作式取消 token。
- `locode-platform-adaptor/src/main/java/net/locode/platform/dde/model/DataOptRedactionPolicy.java`：字段和敏感路径遮蔽策略。
- `locode-platform-adaptor/src/main/java/net/locode/platform/dde/model/DataOptCheckpoint.java`：增量检查点模型。
- `locode-platform-adaptor/src/main/java/net/locode/platform/dde/model/DataOptRecordBatch.java`：有界记录批次模型。
- `locode-platform-adaptor/src/main/java/net/locode/platform/dde/model/DataOptStreamAck.java`：批次 ACK/NACK/ABORT 模型。
- `locode-platform-adaptor/src/main/java/net/locode/platform/dde/model/DataOptCheckpointStore.java`：项目侧 checkpoint 存储边界。
- `locode-platform-adaptor/src/main/java/net/locode/platform/dde/utils/DatasetSchemaPropsSupport.java`：`schemaProps.dde.datasets` 读取适配器。
- `locode-platform-adaptor/src/main/java/net/locode/platform/dde/utils/DataOptStreamProtocol.java`：批次、ACK、版本和 checkpoint 单调性校验。
- `locode-platform-adaptor/src/main/java/net/locode/platform/dde/utils/SensitiveDataRedactor.java`：JSON、文本、URL、SQL 脱敏工具。

### 11.3 后端日志、执行引擎和持久化模型

- `locode-platform-adaptor/src/main/java/net/locode/platform/dde/po/CallApiLog.java`：API 兼容计数、节点计数、outcome 计数和运行标记。
- `locode-platform-adaptor/src/main/java/net/locode/platform/dde/po/CallApiLogDetail.java`：节点状态、输入/输出、警告、耗时和重试字段。
- `locode-platform-core/src/main/java/net/locode/platform/dde/engine/impl/BizOptFlowImpl.java`：descriptor 加载、限额/取消检查、COW 发布、outcome 和明细观测。
- `locode-platform-core/src/main/java/net/locode/platform/dde/engine/impl/RunOptApiImpl.java`：运行关联、API 日志计数和异常日志保护。
- `locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/data/HttpServiceOperation.java`：HTTP debug URL/body 脱敏。
- `locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/data/QuerySqlOperation.java`：SQL 和参数名保护。
- `locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/file/SqliteImportOperation.java`：SQLite SQL 日志脱敏。
- `locode-platform-core/src/main/java/net/locode/platform/dde/utils/DataSetOptUtil.java`：数据集调试输出接入脱敏策略。

### 11.4 后端契约测试

- `locode-platform-core/src/test/java/net/locode/platform/dde/model/BizModelExecutionContractTest.java`：数据/状态分离、COW、descriptor、节点聚合计数。
- `locode-platform-core/src/test/java/net/locode/platform/dde/model/DataOptExecutionContractTest.java`：deadline、取消、节点/候选限额。
- `locode-platform-core/src/test/java/net/locode/platform/dde/model/DataOptContextTransactionPolicyTest.java`：事务错误策略兼容事实。
- `locode-platform-core/src/test/java/net/locode/platform/dde/utils/DatasetSchemaPropsSupportTest.java`：schemaProps 声明读取。
- `locode-platform-core/src/test/java/net/locode/platform/dde/utils/DataOptStreamProtocolTest.java`：批次、ACK、版本和 checkpoint 校验。
- `locode-platform-core/src/test/java/net/locode/platform/dde/utils/SensitiveDataRedactorTest.java`：字段、Bean、URL、SQL 和文本脱敏。
- `locode-platform-core/src/test/java/net/locode/platform/dde/utils/DataSetDebugStringContractTest.java`：调试采样上限。
- `locode-platform-core/src/test/java/net/locode/platform/dde/po/CallApiLogObservabilityContractTest.java`：API/节点计数和明细字段序列化。

### 11.5 Gateway 与 Locode 保存链路

- `locode-www/packages/editor-plugins/gateway/src/types.ts`：增加 `flow-script/flow-query/flow-stats/view-flow` 节点类型。
- `locode-www/packages/editor-plugins/gateway/src/backend-flow.ts`：`schemaProps` 无损合并。
- `locode-www/packages/editor-plugins/gateway/src/backend-flow.test.ts`：Gateway 文档和旁路字段往返测试。
- `locode-www/packages/schema/contracts/gateway/shared.ts`：增加 `Gateway.FlowView` 共享组件类型。
- `locode-www/packages/schema/contracts/gateway/nodes/index.ts`：注册流程节点 contracts。
- `locode-www/packages/schema/contracts/gateway/nodes/flow-view.ts`：`viewFlow` contract。
- `locode-www/packages/schema/contracts/gateway/fixtures/nodeCallParams/viewFlow.json`：`viewFlow` fixture。
- `locode-www/apps/locode-shell/src/locode/backend-vfs.ts`：PUT 草稿时保留已有 schemaProps。
- `locode-www/apps/locode-shell/src/locode/synced-vfs.ts`：同步草稿时合并远端 schemaProps。
