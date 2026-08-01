# 面向数据治理工具研发的 DDE 能力提升方案（第三步）

> 状态：P0 基线已实施；运行时精简正在执行，阶段 1 节点增强待实施
> 日期：2026-08-01
> 适用范围：DDE 后端、Gateway 算子契约、AI 节点描述和示例流程
> 与既有方案的关系：保留“平台不内置治理领域模型”的边界，但不直接采用原方案的 12+5 节点清单。

## 1. 目标和非目标

### 1.1 目标

让开发者可以用 Locode 研发以下项目型工具：

- 元数据目录、结构盘点和数据库迁移评估；
- 数据质量规则、质量结果、问题台账和整改流程；
- 数据标准、码值转换和跨系统对账；
- SQL/API 血缘和影响分析；
- 主数据候选匹配、人工确认和项目自定义合并；
- 分类、脱敏、数据交换和审计页面。

这些工具的表结构、规则版本、运行批次、问题单、血缘边、匹配确认和策略全部由项目数据库/项目服务保存。DDE 只提供可组合的计算、访问、流程和文件原语。

### 1.2 非目标

- 不在 `locode-platform-core` 增加 `DataAsset/DataQualityIssue/MasterRecord` 等治理 PO；
- 不在平台库自动保存项目治理业务数据；
- 不为每个治理术语注册一个 CRUD 节点；
- 不改变 `BizModel` 数据集、`ResponseData` 状态、`DataOptResult`、`__last_return/__last_error` 和 `branch` 的核心语义；
- 不把脚本节点变成不受限的任意代码执行平台；
- 不在首期同时交付分页批处理、增量游标和 Kafka/RabbitMQ 流消费。

### 1.3 后续修改的性能优先约束（高于本文件其他实现建议）

本节是后续所有算子、资源适配器、Gateway 契约和示例流程修改的强制约束。它来自
《P0 运行时精简与性能优先实施方案》和 P0 收尾复核；如果本文件其他章节、旧分析或
后续需求与本节冲突，以本节为准，冲突方案必须舍弃或重新评审。

#### 运行时和模型约束

- 同步 API 的延迟、CPU 和内存占用是第一目标；新增能力不得把全量复制、额外遍历或
  额外序列化放入正常热路径。
- 绝对禁止通用 Copy-on-Write、全量数据快照、深拷贝 JSON、隐藏回滚副本和引擎级
  回滚工作区。失败不发布必须由具体算子“先校验、后应用”或“局部输出完成后一次
  `putDataSet`”实现。
- 不恢复 `NodeOutcome`、`NodeExecutionMetrics`、运行期 `DatasetDescriptor`，不保存
  按节点/循环增长的 outcome、descriptor 或 trace 集合。`BizOperation.runOpt` 继续返回
  `ResponseData`，诊断信息不得写入 `ResponseData.data`、业务数据集、
  `__last_return` 或 `__last_error`。
- 运行统计只使用 `DataOptContext` 的 primitive 当前节点字段和已有有界
  `CallApiLogDetail`；`inputCount`、`truncated`、`algorithmVersion` 必须有明确口径，
  不以增加重量级结果对象解决统计问题。

#### JSON 和数据处理约束

- 普通执行不得为了 metrics、行数/形态推断、日志、descriptor 或未启用的 `maxBytes`
  序列化完整数据。集合大小、数组长度和原生类型信息优先使用 O(1) 判断。
- 只有 API 最终协议、算子本身的 JSON 业务语义、外部协议发送 JSON，或显式启用
  `maxBytes` 时才允许序列化。同一对象为同一目的最多序列化一次，字节结果必须复用，
  优先使用可在超限时停止的 writer。
- DEBUG 日志必须先取有界样本，再脱敏和序列化；二进制、文件流、凭据和完整敏感数据集
  不进入日志。不能以“先完整序列化再截断”替代采样。
- 硬限额超出应失败并保持既有错误语义；`truncated=true` 只表示业务明确返回部分结果，
  不能用来掩盖 `maxInputRows`、`maxOutputRows`、`maxCandidates` 或 `maxBytes` 失败。

#### 资源、审计和流式能力约束

- DDE `deadline` 必须在 HTTP、JDBC、文件/FTP 等实际阻塞调用前与节点/资源 timeout
  取最小值；只能协作式检查的本地文件或驱动必须明确限制，不能虚假宣称强制中断。
- `CallApiLog/CallApiLogDetail` 是有界、可丢失的异步诊断日志，不是高可靠审计。需要
  不可丢失业务事实时，必须写项目表或项目审计服务并定义幂等、事务、失败和补偿语义。
  不得为提高审计可靠性把日志队列改成同步无限队列。
- 当前不恢复 checkpoint/record-batch/ack 公共模型，不建立平台 checkpoint 表，不实现
  Kafka/RabbitMQ 消费器、通用重放、背压和死信。真实增量/流式需求须在独立项目立项后
  由项目表/服务负责位点、幂等和恢复协议。

#### 性能验收门禁

后续每次变更都必须在同一 JVM/机器上与已通过的 P0 基线比较：单节点同步 API P95
增幅原则上不超过 5%，10K/100K 循环和 1000 节点流程保持现有阈值，100 并发无线程或
上下文泄漏，日志明细和临时内存不随执行次数线性增长。未通过性能门禁时先删减设计，
不得用缓存副本、异步堆积或额外 JSON 计算掩盖回退。

## 2. 新方案的核心决策

### 2.1 节点数量控制

首期只新增三个通用原语：

```text
schemaInspect    任意数据源结构探查
sqlAnalyze       SQL 语义/引用分析
recordMatch      可解释的相似记录候选匹配
```

下列能力先通过现有节点和契约增强完成：

```text
质量剖析       stat（profile 模式，必要时再拆 dataProfile）
对账           compare + intersect/minus/union/join
标准化         map（受限 normalize 函数和规则输入）
码值映射       query/sqlQuery + join + map + check
分类           check（labels 模式）+ map/filter
schemaCompare  schemaInspect + compare
树/层级        toTree/sortAsTree/cycle
异常检测       stat/interLine/map/filter/check
记录合并       recordMatch + 页面/工作流 + assignment/map + sqlWrite/update
策略求值       query + check/filter/branch（后置评估独立 policy 节点）
```

只有在两个以上非治理场景证明组合无法满足性能、解释性或安全边界时，才拆出新节点。`incrementalRead` 和 `streamConsume` 是后续可选项，不计入首期承诺。

### 2.2 所有节点遵守的契约

| 维度   | 规则                                                                                                                    |
| ------ | ----------------------------------------------------------------------------------------------------------------------- |
| 数据   | 业务数据仍由 `bizModel.putDataSet(nodeId, data)` 输出；节点不默认包统一 `OperationResult`                               |
| 状态   | `runOpt` 返回 `ResponseData`；成功数/错误数/错误消息进入 `DataOptResult`，可被 `__last_return/__last_error/branch` 观察 |
| 规则   | 支持少量内联规则、上游数据集规则、项目数据库查询结果；平台规则只是可选来源                                              |
| 租户   | `topUnit` 只从 `DataOptContext`/API 信息取得；资源、数据范围和工作流租户守卫继续生效                                    |
| 大数据 | 明确页批、JDBC batch、离线文件三种边界；所有节点有行数/候选数/输出大小上限                                              |
| 错误   | 区分业务不通过（数据结果）和系统执行错误（ResponseData 错误/异常）；输出可解释明细但不泄露敏感原值                      |
| 日志   | 遵守 API/节点日志级别；数据集调试输出必须经过统一采样和敏感字段策略；凭据、规则原值和 SQL 参数不写普通日志              |
| 持久化 | 新算子无治理领域状态；项目使用 `query/sqlWrite/update/http` 显式写自己的表或服务                                        |
| 资源   | 凭据、密钥、文件和数据库只通过资源引用；fixture 只能使用占位符                                                          |

## 3. 分阶段路线图

| 阶段          | 交付重点                                                                                           | 新增节点 | 退出门槛                                              |
| ------------- | -------------------------------------------------------------------------------------------------- | -------: | ----------------------------------------------------- |
| 0. 基线固化   | manifest、契约测试、结果/日志/权限基线                                                             |        0 | 后端、模板、Gateway、fixture 的名称集合可自动比对     |
| 1. 基础契约   | 修复六个高频节点并增强 `compare/stat/map/toTree`                                                   |        0 | 质量、对账、标准化三个 Demo 不需治理专用节点          |
| 2. 三个原语   | `schemaInspect/sqlAnalyze/recordMatch`                                                             |        3 | 三个原语均无治理 PO、有限资源、可写任意项目表         |
| 3. 组合产品化 | 提供目录、质量、标准、匹配、血缘示例流程和项目表模板（模板而非平台协议）                           |        0 | 至少两个非治理场景复用每个原语；AI 生成流程节点数可控 |
| 4. 可选扩展   | 评估 `dataProfile` 独立节点、`incrementalRead`、`graphTraverse`、`policyEvaluate`、`streamConsume` |      0-5 | 只有通过实际性能/语义门禁才立项                       |

阶段不是按原方案日期硬切，而是按退出门槛推进；任一阶段失败，先修复基础契约，不提前增加节点。

## 4. 阶段 0：建立可复核基线

阶段 0 的数据模型和执行契约适配性结论见《阶段 0：数据模型与执行契约适配性分析》：
现有 `BizModel`/`ResponseData` 分离继续作为外部兼容契约。历史 P0 提案曾讨论旁路
descriptor、NodeOutcome、节点级原子发布和 checkpoint/ack 协议基础；经性能复核，这些
重量级运行期模型、通用快照和预留协议均不属于当前实现约束，后续不得恢复。精简边界以
《P0 运行时精简与性能优先实施方案》和本节为准；阶段 1 仍需逐节点执行输入限额、底层
timeout 和真实业务度量，但不以新增通用 envelope 或历史对象完成。

### 4.1 算子 manifest

新增一个生成/校验脚本（建议放在 `document/dde/improve` 或后端构建脚本中），从以下来源提取集合：

1. 五个后端 `*OperationRegister` 的 `registerOperation` 字符串；
2. `BizOptFlowImpl` 的控制类型；
3. `packages/schema/contracts/gateway/nodes` 的 `nodeType`；
4. `packages/schema/contracts/gateway/fixtures/nodeCallParams` 文件名；
5. `document/ai-prompt/template/optNodeList.json` 键。

输出版本化 manifest，逐项标记 `concrete/control/backend/gateway/fixture/prompt`，让“85/82/86”不再依靠人工记忆。

已提供可重复执行的脚本和 npm 命令：

```bash
cd locode-www
pnpm dde:operators:manifest   # 根据当前源码重写 manifest
pnpm dde:operators:check      # 发现源码与已提交 manifest 漂移时以非零退出
```

生成文件为 `document/dde/improve/dde-operator-manifest.json`，实现位于
`locode-www/scripts/check-dde-operator-manifest.mjs`。脚本不写生成时间和机器绝对路径，控制节点与 Gateway 别名（`end→results`、`loop-*→cycle/finishCycle/jumpCycle`）会被显式记录。

### 4.2 核心契约测试

在 `locode-platform-core/src/test/java/net/locode/platform/dde/model` 和
`locode-platform-core/src/test/java/net/locode/platform/dde/engine/impl` 增加/整理以下测试组：

- 数据集与状态分离：节点数据集不被 `ResponseData` 字段替代；
- `__last_return`、`__last_error`、无错误时的成功响应和 branch expression；
- `exitWhenError`、`isExceptionAsError`、`commitPartial/rollbackOnError`；
- 节点计数、错误计数、API 总日志计数的关系；
- 重试：无 `retrySafe` 的副作用节点不重试，活跃资源存在时停止重试；
- 调试采样上限和敏感字段不出日志。

在 Gateway 侧保留已有 `static-validation.test.ts`，新增 manifest 与 contract/fixture 对齐检查。

### 4.3 阶段 0 验收

- 后端 82 个具体注册、7 个控制类型，89 个运行类型与 Gateway/fixture/prompt 集合可机器复核；
- 新增节点未出现治理领域名词或平台 PO 依赖；
- 任一节点状态都能通过 `__last_return/__last_error` 和分支测试观测；
- `git diff --check`、JSON 解析和最小后端测试通过。

当前 P0 的详细实现、计数口径、`schemaProps.dde.datasets` 结构和阶段 1 前置条件见《阶段 0：数据模型与执行契约适配性分析》第 10 节。

## 5. 阶段 1：基础契约与高频算子增强

阶段 1 不注册新算子，按以下顺序实施。

### 5.1 `check`：规则输入、租户和输出模式

#### 目标契约

保留现有 `checkRules`/元数据规则能力，同时增加中性规则来源：

```json
{
  "targetData": { "__type__": "leftValue", "value": "inputNode" },
  "platformRules": [
    { "checkField": "email", "ruleId": "RULE_EMAIL", "params": {} }
  ],
  "metadataTableIds": ["table-id"],
  "rules": { "__type__": "variable", "value": "projectRules" },
  "resultMode": "annotated",
  "resultFieldName": "__check_rule_result",
  "msgFieldName": "__check_rule_result_msg",
  "errorPolicy": "stop"
}
```

`resultMode` 明确区分：

- `annotated`：输出与输入同形并追加布尔/消息/可选标签字段；
- `errors`：输出失败明细数组，作为显式兼容模式，不与标注模式混用。

#### 实施任务

1. 在 `DataCheckRuleManager` 增加带 `currentTopUnit` 的执行查询：普通租户只能读本租户和 system，system 只读 system；
2. 将平台规则、元数据列规则和输入规则转换为内部 `CheckRuleSpec`，校验字段、重复 key、公式和参数；
3. 先计算所有行，再统一应用标注；`stop` 不发布部分结果，`markFailed` 只写安全错误消息；
4. `appendResult/appendMsg` 旧参数映射到 `resultMode`，明确默认值并更新 Gateway fixture；
5. 规则异常、业务不通过和无效配置分别计入 ResponseData/结果明细；
6. 规则错误消息不能插入原始敏感值。

#### 验收

- 跨租户 ruleId 不能执行；system 规则可被普通租户执行但不可改；
- 输入对象、数组、空集合和缺字段都有确定输出；
- `filter(checkNode.__check_rule_result == true/false)` 可直接编排；
- stop 发生时目标数据没有部分写入；
- errors 模式与现有失败明细用例兼容并有迁移说明。

### 5.2 `desensitize`：策略数据集和失败关闭

#### 实施任务

1. 保留 `targetData` leftValue，增加 `policies` 数据集；`desensitizeFields` 作为兼容输入；
2. 规则先解析和校验，未知规则、无效参数和策略冲突在计算阶段失败；
3. 计算阶段不修改目标，应用阶段一次性覆盖；单行缺失字段跳过并统计；
4. 第一阶段只实现现有固定规则和 `mask/partial` 等不需要密钥的方式；hash/tokenize/encrypt 另做密钥资源设计；
5. 在调试日志、异常和 `results` 路径增加敏感数据检查/文档提示；
6. 不能承诺 JVM 内存物理擦除，只承诺节点不再主动发布原始目标数据。

#### 验收

- `policies` 可来自 `query/sqlQuery/http/file` 的项目数据集；
- 未知规则不会产生部分脱敏输出；
- 对象、列表、空值和嵌套字段的行为固定；
- debug/info 日志不出现策略字段原值和密钥。

### 5.3 `query` 和 `update`：元数据对象边界

#### `query`

- `get` 返回对象或 null；`list` 返回列表，显式 `isReturnPageInfo=true` 时才返回 `{objList,pageDesc}`；
- `isPaging`、`pageNo/pageSize/sort/order` 从专用参数读取，逐步淘汰从 `queryParams` 隐式读取；
- `withChildrenDeep` 和 `relations` 二选一，list 禁止级联；
- 删除节点内置脱敏，改由显式 `desensitize` 编排；删除前补资源只读/数据范围门禁；
- `isAppendRequestParams` 只保留 get 便捷模式。

#### `update`

- `withChildrenDeep` 默认 0；精确 `relations` 路径待实现前不能在 Gateway 暴露为已支持；
- 处理对象数组时只在全部处理完成后一次 `putDataSet(nodeId, originalData)`；
- 根对象和子对象的数据库生成主键写回 `MetaColumn.propertyName`；
- 无当前用户时 extParams 使用空 Map；
- `updateWithVersion` 使用数据库 `where pk and version` 条件更新，0 行返回 VERSION_CONFLICT；
- 任一级联失败按 DDE 事务策略处理，节点数据集不混入错误对象。

### 5.4 `sqlQuery` 和 `sqlWrite`：明确批处理而非统一 envelope

#### `sqlQuery`

第一阶段只固定已有三种模式：

1. page batch：`isPaging/pageNo/pageSize`，返回当前列表或 PageQueryResult；
2. first row：`firstRowAsObject`，与分页和离线互斥；
3. offline stream：`offlineFile/offlineFileFormat`，返回文件信息。

增加 `limit/fetchSize/timeout` 前先验证数据库方言和连接池支持。必须要求稳定排序或由调用方提供游标 SQL，不能把 offset 分页宣传为一致性快照。

#### `sqlWrite`

- 保留 `insert/update/merge/insertIgnore`、`saveAsWhole` 和现有 1000 行内部批次；
- 明确批量模式失败是流程错误/回滚候选，逐行模式才产生行结果字段；
- 统一生成主键回填和原输入形态；
- `resultTag/resultMsgTag` 命名和默认值写入契约；
- 只有在真实吞吐测试后才把固定 1000 抽成 `batchSize`，并限制上限；
- SQL 值全部命名参数，字段只来自 MetaTable/fieldMap 白名单。

### 5.5 现有逻辑增强

| 节点                | 增强内容                                                                                                       | 替代的新节点                      |
| ------------------- | -------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| `compare`           | 支持单对象兼容模式和集合 `keyFields/compareFields/tolerance/maxDetails`，输出 summary/missing/extra/changed    | `datasetCompare`、`schemaCompare` |
| `stat`              | 增加可选 `profile` 计算：count/null/blank/distinct/min/max/mean/quantile/length/value sample；仍输出普通数据集 | 首期 `dataProfile`                |
| `map`               | 增加受限 normalize 函数和规则数据集，记录转换失败字段                                                          | `valueNormalize`                  |
| `toTree/sortAsTree` | 固定父子 key、深度/环警告和最大节点数；先支持森林/层级                                                         | 首期 `graphTraverse`              |
| `filter`            | 只增强错误消息和上限，不改变 AND 语义                                                                          | `policyEvaluate` 的简单条件部分   |

## 6. 阶段 2：三个新通用原语

### 6.1 后端代码落点

建议保持现有包结构：

```text
locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/
  analysis/SchemaInspectOperation.java
  analysis/SqlAnalyzeOperation.java
  logic/RecordMatchOperation.java
```

若需要跨算子复用纯算法，放在中性的 `dde/engine/bizopt/analysis` 或 `.../logic` service，不引入 governance 包和治理 PO。资源访问沿用 `MetaDataCache`、`DataService`、连接池和现有租户/数据范围接口。

### 6.2 `schemaInspect`

输入/输出和边界以第二步文档为准。实现拆成：

1. 资源解析和访问授权；
2. 方言适配器（先覆盖项目实际使用的两种数据库）；
3. 结构行模型（source/object/column/index/constraint/relation）；
4. 过滤、分页、最大对象数和离线输出；
5. 不可访问对象/字段的安全错误明细。

测试：空库、大小写/方言、复合主键、外键、索引、视图、权限撤销、对象上限、离线输出。

### 6.3 `sqlAnalyze`

实现拆成：

1. SQL 文本大小和敏感值预处理；
2. 方言/版本选择；
3. statement/source/target/column/alias/condition/aggregate 结构化输出；
4. CTE、子查询、insert-select、update-from、merge 的重点用例；
5. 解析失败位置、警告和不可确定字段；
6. 纯计算，不开启数据库连接。

测试必须验证“宁可不可解析，也不伪造血缘”，并在日志中不输出完整 SQL 参数。

### 6.4 `recordMatch`

实现拆成：

1. 数据集形态检查和稳定标识提取；
2. 阻断候选生成并限制每个左记录候选数；
3. 精确/归一化/字符串相似度比较；
4. 字段分、权重、总分和阈值；
5. 命中、拒绝、缺字段、截断原因；
6. 同集去重模式；
7. 不写项目表、不生成黄金记录。

测试：客户匹配与普通名单碰撞两个非治理场景；候选爆炸、空字段、中文/英文、算法版本、阈值边界和敏感值日志。

## 7. 阶段 3：组合模板和示例项目

不把项目表变成平台协议，只提供可复制的示例：

### 7.1 目录 Demo

```text
schemaInspect → map → sqlWrite(dg_asset_example) → query/page
```

### 7.2 质量 Demo

```text
query(project_rules) + sqlQuery(page)
  → check(annotated) → filter → stat(profile)
  → sqlWrite(project_run/project_issue) → createFlow/notice
```

### 7.3 标准 Demo

```text
query(project_code_table) + sqlQuery(data)
  → map(normalize) → join(code map) → check(unmatched)
  → sqlWrite/http
```

### 7.4 血缘 Demo

```text
query(project_sql_definition) → sqlAnalyze → map(nodes/edges)
  → sqlWrite(project_lineage) → query → toTree/sortAsTree
```

### 7.5 匹配 Demo

```text
sqlQuery(source_a/source_b) → recordMatch
  → sqlWrite(candidate) → page/workflow confirmation
  → map/assignment → sqlWrite(project_master)
```

每个 Demo 至少替换一次业务表名和字段模型，证明算子没有依赖 `dg_*` 固定表。

## 8. 阶段 4 的立项门槛

### 8.1 `dataProfile` 独立节点

只有当 `stat(profile)` 在以下任一方面无法维持清晰契约时立项：流式字段聚合、分位数近似、结果离线文件、字段类型推断或跨数据源采样。否则继续使用 `stat`。

### 8.2 `incrementalRead`

必须先证明 `sqlQuery` 的页批/项目游标 SQL 无法满足两个真实项目。新节点应只返回 `records + nextCheckpoint + hasMore`，checkpoint 由项目 `query/sqlWrite` 保存，不能在平台库建立检查点表。

### 8.3 `graphTraverse`

必须有至少两个需要路径/环/拓扑的非治理项目，且 `toTree/sortAsTree/cycle` 的森林语义不能覆盖。新节点必须限制深度、节点数和路径数。

### 8.4 `policyEvaluate`

只有项目侧 `check/filter/branch` 无法表达统一的 allow/deny、过滤和脱敏 obligations 时立项。策略数据、版本、审批和审计仍在项目数据库。

### 8.5 `streamConsume`

旧 DDE 文档虽有 Kafka 章节，但当前后端注册表没有 Kafka 节点。只有在确认消息客户端、资源模型、位点提交、重试/死信、事务和权限边界后，才作为独立接入工程，不以“数据治理首期能力”名义预先加入。

## 9. Gateway、AI 和文档同步清单

每次后端节点契约变更必须同步：

1. `packages/schema/contracts/gateway/nodes/{kebab-name}.ts`；
2. `packages/schema/contracts/gateway/nodes/index.ts` 导出和列表；
3. `packages/schema/contracts/gateway/fixtures/nodeCallParams/{lowerCamelName}.json`；
4. `document/ai-prompt/template/optNodeList.json`；
5. `document/ai-prompt/prompt/optNodeCallParams.md` 或对应 AI 参数文档；
6. contract/fixture/static-validation 测试；
7. 本计划的 manifest 和组合示例。

新节点分类使用中性类别：`gateway-data`、`gateway-data-proc` 或 `gateway-analysis`。不创建 `gateway-governance`，避免 AI 把通用原语误解为治理专用节点。

## 10. 安全、日志、事务和性能验收矩阵

| 维度   | 必测场景                                                 | 通过标准                                                     |
| ------ | -------------------------------------------------------- | ------------------------------------------------------------ |
| 租户   | 普通租户读取其他租户规则/资源；system 规则；撤销资源权限 | 不能跨租户访问；system 规则只读公共规则                      |
| 数据集 | 对象、列表、空值、PageQueryResult、FileDataSet           | 输出形态由配置决定，不混入错误 envelope                      |
| 状态   | 节点成功、业务不通过、系统异常、`exitWhenError=false`    | ResponseData、`__last_return`、`__last_error` 和 branch 一致 |
| 事务   | commitPartial、rollbackOnError、手动 commit、逐行失败    | 写入结果与提交结果不互相冒充                                 |
| 日志   | DEBUG/INFO/ERROR、超大列表、密钥/敏感字段、SQL 参数      | 采样有上限，敏感值和凭据不落日志；日志丢弃不影响业务结果     |
| 资源   | 数据库、ES、Redis、HTTP、文件、FTP                       | 只走资源引用和现有连接池/文件授权                            |
| 性能   | 空数据、1K、10K、百万行离线、候选爆炸                    | 有上限、超时、取消或离线路径；显式截断或硬失败，绝不 OOM    |
| 可解释 | 规则失败、匹配拒绝、SQL 不可解析、结构访问失败           | 明细包含原因/位置/算法摘要，不含原始敏感值                   |
| 组合   | 目录、质量、标准、血缘、匹配各一条流程                   | 业务表可替换，算子代码不改                                   |

## 11. 交付顺序和变更控制

1. 先提交阶段 0 manifest 和契约测试；
2. 再按 `check → desensitize → query/update → sqlQuery/sqlWrite → compare/stat/map` 顺序实施阶段 1，每一项单独评审和回归；
3. 阶段 1 的三个 Demo 通过后，才注册 `schemaInspect/sqlAnalyze/recordMatch`；
4. 新节点每次最多一个后端类型，避免一次性改动注册器、Gateway 和 AI 提示；
5. 任何新增治理 PO、平台规则表依赖或统一 envelope 需求都视为架构变更，必须重新评审；
6. 如果新契约尚未有生产调用，优先采用清晰的新默认值，不增加不可测试的旧兼容分支；如果已有调用，则通过显式 `contractVersion` 或模式参数迁移，不在数据集里偷偷改变形态。

## 12. 最终推荐清单

### 首期增强（不新增节点）

```text
check          desensitize       query          update
sqlQuery       sqlWrite          compare        stat
map            toTree/sortAsTree filter
```

### 首期新增（3 个）

```text
schemaInspect  sqlAnalyze        recordMatch
```

### 首期明确不新增

```text
datasetCompare schemaCompare dataSample valueNormalize codeMap
deduplicate recordMerge classify anomalyDetect graphTraverse
policyEvaluate qualityIssue assetLifecycle dataSubscribe
```

### 后续按门禁评估

```text
dataProfile（若 stat(profile) 不足）
incrementalRead
graphTraverse
policyEvaluate
streamConsume
```

该清单的核心是减少概念数量、稳定组合边界，并让每个新增节点在数据治理之外也有明确用途。

## 13. 完成定义

当且仅当以下条件全部满足，才认为本工程的方案设计阶段完成并可以进入逐项实现：

- manifest 解决了算子数量和名称漂移；
- 六个高频节点的输出、状态、租户、事务和日志契约有代码测试；
- 三个新原语的 API、资源边界、性能上限和错误明细已评审；
- 至少五类示例流程使用项目自定义表模型运行；
- Gateway、fixture、AI 文档和后端注册表可以自动校验一致；
- 没有在平台库引入治理领域状态；
- `pnpm` 的 Gateway/schema 检查和后端最小编译/测试均通过。
