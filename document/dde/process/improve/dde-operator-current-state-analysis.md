# DDE 算子现状、执行约束与能力盘点（第一步）

> 状态：代码事实盘点与设计约束稿，已完成 adaptor/core 首轮边界清理
> 日期：2026-08-02
> 目的：为数据治理能力设计建立可复核的 DDE 基线，不接受“85 个算子”作为未经核实的前提。

## 1. 结论先行

1. 当前后端通过五个 `*OperationRegister` 注册 **82 个具体业务算子**：数据与服务 11 个、逻辑 23 个、文件 22 个、系统 15 个、工作流 11 个。
2. 引擎内置 **7 个控制/流程类型**：`start`、`results`、`branch`、`cycle`、`jumpCycle`、`finishCycle`、`callModule`。它们不是都通过 `BizOperation` 注册；`start` 在引擎初始化时注册，其余由 `BizOptFlowImpl.runStep` 特殊处理。
3. `document/ai-prompt/template/optNodeList.json` 有 86 个键：79 个与后端注册名重合，包含 7 个控制键；缺少后端已经注册的 `viewFlow`、`flowQuery`、`flowStats`。因此“85 个算子”至少存在三种口径，不能用于接口验收或新增节点计数。
4. DDE 的核心契约确实是“数据集”和“执行状态”分离：
   - 数据集由 `BizModel.putDataSet(nodeId, value)` 保存；
   - 节点状态由 `ResponseData` 交给 `DataOptResult.setStepResponse`；
   - 最近一次响应可通过 `__last_return` 读取；有错误时最近错误可通过 `__last_error` 读取；
   - 分支表达式读取的是变量/数据集/上述内部响应，而不是某个统一的 `OperationResult` 数据包。
5. 当前安全和可观测性存在不能忽略的约束：租户和数据范围主要由查询/更新路径强制处理，通用资源节点并非都有同等级的数据范围过滤；调试日志会采样序列化数据但没有统一敏感字段遮蔽；日志异步队列满时会丢弃日志。
6. 原有方案中“先统一设计新算子，再补齐基础契约”的顺序有风险。应先固定算子清单、结果/日志/权限基线和六个高频节点的真实行为，再决定新增节点。

## 2. 事实来源和统计口径

### 2.1 后端注册清单

| 注册器 | 具体算子数 | 代码位置 |
| --- | ---: | --- |
| data | 11 | `locode-platform-core/.../bizopt/data/ADataOperationRegister.java:63-75` |
| logic | 23 | `.../bizopt/logic/ALogicOperationRegister.java:30-54` |
| file | 22 | `.../bizopt/file/AFileOperationRegister.java:95-118` |
| system | 15 | `.../bizopt/system/ASystemOperationRegister.java:67-83` |
| workflow | 11 | `.../bizopt/workflow/AWorkflowOperationRegister.java:50-62` |
| **合计** | **82** | 运行时 `BizOptFlowImpl.allOperations` |

每个注册器在 `@PostConstruct` 中调用 `bizOptFlow.registerOperation`。`BizOptFlowImpl` 使用一个全局 `HashMap<String, BizOperation>` 保存注册结果；同名注册会覆盖旧值，没有重复名检测。因此注册表是实现事实，不能只依赖文档或前端模板。

### 2.2 与提示模板的差异

| 对比项 | 数量/名称 |
| --- | --- |
| 后端具体注册 | 82 |
| 模板 `optNodeList.json` | 86 |
| 模板与后端重合 | 79 |
| 后端有、模板无 | `viewFlow`、`flowQuery`、`flowStats` |
| 模板有、后端未以 `registerOperation` 注册 | `start`、`results`、`branch`、`cycle`、`jumpCycle`、`finishCycle`、`callModule` |

后 7 个不是“缺失实现”：它们由引擎控制流处理。`start` 在 `BizOptFlowImpl.init` 注册，其余在 `runStep` 中直接进入返回、分支、模块调度或循环逻辑。模板数量恰好等于 79 个具体重合项加 7 个控制项，并不等于后端可执行类型总数。

### 2.3 建议的基线命名

后续文档采用三层口径，避免继续使用含义不明的“85”：

```text
ConcreteOperations = 82     // 后端注册的具体业务算子
ControlTypes        = 7      // 引擎控制/流程类型
PromptDescriptors   = 86     // 当前 AI 提示模板键数
```

若产品仍要对外宣称“85”，必须先给出版本化的 `operator-manifest.json`，并明确是否包含控制类型、是否包含已注册但未进入 AI 模板的工作流节点。

## 3. `locode-platform-adaptor` 与 `locode-platform-core` 职责边界

### 3.1 强制设计原则

`locode-platform-adaptor` 是面向第三方算子开发者的最小扩展 SDK，不是 DDE
运行时实现库。其 DDE 核心只有两个入口：

- `BizOperation` 定义算子执行契约；
- `BizOptFlow.registerOperation(...)` 向核心引擎注册第三方算子。

adaptor 中其余 DDE 类必须是上述两个入口的公开方法签名类型，或这些类为完成第三方
算子交互必须暴露的最小传递依赖。统一限额检查、取消和输出发布等会直接影响第三方算子
正确性的轻量契约方法可以保留，但不得在 adaptor 中实现流程调度、数据处理、脱敏、日志
持久化、资源访问或具体业务算法。

`locode-platform-core` 是 DDE 的唯一核心实现库，承担流程执行、算子实现、数据/文件/资源算法、
安全脱敏、调试采样、日志和持久化。模块依赖方向固定为：

```text
third-party operator ──> locode-platform-adaptor <── locode-platform-core
```

adaptor 不得依赖 core，core 也不得通过反射、全局旁路状态或复制业务数据来规避该依赖方向。

### 3.2 adaptor 新增代码的准入规则

新类或新方法进入 adaptor 前必须同时满足：

1. 第三方算子仅依赖 adaptor 即可编译，且该类型/方法是实现 `BizOperation` 或调用
   `registerOperation` 所必需；
2. 它表达稳定的输入、输出、上下文或执行约束，而不是平台内部实现细节；
3. 没有可迁移到 core 的纯算法、调试格式化、序列化、资源访问或持久化逻辑；
4. 没有与 core 工具类重复的实现；通用算法只保留一份，默认放入 core；
5. 公开契约的删改需同时评估第三方二进制兼容性；不能仅为减少行数破坏必要契约。

代码评审时应先问“第三方算子不获得这个类是否仍能正确实现和注册”。如果答案是能，代码
应放入 core。

### 3.3 首轮重复/迁移审计结果

| 原 adaptor 内容 | 判定 | 处理 |
| --- | --- | --- |
| `BizOptFlow.run(...)` | 流程执行能力，不是算子注册契约 | 迁入 core 的 `BizOptFlowExecutor`；`BizOptFlow` 只保留 `registerOperation` |
| `IOptApiInfo.attainDataOptStep()` | 暴露了核心调度模型 | 迁入 core 的 `ExecutableOptApiInfo` |
| `DataOptStep` / `LinkEdge` | 图解析和调度算法 | 迁入 core，包名保持不变 |
| `DataOptContext.countRows(...)` | 与 `DataSetOptUtil.fetchDataSize(...)` 重复，且对 `byte[]`/`char[]` 语义不一致 | 删除重复实现，统一由 core 的 `fetchDataSize` 计数；二进制和字符数组按一个值处理 |
| `SensitiveDataRedactor` | 脱敏算法和日志安全实现 | 迁入 core 的 `dde/utils` |
| `DataOptContext.toDebugString()` / `FileDataSet.toDebugString()` | 调试采样与序列化实现，且与 `DataSetOptUtil` 职责重叠 | 删除 adaptor 实现，统一由 core 有界采样并脱敏 |
| `CallApiLogDetails` | ES 日志持久化模型，无扩展契约依赖 | 迁入 core |

首轮清理后，adaptor 的 DDE 源文件从 18 个降为 14 个，源码从 2201 行降为 1719 行。
这是物理归属调整，不改变算子名、节点数据集、`ResponseData` 或流程运行语义。

### 3.4 当前保留项和后续候选

| adaptor 保留内容 | 保留原因 | 后续判断 |
| --- | --- | --- |
| `BizModel` / `OptNode` / `DataOptContext` | `BizOperation.runOpt(...)` 的直接入参 | 保留稳定契约，不把 core 实现类塞入这些模型 |
| `DataOptExecutionLimits` / `DataOptCancellationToken` / `DataOptRedactionPolicy` | 第三方算子必须遵守的限额、取消和敏感字段契约 | 保留轻量数据/契约，具体脱敏算法在 core |
| `IOptApiInfo` | `DataOptContext` 向算子暴露租户、应用和 API 元数据 | 只保留元数据契约，不再暴露调度模型 |
| `DataOptResult` | `BizModel` 的 `__last_return/__last_error` 契约依赖 | 在不破坏状态语义前保留 |
| `FileDataSet` | `BizModel` 对文件数据集有显式契约，第三方文件算子也需要统一封装 | 保留数据封装，调试和文件处理算法放 core |
| `CallApiLog` / `CallApiLogDetail` | `DataOptContext` 当前直接持有，立即迁移会破坏第三方二进制兼容 | 后续只能在已评审的最小观测契约下迁移，不得引入 ThreadLocal 旁路、全量快照或无界记录 |
| `ConstantValue` | 数据集、调用栈、文件和控制节点的共享协议值 | 新常量只有在第三方契约中使用时才能加入 |

## 4. 运行时数据模型和执行契约

### 4.1 两个存储面：业务数据集与调用栈

`BizModel` 有两个相互独立的容器：

| 容器 | 内容 | 访问方式 | 可否作为节点数据集 |
| --- | --- | --- | --- |
| `bizData` | 节点输出对象、列表、分页对象、文件信息映射等 | `putDataSet(nodeId, value)`、表达式中的节点名 | 可以 |
| `stackData` | 请求参数、请求头、会话、API 信息、模块调用参数等内部上下文 | `putStackData` / `getStackData`，键必须以 `__` 开头 | 否，通常只读 |

`BizModel.getDataSet` 对双下划线有特殊解释：

- `__last_return` 返回 `DataOptResult.lastResponse`；
- `__last_error` 在存在错误时返回最后一个错误响应，没有错误时返回成功响应；
- 其它 `__*` 读取调用栈；
- 普通名称读取 `bizData`。

因此不能把 `__last_error` 当作“当前节点的业务数据集”；它始终是响应状态视图。

### 4.2 节点响应和错误累计

每个普通节点的 `runOpt` 返回 `ResponseData`。引擎执行完成后调用：

```java
bizModel.getOptResult().setStepResponse(nodeId, responseData);
```

`DataOptResult` 保存最后一个响应，并把 code 不是 `RESULT_OK(0)` 且不是 `HTTP_OK` 的响应追加到 `errorList`。这带来四个约束：

1. `ResponseData` 的 `success/error/message` 是执行计数和状态，不是节点数据集；
2. 返回成功但没有 `putDataSet` 的节点仍然可以继续执行，后续引用节点数据时得到 `null`；
3. 节点返回错误响应但未抛异常时，是否继续由 API 的 `exitWhenError` 决定；
4. `DataOptResult.getResultData()` 在没有结果对象且存在错误时才把累计错误合成响应，不能替代逐节点状态。

常用成功响应由 `BizOptUtil.createResponseSuccessData(n)` 创建，数据通常形如 `{"success":n,"error":0}`。部分节点直接使用 `ResponseData.makeResponseData` 或自定义字段，不能假设所有响应都有完全一致的字段集合。

### 4.3 返回节点和返回类型

`results` 节点读取 `resultType`：

| resultType | 含义 |
| --- | --- |
| `model` | 返回全部 `bizData` |
| `data` | 返回指定数据集 |
| `raw` | 返回指定数据，不做常规封装 |
| `state` | 没有错误时返回成功状态 |
| `error` | 将指定值解释为 `ResponseData` 并作为错误/状态返回 |
| `file` | 返回 `FileDataSet` 文件流 |
| `dump` | 返回业务数据和调用栈，仅用于调试 |

这解释了为什么新算子不应擅自包装一个统一 `data/errors/summary` envelope：返回节点、已有分页类型和 `DataOptResult` 已经共同构成现有协议。

### 4.4 表达式和参数转换

`OptNodeParamUtil` 支持 `raw`、`template`、`variable`、`variable-template`、`json-string`、`json-string-template`、`list-as-map`、`fileId` 等类型。表达式由 `VariableFormula` 计算，使用 `BizModelJSONTransform`：

- 根级变量是节点数据集名；
- 当前 `map/filter/stat/interLine` 等算子会把当前行压入表达式栈，提供 `__row_index`、`__row_count`；
- `__topUnit` 从 API 信息/上下文取得；节点参数不能覆盖它；
- `getLeftValue` 专门用于原地修改，拒绝以 `__` 开头的内部变量，避免直接改调用栈。

这套机制支持高组合度，但也意味着表达式是现有 DDE 的核心 API。新算子必须复用它，不应另造一套规则语言，除非有明确的安全沙箱和版本策略。

## 5. 执行、异常、事务和重试

### 5.1 普通节点生命周期

`BizOptFlowImpl.runOneStepOpt` 的顺序是：取节点 → 找注册操作 → 根据节点重试参数调用 `runOpt` → 可选写 debug 明细 → `setStepResponse` → 推进后继节点。

- `isExceptionAsError=true`：异常转换成 `ResponseData`，随后可进入 `__last_error`/分支；
- 否则异常向上抛出，由流程级异常处理和事务回滚负责；
- `exitWhenError` 默认 `true`，出现累计错误后会把结果类型设为状态并抛异常终止；
- `exitWhenError=false` 才允许错误节点后继续执行，最终由 `DataOptResult` 保留多条错误。

### 5.2 重试

节点可有 `retryCount`、`retryInterval`、`retryBackoff`、`retrySafe`。只有 `IOException` 或其直接 cause 被视为可重试；如果当前线程已经持有数据源资源，重试会停止，以避免重复副作用。未声明 `retrySafe` 时，`retryCount` 被忽略。写数据库、发送消息、文件/HTTP 变更类算子默认不能假定可安全重试。

### 5.3 事务

`BizOptFlowImpl.run` 为一次 API 调用建立 `TransactionScope`：

- 默认错误策略是 `commitPartial`；
- `rollbackOnError` 在流程含节点错误时回滚整个 scope；
- 未知策略回退到 `commitPartial`；
- `commit` 节点可以提前提交/回滚全部或指定资源，提前提交后外层回滚无法撤销外部已提交副作用；
- 异常一定进入外层 rollback/close。

因此“逐行错误继续”与“流程事务回滚”是两个维度；新批处理节点必须分别定义行策略和事务策略，不能把 `success/error` 计数当作事务保证。

## 6. 日志与可观测性规则

### 6.1 API 主日志

`RunOptApiImpl` 在调用开始创建 `CallApiLog`，记录 API、应用、租户、请求 IP、执行人员和请求参数/请求体。结束时：

- 有累计错误：`otherMessage` 取合成错误消息，`errorPieces=1`；
- 无错误且没有节点计数：`successPieces=1`；
- `runBeginTime` 写入执行开始时间，`runDuringTime` 写入执行时长（整数毫秒，含成功和失败执行）；
- 正式运行和非断点调试会异步保存；断点调试不写持久日志。

请求体和请求参数当前按字符串放入主日志，没有统一按字段脱敏。

### 6.2 节点明细日志

日志级别常量：`ERROR=1`、`INFO=3`、`DEBUG=7`。节点只有在 API 为 DEBUG，或 API 为 INFO 且节点级别为 DEBUG 时写明细。明细包括节点 ID、类型/名称、步号、开始结束时间、成功条数、失败条数和 `logInfo`。

`logInfo` 的主要来源：

- 普通节点：`DataSetOptUtil.toDebugString(dataSet)`；
- 无数据集节点：响应 JSON；
- `start`：`DataOptContext.toDebugString()`；
- SQL 调试参数 `__debugSql=true`：日志记录原 SQL、合并参数、权限翻译后的 SQL/参数；
- 异常：异常文本或异常对象数据。

`toDebugString` 最多约 10KB；列表过大时只取前部样本。它没有字段级敏感信息识别，且 SQL debug 日志可能包含参数值。`desensitize` 只能改变节点数据，不能清除之前已经写入请求日志或其它数据集别名中的原值。

### 6.3 异步持久化和丢失语义

`CallApiLogManagerImpl` 使用容量 1000 的队列、单守护线程、每 5 秒批量写入（每批最多 30 条）。队列满时直接舍弃日志并记录 warning。日志不是业务事务的一部分；新增治理能力不能依赖日志一定存在来保存质量结果、血缘或审计事实。

## 7. 资源、租户和数据权限

### 7.1 上下文租户

`DataOptContext.fetchTopUnit()` 从 API 信息获取租户；`BizModel.fetchTopUnit()` 从 `__api_info` 获取。文件加载、系统用户/机构、字典、工作日、日志等节点均使用上下文租户。节点参数不能安全地覆盖 `topUnit`。

### 7.2 元数据查询/更新与 SQL

- `query` 使用 `MetaObjectService`、`MetaDataCache` 和 `DataScopePowerManager`；当前用户有数据范围时会把过滤条件拼入查询；支持字典映射和一个旧的 `desensitize` 开关。
- `update` 使用元数据表关系和 `DataScopePowerManager.checkObject`；支持 `new/update/delete/merge/softDelete/updateWithVersion`、级联和字段类型转换；当前实现对数组逐项写入但循环内反复 `putDataSet`，最终只保留最后一项；`JSONObject.from(null)` 也需要单独处理。
- `sqlQuery` 使用资源 ID 获取 `DataService`，命名参数翻译后执行；有数据范围过滤时调用 `DataPowerFilter.translateQuery`；支持普通分页、首行对象和离线 CSV/JSON/Excel；离线输出是流式文件，普通分页仍把当前页放入内存。
- `sqlWrite` 根据 `MetaTable` 生成 insert/update/merge SQL，执行前做字段映射和类型转换；批量模式会取生成主键；逐行模式每行 `conn.commit()`，在输入对象上追加默认的 `__write_result`/`__write_result_msg`（可配置），失败行继续执行。
- `sqlRun` 支持单条命名参数 SQL 和数组批量执行；当前批量路径把 SQL 字符串放入节点数据集，单条路径把翻译后的 `QueryAndNamedParams` 放入数据集，不返回业务行集合。

ES、Redis、HTTP、FTP 等资源节点主要依靠 `MetaDataCache` 取得资源和连接池/客户端；不应假设它们自动获得元数据 SQL 的数据范围过滤。

## 8. 82 个具体算子逐项盘点

下表关注“实现事实”，而不是产品宣传名称。`状态` 指 `ResponseData` 计数/错误，`数据` 指 `BizModel` 中供后续节点引用的值。

### 8.1 数据与服务（11）

| 类型 | 实现能力和关键参数 | 数据集输出 | 副作用/约束 | 数据治理复用 |
| --- | --- | --- | --- | --- |
| `query` | 元数据表对象 `get/list`；查询参数、级联深度、排序、分页；可选字典映射和旧脱敏开关 | get 为对象；list 为数组或 `{objList,pageDesc}` | 受元数据权限和数据范围；`isAppendRequestParams` 会合并请求参数；当前仍允许 query 内脱敏 | 资产/规则/结果管理表读取；不适合大批量抽取 |
| `update` | 元数据对象 `new/update/delete/merge/softDelete/updateWithVersion`，级联和字段类型转换 | 输入对象/数组的最后一次循环对象（当前数组契约不可靠） | 写项目绑定表；数据范围检查；外层事务；需修复主键回填和数组保留 | 写项目治理表，优先修复后使用 |
| `sqlQuery` | 命名参数只读 SQL；分页、首行对象、离线 CSV/JSON/Excel、额外过滤 | 对象、数组、分页对象或文件信息 | SQL 数据范围翻译；分页当前页内存；`__debugSql` 可能记录 SQL 参数 | 元数据采集、抽样、规则读取、批处理主入口 |
| `sqlRun` | 单条参数驱动 update/insert/delete/存储过程；数组批量参数 | 翻译后的 SQL 参数对象或 SQL 字符串 | 直接写资源；无统一行结果；参数不能为空 | 项目自定义状态变更、检查点维护；不宜当成查询/批写统一接口 |
| `sqlWrite` | 按元数据表字段映射 insert/update/merge/insertIgnore；批量或逐行 | 写回输入对象/数组，可能有生成主键和行结果字段 | 批量 JDBC、逐行提交、失败继续；数据库/表由 `tableId` 决定 | 最通用的项目结果持久化节点，需明确幂等和失败契约 |
| `commit` | 对所有或指定数据库提交/回滚 | 无业务数据 | 可打破外层统一事务；部分数据库失败抛 `TransactionOutcomeException` | 只用于外部系统协同，不应隐藏在治理算子内部 |
| `http` | 资源化 REST/SOAP；参数、头、Cookie、json/form/multipart/file/soap；`respondType` json/string/innerJson/file | 响应对象/字符串/文件信息 | 外部网络副作用；资源超时；可继承有限请求头/Cookie/参数 | 调治理服务、通知、外部元数据/质量源 |
| `esQuery` | ES query string/matchAll、过滤、字段、高亮、排序、分页 | 固定 `{objList,pageDesc}` | ES `from/size` 分页和 total hits；不走 SQL 数据范围 | 搜索目录、日志/资产全文检索 |
| `esWrite` | ES insert/update/delete/merge；批量 bulk；主键字段 | 主要只状态，响应含 `success/errorCount/insertCount/updateCount` | 直接修改 ES；文档会截断；代码中 keyField/documentId 参数命名存在偏差 | 搜索索引/检索缓存，不是项目关系表唯一存储 |
| `redisRead` | 按资源 ID 和 key 读取 JSON 字符串并解析 | 解析后的对象；缺失时响应错误 | Redis 连接；无 TTL/版本语义 | 缓存、分布式锁/短期检查点（需项目自己设计） |
| `redisWrite` | key/value JSON 写入，秒/分/时/日 TTL | 无业务数据 | 直接写 Redis；无幂等/版本冲突协议 | 临时缓存，不替代治理业务持久化 |

### 8.2 逻辑与集合（23）

| 类型 | 实现能力和关键参数 | 数据集输出/修改 | 主要边界 | 数据治理复用 |
| --- | --- | --- | --- | --- |
| `map` | 对每行执行 `fieldMap` 表达式；使用行索引/总数 | 新 Map 列表；标量/对象取首行 | 全量转 List，字段是重建而非保留原字段 | 清洗、字段映射、结果装配；是标准化扩展首选位置 |
| `filter` | 多个 VariableFormula 条件按 AND 过滤 | 原行对象的子列表 | 全量内存；公式异常会抛错 | 质量通过/失败分流、策略条件、问题筛选 |
| `append` | `leftValue` 原地追加/覆盖派生字段 | 修改目标对象/列表 | 只接受可赋值左值；`count` 当前没有按行递增 | 在保留原记录的情况下补质量/分类字段 |
| `desensitize` | `leftValue` + `desensitizeFields`，调用固定规则 `chinese_name/id_card/phone/address/email/bank_card/account/password` | 原地覆盖目标对象/列表 | 无规则数据集输入；无预计算/失败关闭；别名可继续持有原值 | 能做出口前脱敏；应增强为规则输入并统一日志安全 |
| `assignment` | `assign/append/merge/property/delete`；目标必须是可写左值 | 目标数据集被替换/修改/删除字段 | 不能修改 `__*`；数组 merge 要求长度对齐；容易改变引用 | 组合写回、人工确认结果装配；不宜承载专用合并算法 |
| `check` | 读取 `checkRules` 的平台 `ruleId`，可从元数据列追加规则；按行用 `DataCheckResult` 校验 | **当前只把失败明细数组放到节点数据集**；可选原地追加布尔/消息字段 | `appendResult/appendMsg` 默认 false；规则按 ID 查询未带租户限制；`listRulesByIds` 可跨租户取规则；不支持方案中的 `rules` 输入 | 现有质量规则核心，但必须先修复输出、租户和规则输入 |
| `stat` | 分组后支持 count/countDistinct/min/max/mean/sum/sumSq/prod/sumLog/geometricMean/variance/gather/concat | 新统计列表 | 全量排序和分组；数值转换失败按实现默认行为处理 | 质量汇总、剖析基础、对账指标；可扩展 profile 模式 |
| `interLine` | 按 groupBy/sortBy 计算 lag/lead 类跨行表达式 | 新列表或派生字段（以类实现为准） | 依赖排序和表达式栈，全量内存 | 趋势、异常、历史差异 |
| `crossTable` | 行字段×列字段的交叉制表，可追加 total/cube | 新二维结果 | 字段拼接符、统计项和列名规则较复杂 | 质量看板/报表，不是核心治理存储 |
| `sort` | 按字段排序，控制 null 顺序 | 新排序列表 | 全量内存；字段/方向由 `sortBy` 表达 | 结果稳定化、对账前排序 |
| `sortAsTree` | 父子表达式构成森林，深度优先输出扁平列表 | 新列表 | 只认父子值关系，非通用边图；环处理有限 | 组织/层级目录；可作为图遍历设计参考 |
| `toTree` | 父子表达式构建嵌套 children 结构 | 新树形数据 | 需要可识别根和父子字段；非任意有向图 | 目录、层级主数据；可扩展为中性图模式但先不新增节点 |
| `join` | 两列表按字段映射连接，inner/left/right/outer/append | 新列表；同名字段主数据集覆盖从数据集 | 一对多只保证部分正确，多对多不是笛卡尔积；全量排序 | 项目码表映射、跨系统对账、标准化组合 |
| `union` | 两集合顺序合并 | 新列表 | 不保证去重语义 | 多源采集合并 |
| `intersect` | 按主键映射筛选交集，可选将 data2 行加入 | 新列表 | 是主键交集，不是深比较 | 对账/匹配候选基础 |
| `minus` | 按主键映射求差集 | 新列表 | 只比较 key；需调用方保证 key 完整 | 缺失/多余记录计算 |
| `compare` | 只能比较两个单对象 Map，输出字段新增/删除/变化 | 差异列表 | 输入行数必须各为 1；不能直接对账表 | 应增强为可选 key/字段/容差的通用差异，替代新 `datasetCompare` |
| `defineData` | JSON 字符串解析/模板生成常量数据集 | 新 JSON 对象/数组 | 数据内嵌在节点配置；不访问资源 | Demo、规则小样本、默认参数 |
| `script` | Nashorn/JS 或 Jython/Python 运行 `runOpt(bizModel)` | 脚本返回对象写入节点数据集 | 当前没有在 `RunScriptOperation` 层展示文件/网络/时间/内存沙箱 | 原型算法兜底；不能替代稳定算子和安全策略 |
| `encrypt` | AES/SM2/SM4/AES_CBC/SM4_CBC，数据/字段/文件，raw/base64/hex | 加密结果或追加密文字段 | 密码直接作为节点参数；无密钥资源引用；字段模式原地修改副本/对象 | 保护传输/落盘；需密钥引用和日志保护 |
| `decipher` | 上述算法解密数据/字段/文件 | 明文对象/字段/文件内容 | 同样存在明文参数和日志泄露风险 | 受控解密，不应默认用于治理结果输出 |
| `signature` | SM2_WITH_SM3 数据/文件签名或验签，raw/base64/hex | 签名字符串/字节或 boolean | 私钥/公钥以 password 参数传入 | 接口完整性、交换确认 |
| `htmlParse` | jsoup CSS selector 从字符串/文件抽取字段；可给出下一页 URL | 记录列表或原 HTML；另写 `{nodeId}__nextPage` | HTML 全量读内存；选择器和页面循环由流程负责 | 外部目录/标准采集的接入前置 |

### 8.3 文件与交换（22）

| 类型 | 实现能力和输出 | 副作用/边界 | 数据治理用途 |
| --- | --- | --- | --- |
| `excelIn` | 读取 Excel，表头/行列/字段映射/合并单元格 | 文件全量解析，文件访问经 `FileManager` 和租户 | 标准/规则批量导入 |
| `excelOut` | 列表/模板/追加生成 Excel，返回文件数据 | 大表需流式配置；模板结构是外部文件 | 质量报表、目录导出 |
| `zip` | 文件/文件列表压缩或解压 | 文件 IO，解压路径和大小需限制 | 批量交换/归档 |
| `report` | FreeMarker Word 模板，可转 PDF/插图 | 模板执行和文件生成 | 整改通知、质量报告文书 |
| `markShade` | 图片/PDF 加文字或图片水印 | 修改/生成文件；参数较多 | 导出脱敏标识、报告版权 |
| `qrCode` | 生成二维码图片/二维码 PDF | 图片/文件输出 | 资产/问题单追踪码 |
| `fileLoad` | 按文件 ID 或预览读取文件信息/内容 | 访问由租户文件服务控制 | 外部样本、报告读取 |
| `fileSave` | 上传/保存文件信息和内容 | 写文件服务；返回文件信息 | 离线结果、原始样本存档 |
| `fileDelete` | 按文件 ID 物理删除 | 不可恢复，需谨慎授权 | 生命周期任务，不是治理专用节点 |
| `fileAuth` | 批量给用户授予文件访问权 | 权限副作用 | 质量/资产报告授权 |
| `chartImage` | 数据集生成 bar/pie/line 图片 | 数据全量进入图表；返回文件数据 | 质量看板/报表 |
| `toPdf` | doc/docx/xls/xlsx/ofd 等转 PDF | 外部转换依赖；可批量 | 报告发布 |
| `ftpUpload` | 通过资源化 FTP 上传文件 | 外部副作用、路径模板 | 交换/发布 |
| `ftpDownload` | 通过资源化 FTP 下载文件 | 外部 IO、文件名模板 | 采集/交换 |
| `fileCheck` | 文件大小、XML Schema、图片尺寸、文本模板、可读性检查 | 规则表达式或 XSD 文件；异常/格式限制 | 接入前质量门禁 |
| `fileMerge` | 当前主要合并 PDF | 全量文件处理 | 报告归档 |
| `csvRead` | CSV 字符集、表头、列映射读取 | 全量内存；非法行处理依赖实现 | 规则/码表导入 |
| `csvWrite` | 列表/对象导出 CSV | 文件生成 | 质量结果导出 |
| `objRead` | JSON/XML 文件解析 | 全量解析 | 交换接入 |
| `objWrite` | JSON/XML 文件生成，根节点/类型属性/数组扁平化 | 文件生成 | 结果交换 |
| `sqliteOut` | 单表/多表数据生成 SQLite 文件 | 数据全量装入临时库 | 离线交换/快照 |
| `sqliteIn` | 从 SQLite 单表/SQL/多表/全部表读取 | 文件 SQL 和全量内存边界 | 离线采集/测试样本 |

文件参数统一由 `OptNodeParamUtil.getFileParam` 解析：支持文件对象、文件 ID、应用文件路径等形式，并从上下文租户或应用资源取文件。文件数据不应直接放入普通 `bizData` 的深层大对象后再多次复制。

### 8.4 系统与平台数据（15）

| 类型 | 实现能力 | 关键约束/治理用途 |
| --- | --- | --- |
| `unitFilter` | 按属性、角色公式、表达式查询机构；可含子机构、用户、树 | `topUnit` 强制来自上下文；可用于治理组织范围 |
| `userFilter` | 按属性、角色公式、表达式查询用户 | 同上；质量整改分派/通知 |
| `userManager` | 用户 create/update/delete，用户机构关系，逻辑/物理删除 | 平台租户用户管理；不能当项目主数据 |
| `unitManager` | 机构 create/update/delete | 平台组织管理 |
| `userRoleM` | 用户角色关系 create/delete | 平台权限副作用 |
| `userUnitM` | 用户机构关系 create/update/delete | 平台权限副作用 |
| `userRoleQ` | 租户/应用角色查询 | 读取平台权限 |
| `userUnitQ` | 用户机构或机构用户查询 | 读取平台组织 |
| `dictionary` | 平台字典值/树查询 | `DataSetOptUtil` 也提供 `dict/dictTrans` 扩展函数；项目业务码表不应被强制放平台字典 |
| `notice` | 邮件/内部消息，系统或外部接收人 | 外部副作用；额外参数字符串长度限制 |
| `logWrite` | 平台业务日志 normal/compare，包含新旧值 | 业务日志不是 DDE 节点明细；内容需主动脱敏 |
| `logQuery` | 按租户和条件查询平台日志 | 可做审计查看，但不是项目治理事实表 |
| `serialNumber` | 平台序列号生成/预览，周期和模板 | 可用于项目编号，但状态在平台序列服务 |
| `sessionData` | 登录、登出、踢会话、修改会话数据 | 安全副作用，治理流程一般不应调用 |
| `workCalendar` | 工作日判断、区间计算、工作期限、节假日列表 | 整改 SLA/定时任务可复用 |

### 8.5 工作流（11）

| 类型 | 实现能力 | 关键约束/治理用途 |
| --- | --- | --- |
| `createFlow` | 创建流程实例并配置办件角色/机构/参数 | `topUnit` 和租户守卫；创建整改/审批流程 |
| `submitFlow` | 提交流程、绑定角色/机构 | 外部流程副作用 |
| `viewFlow` | 按流程实例查看定义/运行信息 | 后端已注册，当前 AI 模板漏列 |
| `taskManager` | 委托、收回、转办/分页管理任务 | 权限和流程状态约束 |
| `taskList` | 按用户、流程、任务类型分页查待办 | 结果可接整改台账页面 |
| `flowRuntime` | 设置流程变量、团队、机构等运行参数 | 运行状态副作用 |
| `flowScript` | 流程脚本/节点操作参数 | 脚本和流程上下文约束 |
| `flowDispatch` | 回退、收回、重置、加签前置节点 | 强流程管理副作用 |
| `flowStatus` | 停止/挂起/激活/删除流程或节点，更新状态 | 管理权限和状态机约束 |
| `flowQuery` | 流程/节点条件分页查询 | 后端已注册，模板漏列 |
| `flowStats` | 流程/节点按业务、应用、部门、状态、时间统计 | 后端已注册，模板漏列；可做整改统计 |

工作流节点已经能承担“发现 → 问题台账 → 整改 → 审核”的业务流程，不需要新增 `qualityIssue`、`assetLifecycle` 等领域算子。

## 9. 控制类型（7）

| 类型 | 引擎实现 | 影响 |
| --- | --- | --- |
| `start` | 初始化节点，返回成功状态 | 不产生业务数据 |
| `results` | 读取 `resultType` 并结束流程 | 决定 API 对外结果，不是普通算子 |
| `branch` | 对连线 expression 求值；按 stepOrder 选首个 true，否则 `else`，无匹配报 705 | 可以直接使用 `__last_return/__last_error`、数据集和表达式 |
| `cycle` | `forEach/range/traverseTree`，支持 `maxLoopTimes`、break/continue | 循环节点数据集每轮覆盖；循环体错误仍受全局策略影响 |
| `jumpCycle` | `break/continue` | 只改变循环控制 |
| `finishCycle` | 标记循环体结束 | 只改变循环控制 |
| `callModule` | 调用子 API，隔离请求参数栈，传递部分会话/请求上下文 | 子 API 结果作为调用节点数据集；子 API 错误转父流程状态 |

## 10. 当前基线中的开发约束清单

### 必须保持

- 第三方算子只依赖 `locode-platform-adaptor`；adaptor 只保留扩展契约及最小传递依赖，所有算法、流程执行、日志和资源实现放在 core；
- 节点业务数据仍通过 `putDataSet(nodeId, value)`，不要把状态字段塞进数据集；
- 节点执行状态仍返回 `ResponseData`，所有错误必须能被 `DataOptResult`、`__last_return`、`__last_error` 和 `branch` 观察；
- 规则表达式复用 `VariableFormula`，新增规则来源不能绕过受限表达式环境；
- `topUnit`、用户、请求和资源引用从 `DataOptContext` 获取，不能由节点参数覆盖；
- 数据库值使用命名参数，结构字段使用元数据/白名单；
- 大数据结果使用 `sqlQuery` 分页或离线文件，不能无界加载 JVM；
- 文件、连接、密钥使用资源引用，不能在 fixture 和日志中写明文凭据；
- 所有新节点同时更新后端注册、Gateway contract、fixture、AI 节点清单和静态校验。

### 当前必须先修复或明确

- 统一算子清单及版本；
- `query/update/sqlQuery/sqlWrite` 的输出形态、分页、主键回填、失败行和事务语义；
- `check` 的租户规则读取、输入规则、是否返回原数据还是失败明细；
- `desensitize` 的策略数据集、失败关闭和日志脱敏；
- 调试数据和 SQL 参数的敏感信息处理；
- `CallApiLog` 队列丢弃、节点计数与 API 总计之间的语义；
- 资源访问节点的统一数据范围/资源授权门禁。

## 11. 本步产出和下一步入口

本文件只回答“现有 DDE 真实有什么、怎么执行、哪些是硬约束”。下一步应基于本基线对原数据治理方案的每一个新增能力做三分决策：

1. 能由现有节点组合完成，不改节点；
2. 能由现有节点通过兼容增强完成，不新增类型；
3. 算法/资源边界明显不同，才新增最少的通用算子。

对应分析见《DDE 数据治理需求与现有算子差距分析（第二步）》。
