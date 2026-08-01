# 阶段 0：数据模型与执行契约适配性分析

> 日期：2026-08-01
> 范围：`BizModel`、`DataOptResult`、`DataOptContext`、`OptNode`、`DataOptStep`、`BizOptFlowImpl`、日志和资源访问
> 结论：**当前契约可以支持有界、物化、项目自持久化的首期增强，但不能直接支持无限流式、可恢复增量和严格安全审计场景。**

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

**结论：部分满足。** 首期有界原语可以把摘要作为同节点的第二个普通数据集或结果对象，但长期必须增加不改变业务数据形态的旁路 descriptor。

### 3.2 `BizModel` 是可变引用模型，没有原子发布机制

当前 `putDataSet` 直接写 Map；`append/desensitize/assignment/check` 等操作可能原地修改对象。某些算子先修改目标再遇到异常，流程仍可能持有部分结果或同一对象的别名。

影响：

- `check(errorPolicy=stop)` 不能保证错误时目标完全未标注；
- `desensitize` 不能保证失败关闭；
- `recordMatch` 候选达到上限时可能留下部分候选；
- 重试时同一输入对象可能已经被第一次执行改变；
- 循环节点同一个 nodeId 的数据集会被覆盖，无法表示每轮输出历史。

**结论：不满足严格原子输出。** 现有模型仍可承载只计算后一次 `putDataSet` 的纯函数节点，但必须把“计算→校验→发布”作为新算子的硬约束，并为高风险原地节点增加 copy-on-write/临时结果 API。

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

**结论：基本编排满足，解释性和批处理度量不满足。** 不应替换现有 ResponseData，而应增加内部 `NodeExecutionMetrics/NodeOutcome` 旁路记录，并保持 ResponseData 作为 branch/错误兼容视图。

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

**结论：不满足受控分析算子。** 阶段 1 可先在新节点参数中做硬上限，阶段 0 同时设计可选的 `DataOptExecutionLimits` 和运行关联字段，默认值保持现有行为。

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

**结论：不满足敏感数据闭环。** 阶段 1 需要统一 debug redaction 和 SQL 参数策略；项目审计事实必须显式写项目表或审计服务。

### 3.8 事务、外部副作用和重试不是同一契约

外层默认 `commitPartial`，`rollbackOnError` 只能回滚仍在 scope 中的资源；`commit` 可以提前提交；HTTP/ES/Redis/FTP/消息等外部副作用不受数据库回滚保护。重试只对 IOException 做有限判断，并且未声明 `retrySafe` 时忽略 retryCount。

影响：

- `incrementalRead` 不能把“读取成功”和“checkpoint 已提交”隐含在一个节点内；
- `streamConsume` 必须显式定义位点提交、幂等和死信；
- `recordMatch` 这类纯计算可重试，但包含项目写入的组合流程不能整体重试；
- 项目用 `sqlWrite` 保存结果时需区分数据已写入、事务已提交和外部通知已发送。

**结论：纯计算和项目显式持久化满足；跨资源可靠处理不满足。** 后续增量/流式阶段不能复用普通节点的默认事务语义。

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
gateway contracts      : 89（jumpCycle 有两个控制契约）
gateway unique types   : 88
fixtures               : 88
prompt descriptors     : 86
backend missing prompt : flowQuery, flowStats, viewFlow
backend missing gateway: viewFlow
```

`viewFlow` 不是后端缺失，而是 Gateway/fixture/prompt 尚未完整进入同一基线；该差异应在阶段 0 公开，不应通过伪造别名隐藏。

## 7. 阶段 0 之后的进入条件

只有以下条件满足，才进入阶段 1 的代码契约修复：

- manifest 能在干净工作区重复生成，且默认检查能在漂移时非零退出；
- 后端和前端的控制别名（`end→results`、`loop-*→cycle/finishCycle/jumpCycle`）已显式记录；
- 本文列出的“不满足”项有负责人/阶段/测试入口，而不是只写在评审意见中；
- 阶段 1 先实现 `check/desensitize/query/update/sqlQuery/sqlWrite` 的契约修复，再考虑 descriptor/NodeOutcome 的最小落点；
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

新增 `BizModelExecutionContractTest`，锁住后续增强不能破坏的四项事实：

1. 节点数据集和 ResponseData 分离；
2. 错误响应不会替换节点数据；
3. 后续成功响应只更新 `__last_return`，不会清除已有 `__last_error`/错误累计；
4. 内部调用栈键必须使用双下划线前缀。

已有测试继续覆盖事务默认策略、retrySafe、branch、loop、return、module call、exception 和基础数据流。日志敏感值遮蔽、执行限额/取消和原子发布尚不是已满足契约，不能写成通过测试；它们作为阶段 1 的明确增强项保留。

### 9.3 当前公开差异

```text
backend missing prompt : flowQuery, flowStats, viewFlow
backend missing gateway: viewFlow
backend missing fixture: viewFlow
```

`flowQuery/flowStats` 已有 Gateway contract 和 fixture，只缺 AI prompt 描述；`viewFlow` 需要先决定是否继续作为后端内部能力，还是补齐 Gateway/fixture/prompt。阶段 0 记录差异而不擅自扩大 AI 可用节点集合。
