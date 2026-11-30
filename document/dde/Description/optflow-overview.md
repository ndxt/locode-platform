# OptFlow 概述与数据结构

所属领域：dde。更新日期：2026-10-14；当前Java/Gateway合同为真源。保留调用表和阅读示例，原运行实现叙述由源码替代；算子全集不由旧章节数量限定。


## 4.1.1 整体架构

OptFlow 引擎采用分层架构，从上到下分为 API 入口层、流程引擎层和数据模型层：

```
HTTP请求 / 定时任务 / 消息触发
          |
          v
   RunOptApiImpl.callOptApi()        <-- API入口层：缓存判断、日志记录、事务管理
          |
          v
   BizOptFlowImpl.run()              <-- 流程引擎层：创建 BizModel，获取 DataOptStep
          |
          v
   BizOptFlowImpl.runInner()         <-- 初始化 BizModel，设置上下文参数
          |
          v
   BizOptFlowImpl.runModule()        <-- 执行循环：逐节点驱动执行
          |
          v
   BizOptFlowImpl.runStep()          <-- 步骤分发：根据节点类型调用不同处理函数
          |
     +---------+---------+----------+-----------+----------+
     |         |         |          |           |          |
 returnResult calcBranch runCycle  moduleSch  runOneStep  ...
  (返回)     Step(分支) (循环)   edule(模块)  Opt(通用)
```

**关键类职责：**

| 类名 | 职责 |
|------|------|
| `RunOptApiImpl` | API 调用入口。负责结果缓存（Redis）、日志记录、事务提交/回滚、定时任务时间更新 |
| `BizOptFlowImpl` | 流程执行引擎。管理所有操作组件（`allOperations`），驱动节点逐步执行 |
| `BizModel` | 中央数据存储。维护 `bizData`（节点数据集）和 `stackData`（调用栈数据）两个核心 Map |
| `DataOptStep` | 步骤调度器。管理节点栈（`currentSteps`），处理参数依赖（P边）的入度计算，控制执行顺序 |
| `DataOptContext` | 运行时上下文。封装调用参数、运行模式、调试信息、日志级别、当前用户等 |
| `BizModelJSONTransform` | 变量解析器。实现 `JSONTransformDataSupport` 接口，为 `callParams` 解析提供变量查找和表达式求值能力 |
| `OptNode` | 节点描述。封装节点元信息（id/type/name），核心方法 `fetchValue()` 实现 callParams 的运行时解析 |
| `DataOptResult` | 执行结果。记录返回数据、错误列表、结果类型 |

## 4.1.2 执行流程详解

### 入口流程

`RunOptApiImpl.callOptApi()` 是所有 API 调用的统一入口：

1. **缓存判断**：如果 API 为 GET 类型且配置了 `bufferFreshPeriod`，先尝试从 Redis 获取缓存结果。缓存键由 `OptApi:{apiId}:{排序后的参数JSON}` 经 MD5 生成。缓存过期时间支持分钟/小时/天三种粒度。
2. **创建上下文**：构建 `DataOptContext`，设置调用栈数据（请求参数、请求头、Cookie、会话用户等）。
3. **构建日志**：创建 `CallApiLog`，记录运行开始时间、请求参数、API信息。
4. **执行引擎**：调用 `bizOptFlow.run(optApiInfo, dataOptContext)`。
5. **事务管理**：`run()` 方法中，正常执行后调用 `commitAndRelease()` 提交事务并释放数据库连接；异常时调用 `rollbackAndRelease()` 回滚并释放。
6. **日志持久化**：在 `finally` 块中将执行日志写入数据库（调试断点模式除外）。

### runInner 初始化

`BizOptFlowImpl.runInner()` 完成三个初始化动作：

```java
BizModel bizModel = new BizModel();                    // 创建空的业务模型
bizModel.setCallStackData(dataOptContext.getCallStackData()); // 复制调用栈数据（__开头的键）
DataOptStep dataOptStep = optApiInfo.attainDataOptStep();    // 解析OptFlow JSON为节点图
dataOptContext.setExitWhenError(optApiInfo.getExitWhenError()); // 设置出错即退出策略
```

### runModule 主循环

`runModule()` 是一个 while 循环，持续从节点栈中取出节点执行，直到栈为空：

```java
dataOptStep.setStartStep();   // 将 type="start" 的节点压入栈
while (true) {
    if (dataOptStep.isEndStep()) {
        return;               // 栈空，执行结束
    }
    runStep(bizModel, dataOptStep, dataOptContext);  // 执行当前节点
}
```

### runStep 步骤分发

`runStep()` 根据节点类型（`type` 字段）分发到不同的处理函数：

| 节点类型 | 处理函数 | 说明 |
|----------|----------|------|
| `results` | `returnResult()` | 返回节点，设置最终返回结果并终止执行 |
| `branch` | `calcBranchStep()` | 分支节点，根据条件表达式选择后续路径 |
| `callModule` | `moduleSchedule()` | 模块调用，执行另一个 API 流程 |
| `cycle` | `runCycle()` | 循环节点，支持 forEach / range / traverseTree |
| 其他 | `runOneStepOpt()` | 通用操作节点，从 `allOperations` 查找并执行对应的 BizOperation |

### runOneStepOpt 通用节点执行

1. 弹出当前节点，调用 `dataOptStep.completeOptNode(nodeId)` 将后继节点压入栈（根据入度判断是否就绪）。
2. 从 `allOperations` Map 中按 `type` 查找 `BizOperation` 实例。
3. 调用 `opt.runOpt(bizModel, bizOptNode, dataOptContext)` 执行业务逻辑。
4. 如果执行抛出异常：
   - `exceptionAsError = true`：将异常转为 `ResponseData` 错误信息，记录到 `DataOptResult` 的错误列表中，继续执行。
   - `exceptionAsError = false`：直接向上抛出异常，触发事务回滚。
5. 将执行结果通过 `bizModel.getOptResult().setStepResponse(nodeId, responseData)` 记录到结果中。

### completeOptNode 拓扑调度

`DataOptStep.completeOptNode(nodeId)` 是调度的关键。当节点执行完成后：

1. 查找从该节点出发的所有边（`linkMap.get(nodeId)`）。
2. 对每条边，检查目标节点的入度（`indegree`）：
   - **入度 <= 1**（只有一条参数依赖边指向它，或者只有时序依赖边）：目标节点直接压入执行栈。
   - **入度 > 1**（多条参数依赖边汇聚）：使用 `preparingNode` Map 记录剩余依赖数，每完成一条边则递减。当剩余数为 1 时（即当前边完成后），目标节点才压入执行栈。

这种机制确保了多数据源汇聚的节点在所有前置数据都就绪后才开始执行。

## 4.1.3 OptFlow JSON 结构

一个完整的 OptFlow 流程由 JSON 描述，包含 `nodes` 和 `edges` 两个数组：

```json
{
  "nodes": [
    {
      "id": "node_abc123",
      "type": "start",
      "name": "开始",
      "description": "流程入口",
      "exceptionAsError": true,
      "logLevel": "debug",
      "callParams": {},
      "position": { "x": 200, "y": 100 }
    }
  ],
  "edges": [
    {
      "id": "edge_xyz789",
      "label": "",
      "sourceNodeId": "node_abc123",
      "targetNodeId": "node_def456",
      "edgeType": "T",
      "expression": null,
      "stepOrder": null,
      "description": "",
      "layout": {
        "labelPoint": { "x": 280, "y": 540 },
        "pointsList": [ { "x": 216, "y": 540 }, { "x": 320, "y": 659 } ]
      }
    }
  ]
}
```

### 节点（nodes）字段说明

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `id` | String | 是 | 节点唯一标识，在同一个流程内不可重复。节点执行后，其输出数据以该 id 为键存入 `BizModel.bizData` |
| `type` | String | 是 | 节点操作类型。控制节点：`start`/`results`/`branch`/`cycle`/`finishCycle`/`jumpCycle`/`callModule`；操作节点：`sqlQuery`/`sqlRun`/`http`/`assignment`/`map` 等 |
| `name` | String | 否 | 节点名称，用于日志显示 |
| `description` | String | 否 | 节点描述，后台运行时不使用 |
| `exceptionAsError` | Boolean | 否 | 是否将运行异常转为错误结果而非抛出。默认 `true`。为 `true` 时异常被捕获并记录到 `DataOptResult.errorList`，流程可继续执行；为 `false` 时异常直接向上抛出，触发事务回滚 |
| `logLevel` | String | 否 | 节点日志级别。`"debug"` / `"info"` / `"error"`。实际日志是否输出取决于 API 级别的日志级别设置 |
| `callParams` | Object | 否 | 调用参数对象。不同操作类型有不同的参数结构。参数值支持9种提供方式（详见4.2节） |
| `position` | Object | 否 | 前端编辑器中的位置信息，运行时不使用 |

### 边（edges）字段说明

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `id` | String | 是 | 边的唯一标识 |
| `label` | String | 否 | 边的显示标签 |
| `sourceNodeId` | String | 是 | 起始节点ID |
| `targetNodeId` | String | 是 | 目标节点ID |
| `edgeType` | String | 否 | 依赖类型。`"T"` 表示时序依赖，也是省略时的默认值。`"P"` 表示参数依赖 |
| `expression` | String | 否 | 条件表达式。仅在分支节点（`branch`）的出边上有效。值为布尔表达式或特殊值 `"else"`（默认分支） |
| `stepOrder` | String | 否 | 分支计算优先级。在分支节点的多条出边上有效，数值越小优先级越高。引擎按 stepOrder 升序遍历，第一个表达式为 true 的分支胜出 |
| `description` | String | 否 | 连线描述 |
| `layout` | Object | 否 | 前端编辑器中的布局信息，运行时不使用 |

#### edgeType 详解

- **P（参数依赖）**：表示目标节点在逻辑上依赖起始节点的输出数据。P边会递增目标节点的入度（`indegree`）。当多条P边指向同一节点时，引擎会等待所有前置节点都执行完毕后才执行目标节点。这种机制用于数据汇聚场景，例如两个数据源通过P边同时连接到一个合并节点。
- **T（时序依赖）**：仅表示执行顺序关系。T边不影响目标节点的入度计算。适用于纯时序控制，例如"先执行A再执行B"但B并不直接使用A的数据。

Gateway 编辑器对两类连线都检查起点、终点和端口是否存在。只有参数依赖线还要求输出、输入端口类型一致，或至少一端为 `any`。

#### expression 与 stepOrder 的分支评估

当引擎执行到一个 `branch` 节点时，`calcBranchStep()` 方法的工作流程如下：

1. 获取该节点的所有出边（`linkMap.get(branchNodeId)`）。
2. 遍历所有具有非空且非 `"else"` 的 expression 的边：
   - 使用 `BizModelJSONTransform.attainExpressionValue(expression)` 计算表达式的值。
   - 如果已经找到一个匹配的分支，仅当当前边的 stepOrder 比已匹配边的 stepOrder 更小时才继续计算（优化性能）。
   - 如果计算结果为 true（通过 `BooleanBaseOpt.castObjectToBoolean` 转换），则将该边的目标节点压入执行栈，记录当前 stepOrder，标记 found = true。
   - 如果新匹配的边 stepOrder 更小，会替换之前匹配的节点（pop 旧节点，push 新节点）。
3. 如果步骤2中找到匹配的分支，直接返回。
4. 如果没有任何条件表达式匹配，遍历所有 expression 为 `"else"` 的边，取其目标节点作为默认分支。
5. 如果既没有条件匹配也没有 else 分支，抛出异常（错误码 705）。

**示例：**

```
branch 节点有三条出边：
  -> edge1: expression="score > 90", stepOrder="1", targetNodeId="nodeA"
  -> edge2: expression="score > 60", stepOrder="2", targetNodeId="nodeB"
  -> edge3: expression="else", targetNodeId="nodeC"

当 score = 95 时：edge1 匹配（stepOrder 最小且为 true），执行 nodeA
当 score = 75 时：edge1 不匹配，edge2 匹配，执行 nodeB
当 score = 40 时：edge1/edge2 都不匹配，执行 else 分支 nodeC
```

## 4.1.4 BizModel -- 中央数据存储

`BizModel` 是 OptFlow 引擎运行时的核心数据容器，每个 API 调用创建一个独立的 BizModel 实例。

### bizData -- 节点数据集

`bizData` 是一个 `Map<String, Object>`，键为节点 ID，值为该节点的输出数据。

```java
// 节点执行后写入数据
bizModel.putDataSet(nodeId, data);

// 其他节点通过 variable 类型的 callParams 引用数据
// BizModelJSONTransform.fetchRootData() 中：
Object currentDateSet = this.bizModel.getDataSet(dataSetName);
```

**数据引用路径语法：**

在 callParams 的 variable 类型或模板表达式中，可以通过路径语法访问嵌套数据：

| 路径 | 说明 | 示例 |
|------|------|------|
| `nodeId` | 获取节点的完整数据集 | `queryResult1` -> 返回整个查询结果数组 |
| `nodeId.fieldName` | 获取数据集中的某个字段 | `queryResult1.userName` -> 返回 userName 字段值 |
| `nodeId[0].name` | 通过数组索引访问 | `queryResult1[0].name` -> 返回第一行数据的 name |
| `nodeId.__data_size` | 获取数据集的大小（数组长度或集合大小） | `queryResult1.__data_size` -> 返回记录数 |

**特殊数据集：**

以 `__` 开头的键对应调用栈数据（stackData），而非节点输出数据：

| 键名 | 说明 |
|------|------|
| `__request_params` | HTTP 请求参数（GET 查询参数或 POST 表单参数） |
| `__request_body` | HTTP 请求体（JSON） |
| `__request_file` | HTTP 上传文件 |
| `__request_url_params` | URL 路径参数 |
| `__request_headers` | HTTP 请求头 |
| `__request_cookies` | HTTP Cookie |
| `__session_user` | 当前登录用户信息（UserInfo 对象） |
| `__session_login` | 当前登录信息（LoginInfo 对象） |
| `__module_params` | 模块调用时传入的请求参数 |
| `__api_info` | 当前 API 配置信息 |
| `__last_error` | 最近一次错误（ResponseData） |
| `__last_return` | 最近一个节点的返回结果（ResponseData） |
| `__queue_message` | 消息队列触发时的消息内容 |
| `__.xxx` | 访问整个 bizData Map（`__.` 后为空时返回全部 bizData） |

### stackData -- 调用栈数据

`stackData` 是一个 `Map<String, Object>`，存储跨节点共享的上下文信息。所有键必须以 `__` 开头。它通过 `BizModel.setCallStackData()` 从 `DataOptContext` 复制而来。

```java
// 获取堆栈数据
Object val = bizModel.getStackData("__request_params");

// 写入堆栈数据（键必须以 __ 开头）
bizModel.putStackData("__my_key", myValue);
```

### dumpStackData / restoreStackData -- 作用域隔离

`BizModel` 提供 `dumpStackData()` 和 `restoreStackData()` 方法用于保存和恢复 stackData 的快照。这一机制主要用于模块调用（callModule）的作用域隔离：

```java
// BizOptFlowImpl 中的 callModule 处理
Map<String, Object> stackData = bizModel.dumpStackData();  // 保存当前栈
moduleSchedule(bizModel, dataOptStep, dataOptContext);       // 执行子模块
bizModel.restoreStackData(stackData);                        // 恢复栈
```

这确保了子模块中的参数不会污染父模块的上下文。但注意 `bizData` 并未隔离 -- 子模块产生的数据集仍然存在于同一个 `bizData` 中（以子模块的 callModule 节点 ID 为键）。

## 4.1.5 BizModelJSONTransform -- 变量解析器

`BizModelJSONTransform` 实现了 `JSONTransformDataSupport` 接口，是 callParams 解析的核心。它维护一个内部栈结构，支持嵌套数据上下文（如循环中的当前迭代值）。

### getVarValue() 变量查找优先级

当通过变量名查找值时，按以下优先级依次查找：

1. **`__topUnit`**：特殊变量，返回当前租户的 topUnit。
2. **`__local_lang`**：特殊变量，返回当前语言设置（默认 `"zh_CN"`）。
3. **`__.xxx`**：以 `__.` 开头的路径，从 `bizModel.bizData` 的根级别开始查找。
4. **`..xxx`**：以 `..` 开头的路径，从栈的倒数第二层（父级上下文）查找。支持 `..__row_index`（父级循环索引）和 `..__row_count`（父级循环总数）。
5. **`.xxx`** 或 `xxx`：先从栈顶（当前上下文）查找，支持 `__row_index`（当前循环索引）和 `__row_count`（当前循环总数）。如果栈顶找不到，则从 `bizModel` 的根数据（bizData + stackData）查找。

### attainExpressionValue() 表达式求值

使用 `VariableFormula` 计算器解析并计算表达式字符串。支持数学运算、逻辑运算、函数调用等。扩展函数通过 `DataSetOptUtil.extendFuncs` 注册，例如 `loadFile` 函数。

### mapTemplateString() 模板转换

使用 `Pretreatment.mapTemplateStringAsFormula()` 处理包含 `${var}` 占位符的模板字符串，将占位符替换为对应变量的值。

## 4.1.6 控制流详解

### 循环节点（cycle）

循环节点支持三种循环模式，通过 callParams 中的 `cycleType` 指定：

#### forEach 模式（默认）

遍历一个集合或数组中的每个元素：

```json
{
  "type": "cycle",
  "callParams": {
    "cycleType": "forEach",
    "loopObject": {
      "__type__": "variable",
      "value": "queryResult"
    },
    "maxLoopTimes": 10000
  }
}
```

- `loopObject`：指定要遍历的数据集引用。运行时通过 `CollectionsOpt.objectToList()` 将任意对象转为集合。
- 每次迭代，当前元素以循环节点的 ID 为键存入 `bizData`，循环体内的节点可通过该 ID 引用当前迭代值。
- 循环索引（`__row_index`，从0开始）和总数（`__row_count`）可通过 `BizModelJSONTransform` 的栈机制获取。

#### range 模式

按数值范围循环：

```json
{
  "type": "cycle",
  "callParams": {
    "cycleType": "range",
    "rangeBegin": 0,
    "rangeEnd": 10,
    "rangeStep": 1,
    "maxLoopTimes": 10000
  }
}
```

- `rangeBegin`、`rangeEnd`、`rangeStep` 均支持表达式求值。
- 如果 `rangeStep = 0`，自动修正为 1 或 -1（取决于方向）。
- 循环条件：`rangeStep > 0` 时 `iter < rangeEnd`；`rangeStep < 0` 时 `iter > rangeEnd`。

#### traverseTree 模式

遍历树形结构数据：

```json
{
  "type": "cycle",
  "callParams": {
    "cycleType": "traverseTree",
    "loopObject": {
      "__type__": "variable",
      "value": "treeData"
    },
    "traverseType": "depthFirst",
    "childrenField": "children",
    "maxLoopTimes": 10000
  }
}
```

- `traverseType`：`"depthFirst"`（深度优先，默认）或 `"breadthFirst"`（广度优先）。
- `childrenField`：子节点字段名，默认为 `"children"`。
- 引擎先将树展开为一维列表，再逐一迭代。

#### maxLoopTimes 安全机制

所有循环模式都有 `maxLoopTimes` 参数（默认 10000），当循环次数超过此限制时抛出异常，防止无限循环。

#### 跳出循环

循环体内可以放置 `jumpCycle`（跳出循环）节点：

```json
{
  "type": "jumpCycle",
  "callParams": {
    "endType": "break"
  }
}
```

- `endType = "break"`：完全跳出循环。
- `endType = "continue"`（默认）：跳过当前迭代的剩余节点，进入下一次迭代。

循环体以 `finishCycle`（结束循环）节点标记结束。引擎会自动找到对应的 `finishCycle` 节点。

### 模块调用（callModule）

callModule 节点用于在一个流程中调用另一个已发布的 API 流程：

```json
{
  "type": "callModule",
  "callParams": {
    "optApiId": "目标API的ID",
    "requestParams": {
      "__type__": "list-as-map",
      "value": [
        { "key": "param1", "value": "值表达式" }
      ]
    }
  }
}
```

执行流程：

1. **作用域隔离**：保存当前 `bizModel` 的 stackData 快照。
2. **解析参数**：获取 `optApiId` 和 `requestParams`。
3. **加载子API**：普通模式从 `OptApiInfoDao` 获取已发布版本；调试模式从 `OptApiDraftDao` 获取草稿版本。
4. **构建子上下文**：创建新的 `DataOptContext`，设置调用参数、继承父级的请求头/Cookie/会话信息、日志级别和运行模式。
5. **执行子流程**：通过 `runInner(subApiInfo, moduleOptContext)` 执行子 API。
6. **结果回写**：子流程的返回数据以 callModule 节点的 ID 为键存入 `bizModel.bizData`。
7. **恢复作用域**：恢复之前保存的 stackData 快照。

注意：子 API 内部的 bizData 变更不会影响父级（因为 `runInner` 创建了新的 `BizModel`），只有最终返回数据会通过 `putDataSet` 回写到父 BizModel。

### 分支节点（branch）

详见 4.1.3 节中"expression 与 stepOrder 的分支评估"部分。

### 返回节点（results）

返回节点根据 `resultType` 决定最终返回内容：

| resultType | 常量值 | 说明 |
|------------|--------|------|
| `"model"` | RETURN_RESULT_ALL_DATASET | 返回整个 bizData Map（所有节点的输出数据）。这是默认值 |
| `"state"` | RETURN_RESULT_STATE | 仅返回状态码和消息（`ResponseData.makeSuccessResponse()`），不包含数据。流程无错误时返回成功状态 |
| `"data"` | RETURN_RESULT_DATASET | 返回 `returnData` 参数指定的数据集，包装为标准响应格式 `{code, message, data}` |
| `"raw"` | RETURN_RESULT_ORIGIN | 返回 `returnData` 参数指定的数据集，直接作为响应体返回（不包装） |
| `"file"` | RETURN_RESULT_FILE | 返回 `returnData` 参数指定的文件，通过 `FileInfoOpt` 加载文件内容，以文件流方式响应 |
| `"error"` | RETURN_RESULT_ERROR | 返回 `returnData` 参数指定的错误信息，构造为 ResponseData 错误响应 |
| `"dump"` | RETURN_RESULT_INNER_DATA | 返回内部调试数据，包含完整的 bizData 和 stackData。仅用于调试 |

## 4.1.7 异常处理机制

OptFlow 引擎的异常处理分为两个层级：

### 节点级异常处理

在 `runOneStepOpt()` 中，每个操作节点执行时都可能抛出异常。节点配置中的 `exceptionAsError` 字段决定异常处理策略：

- **`exceptionAsError = true`（默认）**：异常被捕获，转换为 `ResponseData` 错误信息。`ObjectException` 会保留异常码和异常数据；其他异常记录异常类名和堆栈信息。错误信息通过 `bizModel.getOptResult().setStepResponse()` 记录到错误列表中，流程继续执行后续节点。
- **`exceptionAsError = false`**：异常直接向上抛出。在 `run()` 方法中被捕获，触发事务回滚（`rollbackAndRelease()`）。

### 流程级异常处理

在 `runStep()` 的末尾，如果 `exitWhenError` 为 true 且 `DataOptResult` 中存在错误记录：

1. 设置结果类型为 `RETURN_CODE_AND_MESSAGE`。
2. 清空执行栈（`setEndStep()`），终止后续节点执行。
3. 抛出 `ObjectException`（错误码 `ERROR_OPERATION`），由 `run()` 的 catch 块统一执行事务回滚。

`exitWhenError` 的值来自 API 配置（`OptApiInfo.exitWhenError`），通过 `DataOptContext.getExitWhenError()` 获取。该方法在值为 null 时默认返回 true。

## 4.1.8 调试支持

OptFlow 引擎内置断点调试能力，通过 `DataOptContext` 中的调试参数控制：

| 参数 | 类型 | 说明 |
|------|------|------|
| `runType` | String | `"D"` 为调试模式，`"N"` 为正常运行。调试模式下强制日志级别为 DEBUG |
| `debugId` | String | 断点节点 ID。执行到该节点时暂停并返回调试数据 |
| `breakStepNo` | Integer | 断点步骤号。执行步骤数达到此值时暂停。默认 -1（不启用） |

**调试模式下的特殊行为：**

1. **加载草稿**：调试模式从 `OptApiDraftDao` 加载 API 草稿，而非已发布版本。
2. **断点暂停**：每个节点执行后检查是否命中断点（通过 `debugId` 或 `breakStepNo`）。命中时返回包含以下信息的调试数据：
   - `stepNo`：当前步骤号
   - `currentNodeData`：当前节点的输出数据
   - `dump.allNodeData`：所有节点的输出数据（完整 bizData）
   - `dump.stackData`：当前调用栈数据
3. **不写日志**：调试断点模式下不将日志持久化到数据库。
4. **循环中断**：调试断点命中后，即使在循环体内，也会同时退出外层循环。

## 4.1.9 结果缓存

对于 GET 类型的 API，`RunOptApiImpl` 支持基于 Redis 的结果缓存：

- **缓存条件**：`taskType = "G"` 且 `bufferFreshPeriodType != -1` 且 `bufferFreshPeriod > 0`。
- **缓存键**：`MD5("OptApi:{apiId}:{排序后的参数JSON}")`。相同参数的请求共享缓存。
- **过期时间**：`bufferFreshPeriodType` 为 1 时按分钟、为 2 时按小时、为 3 时按天计算。
- **缓存范围**：仅缓存 `resultType == RETURN_OPT_DATA` 的结果（即 model 和 data 类型的返回）。
- **缓存透明性**：缓存命中时直接返回缓存数据，不再执行流程。请求参数中的 Cookie 和 Header 不参与缓存键计算。
