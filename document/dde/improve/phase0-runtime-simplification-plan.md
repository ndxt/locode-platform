# DDE P0 运行时精简与性能优先实施方案

> 状态：实施中
> 日期：2026-08-01
> 范围：DDE 执行模型、运行度量、日志、限额以及 P0 预留协议
> 最高原则：同步 API 的延迟、CPU 和内存优先；执行过程中绝对禁止通用 Copy-on-Write，绝对避免任何没有必要的 JSON 序列化。

## 1. 目标与不可破坏的契约

本次精简保留以下既有契约：

- 业务数据继续由 `BizModel.putDataSet(nodeId, data)` 发布；
- 节点继续返回 `ResponseData`；
- `DataOptResult` 继续维护 `__last_return`、`__last_error`、错误累计和最终返回类型；
- `branch`、`exitWhenError`、事务错误策略和现有 API 返回形态保持不变；
- 限额、deadline、取消和敏感日志保护能力继续保留。

本次明确禁止：

- 在引擎层为节点执行复制全部或部分业务数据集；
- 通过 Copy-on-Write、数据快照或隐藏副本模拟通用内存事务；
- 为统计字节数、生成 metrics 或截断日志而先完整 JSON 序列化大对象；
- 在普通执行中保存随节点次数或循环次数线性增长的 outcome/trace 对象；
- 把内部诊断信息写入 `ResponseData.data` 或节点业务数据；
- 在没有实际增量/流式消费者时提前固化 checkpoint/ack 公共模型。

## 2. 精简后的运行模型

运行时只保留三个职责面：

```text
BizModel.bizData
    保存节点业务数据，不保存运行诊断对象

ResponseData / DataOptResult
    保存节点状态、最近响应、错误累计和最终返回

DataOptContext
    使用 primitive 字段累计节点次数、成功/失败/警告条数和执行控制状态
```

`BizOperation.runOpt` 继续返回 `ResponseData`。不改成返回 `NodeOutcome`，也不把
`NodeOutcome` 写入 `ResponseData.data`。

## 3. 禁止 Copy-on-Write 后的节点执行规则

### 3.1 纯计算和普通输出节点

节点在局部变量中完成计算，只在成功后执行一次 `putDataSet`：

```java
Object output = calculate(input);
bizModel.putDataSet(nodeId, output);
return responseData;
```

引擎不复制输入数据集，不创建工作 Map，也不在失败后恢复内存快照。

### 3.2 原地修改节点

`append/assignment/desensitize/check` 等节点采用“先校验、后应用”：

1. 校验参数、表达式、规则、字段路径、输入形态和执行上限；
2. 校验阶段不修改业务数据；
3. 校验全部通过后再应用确定性修改；
4. 对可重复读取的内存列表允许两次遍历，禁止复制整个列表；
5. 无法保证先校验后应用的文件/流输入必须使用显式输出文件或拒绝该配置。

### 3.3 外部副作用节点

数据库写入继续使用现有 `TransactionScope`。HTTP、ES、Redis、FTP、文件和工作流副作用
不承诺通过内存机制回滚。副作用节点默认不自动重试；只有显式声明 `retrySafe` 且具备幂等
条件时才允许重试。

### 3.4 脚本节点

脚本不得依赖引擎内存快照。脚本应把输入视为只读，通过新输出和 `putDataSet` 发布结果；
旧脚本直接修改已有数据对象的行为不再获得隐式回滚保证。

## 4. 绝对避免无必要 JSON 序列化

### 4.1 普通执行路径

普通执行中禁止为以下目的序列化节点输出：

- 推断数据形态；
- 统计行数；
- 生成节点 outcome；
- 填充普通日志计数；
- `maxBytes` 未配置时计算输出大小；
- 为截断 DEBUG 日志先序列化完整对象。

形态和行数使用类型判断、`Collection.size()`、数组长度等 O(1) 信息取得。

### 4.2 允许序列化的边界

只有以下情况允许 JSON 序列化：

1. API 最终响应确实需要转成 JSON；
2. 算子业务语义本身是 JSON 读写或 JSON 格式转换；
3. 显式配置了 `maxBytes >= 0`，需要执行精确字节上限；
4. DEBUG 日志需要输出已经限量的样本；
5. 外部 HTTP/ES/Redis 等客户端协议必须发送 JSON。

同一个对象在同一节点内只允许为同一目的序列化一次。精确字节大小若已经计算，必须同时
复用于限额判断和日志，不得重复调用 `JSON.toJSONBytes`。

### 4.3 DEBUG 日志采样

日志必须先选取有界样本，再对样本脱敏和序列化：

```text
大列表 → 先取最多 N 行 → 字段脱敏 → 序列化样本
```

禁止：

```text
大列表 → 完整脱敏副本 → 完整序列化 → 根据字符串长度截断
```

二进制、文件内容、流对象和明确标记的敏感数据集不进入 JSON 日志。

## 5. 模型精简

### 5.1 保留

- `DataOptExecutionLimits`：执行上限；
- `DataOptCancellationToken`：协作式取消；
- `DataOptRedactionPolicy` 和 `SensitiveDataRedactor`：日志安全；
- `CallApiLog/CallApiLogDetail`：API 汇总和有界诊断；
- `ResponseData/DataOptResult`：原有状态和返回契约。

### 5.2 删除或退出运行热路径

- 删除 `BizModel` 的所有 Copy-on-Write 字段和方法；
- 删除 `DataOptResult.datasetDescriptors`；
- 删除 `DataOptResult.nodeOutcomes`；
- 删除 `DatasetDescriptor`、`DatasetSchemaPropsSupport` 的运行期接入；
- 删除 `NodeOutcome`、`NodeExecutionMetrics`；
- 删除当前没有生产消费者的 `DataOptCheckpoint`、`DataOptRecordBatch`、
  `DataOptStreamAck`、`DataOptCheckpointStore` 和 `DataOptStreamProtocol`。

`schemaProps` 原始 JSON 继续无损保存，但普通执行不解析 `schemaProps.dde.datasets`。未来节点
若需要 schema、来源、截断或游标信息，由具体节点在自己的输入/输出契约中定义。

## 6. 轻量计数和日志

`DataOptContext` 使用 primitive 字段累计：

```text
nodeExecutionCount
nodeOutcomeCount
nodeSuccessCount / nodeErrorCount / nodeWarningCount
nodeSuccessPieces / nodeErrorPieces / warningPieces
```

每个节点结束时直接累加，不创建 outcome 对象，不保存历史列表。

日志策略：

- ERROR：只记录错误；
- INFO：只记录 API 汇总和必要节点错误；
- DEBUG：节点明细在加入内存时就限制数量；
- 日志持久化仍为异步诊断通道，不参与业务事务。

## 7. 限额执行

- `maxInputRows`：节点开始处理前检查；
- `maxOutputRows`：构建输出过程中检查；
- `maxCandidates`：候选生成过程中检查；
- `maxNodeExecutions`：引擎进入节点时检查；
- `maxBytes`：仅在显式配置时执行精确计算；
- deadline/cancellation：在节点、循环、分页和重试边界检查。

禁止在数据全部物化之后才通过完整序列化判断是否超限。新算子应在构建过程中使用行数、
候选数或流式 writer 限制资源。

## 8. 实施顺序

1. 删除通用 Copy-on-Write；
2. 删除 outcome/descriptor 运行期积累，改用 primitive counters；
3. 取消默认输出 JSON 字节计算；
4. 将 DEBUG 输出改为先采样、后脱敏、再序列化；
5. 删除 checkpoint/stream 预留代码；
6. 重构原地节点的“先校验、后应用”行为；
7. 执行契约测试和性能门禁；
8. 门禁通过后再继续阶段 1 算子增强。

## 9. 验收门禁

| 场景 | 通过标准 |
| --- | --- |
| 单节点同步 API | 相对 P0 前基线无显著回退，P95 增幅不超过 5% |
| 10K 循环 | 小于 10 秒 |
| 100K 循环 | 小于 30 秒 |
| 1000 节点流程 | 小于 30 秒 |
| 普通执行 | 除最终响应/业务协议外不序列化节点输出 |
| 未配置 `maxBytes` | 不调用完整 JSON 字节计算 |
| 节点统计 | 内存不随执行次数线性增长 |
| DEBUG 明细 | 内存中有固定数量上限 |
| 数据与状态 | `BizModel` 和 `ResponseData` 继续分离 |
| 分支与错误 | `__last_return/__last_error/branch` 行为不变 |
| checkpoint | 当前版本不加载、不保存、不推进 |

## 10. 完成定义

只有当以下条件全部满足，才认为本次精简完成：

- 生产代码中不存在 `beginCopyOnWrite/commitCopyOnWrite/rollbackCopyOnWrite`；
- 普通节点执行不为 metrics、descriptor 或未启用限额序列化输出；
- 运行结果不保存 `NodeOutcome` 列表；
- DEBUG 日志不先完整序列化大数据集；
- checkpoint/ack 只保留在后续立项文档中；
- 后端编译、契约测试和性能测试通过；
- 现有 API 数据和状态协议没有改变。

## 11. 当前实施结果

已完成：

- `BizModel` 和 `BizOptFlowImpl` 已移除通用 Copy-on-Write；
- `DataOptResult` 已移除运行期 descriptor 和 outcome 列表；
- 节点汇总改为 `DataOptContext` primitive counters；
- 未配置 `maxBytes` 时不再执行节点输出 JSON 字节计算；
- DEBUG 数据集日志改为先取有界样本，再脱敏和 JSON 序列化；
- `CallApiLog` 明细在执行期限制为 100 条；
- descriptor/outcome/checkpoint/stream 预留模型及其测试已退出当前运行时；
- `ResponseData`、数据集、分支、错误累计和事务契约保持不变。

验证结果：

- `mvn -pl locode-platform-core -am -DskipTests compile` 通过；
- DDE 相关契约测试通过；
- 性能测试类 7 项全部通过；
- 旧记录中的 `0.49s/0.32s` 仅保留为历史评审数字，不作为当前门禁；本次同机修订后性能测试记录约为 100K 循环 `0.272s`、10K 循环 `0.018s`、1000 节点 `0.023s`、100 并发 `0.018s`；
- 全部后端测试 `370` 项通过（以本次 `mvn -o clean test` 为准）。

仍未闭合的生产 P95、真实外部资源超时集成压测和量化内存/JFR/RSS 证据，详见
《DDE P0 收尾工作计划》“P0 遗留问题与后续门槛”；本地通过不等同于生产 P95 或真实资源压测
已经完成。
