# 控制节点

所属领域：dde。更新日期：2026-10-14；当前Java/Gateway合同为真源。保留调用表和阅读示例，原运行实现叙述由源码替代；算子全集不由旧章节数量限定。


控制节点用于管理 OptFlow 流程的执行逻辑,包括流程入口、结果返回、条件分支、循环处理以及子流程调用。

---

## 4.4.1 start -- 开始节点

### 功能说明

start 节点是每个 OptFlow 流程的入口点,标记流程执行的起始位置。每个流程有且仅有一个 start 节点。

### callParams

start 节点没有 callParams。它仅作为流程入口标记,不携带任何参数配置。

### 示例

```json
{
  "nodeId": "start_001",
  "nodeType": "start",
  "callParams": null
}
```

### 行为说明

- 流程引擎从 start 节点开始执行。
- start 节点的输入参数来源于 API 请求的外部传入参数,这些参数会被自动放入流程上下文(bizData)中。
- start 节点只有一条出边,连接到下一个执行节点。

---

## 4.4.2 results -- 结果节点

### 功能说明

results 节点用于定义流程的返回结果。通过 resultType 指定不同的返回模式,可以灵活控制 API 的响应格式。

### callParams 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|--------|------|------|------|
| `resultType` | string | 是 | 返回类型,可选值见下表 |
| `returnData` | string | 否 | 数据集引用,仅在 data/raw/file/error 类型下使用 |

**resultType 取值说明:**

| 值 | 说明 | 返回内容 |
|----|------|----------|
| `model` | 返回全部业务数据 | 返回 bizData 中的所有数据集合 |
| `state` | 返回状态信息 | 返回 `{code: 0, message: "ok"}` |
| `data` | 返回指定数据集 | 返回 returnData 引用的数据集(RETURN_OPT_DATA) |
| `raw` | 原始数据返回 | 将 returnData 引用的数据集直接返回,不做包装 |
| `file` | 返回文件 | 返回 FileDataSet 类型的文件数据 |
| `error` | 返回错误信息 | 从 returnData 数据集中构造 ResponseData 返回 |
| `dump` | 调试转储 | 返回 bizData + stackData 的完整快照(用于调试) |

### 示例

**示例 1: 返回全部业务数据**

```json
{
  "nodeId": "results_001",
  "nodeType": "results",
  "callParams": {
    "resultType": "model"
  }
}
```

返回值:

```json
{
  "code": 0,
  "message": "ok",
  "data": {
    "userInfo": { "name": "张三", "age": 30 },
    "orderList": [
      { "orderId": "A001", "amount": 100 }
    ]
  }
}
```

**示例 2: 返回指定数据集**

```json
{
  "nodeId": "results_002",
  "nodeType": "results",
  "callParams": {
    "resultType": "data",
    "returnData": "orderList"
  }
}
```

返回值仅包含 orderList 数据集的内容,被包装在 `data` 字段中。

**示例 3: 原始数据返回(不做包装)**

```json
{
  "nodeId": "results_003",
  "nodeType": "results",
  "callParams": {
    "resultType": "raw",
    "returnData": "fileContent"
  }
}
```

直接返回 fileContent 数据集的原始内容,不包裹在 `{code, message, data}` 结构中。适用于需要精确控制响应格式的场景,如返回二进制流或自定义 JSON。

**示例 4: 返回文件**

```json
{
  "nodeId": "results_004",
  "nodeType": "results",
  "callParams": {
    "resultType": "file",
    "returnData": "exportFile"
  }
}
```

返回 FileDataSet,引擎会自动设置正确的 Content-Type 和 Content-Disposition 头。

**示例 5: 调试转储**

```json
{
  "nodeId": "results_005",
  "nodeType": "results",
  "callParams": {
    "resultType": "dump"
  }
}
```

返回完整的 bizData(业务数据)和 stackData(栈数据),用于开发调试阶段排查问题。

**示例 6: 返回错误信息**

```json
{
  "nodeId": "results_006",
  "nodeType": "results",
  "callParams": {
    "resultType": "error",
    "returnData": "errorInfo"
  }
}
```

从 errorInfo 数据集中读取错误码和错误消息,构造 ResponseData 返回给客户端。

---

## 4.4.3 branch -- 分支节点

### 功能说明

branch 节点用于实现条件分支逻辑。与传统的 if-else 节点不同,branch 节点本身不携带条件表达式,条件定义在从该节点出发的各条出边(edge)的 `expression` 字段上。

### callParams

branch 节点没有 callParams。分支条件完全由出边的 expression 字段控制。

### 边表达式求值逻辑

branch 节点从流程上下文(bizData)中获取数据,依次对每条出边的 expression 表达式进行求值:

1. 引擎按出边的定义顺序依次评估每条边的 expression。
2. 当某条边的 expression 求值为 true 时,流程沿该边继续执行。
3. 如果所有条件边都不满足,则走默认边(expression 为空或未设置的边)。
4. 如果没有默认边且所有条件都不满足,流程报错终止。

表达式语法支持以下形式:

- **简单比较**: `age > 18`
- **字符串比较**: `status == "active"`
- **逻辑运算**: `score >= 60 && attendance > 0.8`
- **空值判断**: `name != null`
- **包含判断**: `role in ["admin", "manager"]`
- **数据集引用**: 使用 `bizData.datasetName.fieldName` 或简写形式

### 示例

```json
{
  "nodeId": "branch_001",
  "nodeType": "branch",
  "callParams": null,
  "outgoingEdges": [
    {
      "target": "vip_process",
      "expression": "userLevel >= 3"
    },
    {
      "target": "normal_process",
      "expression": "userLevel >= 1"
    },
    {
      "target": "reject_process",
      "expression": ""
    }
  ]
}
```

在上述示例中:
- 当 `userLevel >= 3` 时,流程走 `vip_process` 节点。
- 当 `userLevel >= 1` 且不满足上一条件时,走 `normal_process` 节点。
- 其余情况走 `reject_process` 节点(空表达式作为默认分支)。

**多层条件示例:**

```json
{
  "nodeId": "branch_002",
  "nodeType": "branch",
  "callParams": null,
  "outgoingEdges": [
    {
      "target": "approve_direct",
      "expression": "amount <= 1000 && department == \"IT\""
    },
    {
      "target": "manager_approve",
      "expression": "amount <= 50000"
    },
    {
      "target": "director_approve",
      "expression": ""
    }
  ]
}
```

---

## 4.4.4 cycle -- 循环节点

### 功能说明

cycle 节点用于实现循环处理逻辑,支持三种循环模式:forEach(遍历集合)、range(数值范围)和 traverseTree(遍历树形结构)。循环体的结束由 finishCycle 节点标记。

### callParams 参数说明

| 参数名 | 类型 | 必填 | 默认值 | 说明 |
|--------|------|------|--------|------|
| `cycleType` | string | 是 | -- | 循环类型: `forEach` / `range` / `traverseTree` |
| `loopObject` | string | 否 | -- | 数据集引用,forEach 和 traverseTree 模式下的遍历目标(source 为兼容旧版的别名) |
| `source` | string | 否 | -- | loopObject 的旧版别名,建议使用 loopObject |
| `rangeBegin` | number | 否 | 0 | range 模式的起始值(含) |
| `rangeEnd` | number | 否 | 0 | range 模式的结束值(不含) |
| `rangeStep` | number | 否 | 1 | range 模式的步长 |
| `traverseType` | string | 否 | "depthFirst" | traverseTree 模式的遍历方式: `depthFirst`(深度优先) / `breadthFirst`(广度优先) |
| `childrenField` | string | 否 | "children" | traverseTree 模式中子节点字段名 |
| `maxLoopTimes` | number | 否 | 10000 | 最大循环次数,防止死循环 |

### 模式一: forEach -- 遍历集合

遍历指定数据集中的每一个元素。在循环体内,当前元素可通过循环变量访问。

```json
{
  "nodeId": "cycle_forEach",
  "nodeType": "cycle",
  "callParams": {
    "cycleType": "forEach",
    "loopObject": "orderList",
    "maxLoopTimes": 10000
  }
}
```

**典型场景:** 对订单列表中的每个订单进行逐条处理,如计算折扣、发送通知等。

假设 bizData 中 orderList 的数据为:

```json
[
  { "orderId": "A001", "amount": 100 },
  { "orderId": "A002", "amount": 200 },
  { "orderId": "A003", "amount": 150 }
]
```

forEach 模式将依次迭代这三条记录,循环体内的节点可以访问当前迭代的元素。

### 模式二: range -- 数值范围循环

按数值范围进行循环,类似编程语言中的 `for(i=rangeBegin; i<rangeEnd; i+=rangeStep)`。

```json
{
  "nodeId": "cycle_range",
  "nodeType": "cycle",
  "callParams": {
    "cycleType": "range",
    "rangeBegin": 0,
    "rangeEnd": 10,
    "rangeStep": 2,
    "maxLoopTimes": 10000
  }
}
```

上述配置将产生 5 次循环,循环变量依次为 0、2、4、6、8。

**典型场景:** 批量生成分页查询,每页查 100 条,共查 N 页:

```json
{
  "callParams": {
    "cycleType": "range",
    "rangeBegin": 0,
    "rangeEnd": 5,
    "rangeStep": 1
  }
}
```

循环体内可根据当前循环索引计算 pageNo 进行分页查询。

### 模式三: traverseTree -- 遍历树形结构

对树形数据结构进行遍历,支持深度优先和广度优先两种方式。

```json
{
  "nodeId": "cycle_tree",
  "nodeType": "cycle",
  "callParams": {
    "cycleType": "traverseTree",
    "loopObject": "departmentTree",
    "traverseType": "depthFirst",
    "childrenField": "children",
    "maxLoopTimes": 50000
  }
}
```

假设 bizData 中 departmentTree 的数据为:

```json
{
  "deptId": "D001",
  "deptName": "总部",
  "children": [
    {
      "deptId": "D002",
      "deptName": "技术部",
      "children": [
        { "deptId": "D005", "deptName": "前端组", "children": [] }
      ]
    },
    {
      "deptId": "D003",
      "deptName": "市场部",
      "children": []
    }
  ]
}
```

- **深度优先(depthFirst)** 遍历顺序: 总部 -> 技术部 -> 前端组 -> 市场部
- **广度优先(breadthFirst)** 遍历顺序: 总部 -> 技术部 -> 市场部 -> 前端组

`childrenField` 指定子节点列表的字段名,默认为 `"children"`。如果树形数据使用其他字段名(如 `"subNodes"`、`"items"`),需要显式指定。

---

## 4.4.5 jumpCycle -- 跳过循环节点

### 功能说明

jumpCycle 节点用于在循环体内提前跳过当前迭代或终止整个循环,类似于编程语言中的 `continue` 和 `break` 语句。

### callParams 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|--------|------|------|------|
| `columnName` | string | 是 | 目标循环节点的 nodeId,指定要操作的循环 |
| `endType` | string | 是 | 跳过类型: `continue` / `break` |

**endType 取值说明:**

| 值 | 说明 |
|----|------|
| `continue` | 跳过当前迭代的剩余节点,直接进入下一次循环迭代 |
| `break` | 完全终止循环,继续执行 finishCycle 节点之后的节点 |

### 示例

**示例 1: continue -- 跳过不满足条件的元素**

```json
{
  "nodeId": "jumpCycle_001",
  "nodeType": "jumpCycle",
  "callParams": {
    "columnName": "cycle_forEach",
    "endType": "continue"
  }
}
```

通常与 branch 节点配合使用:

```
cycle_forEach (遍历 orderList)
  |
  v
branch_001 (判断 amount > 0)
  |
  +-- 条件不满足 --> jumpCycle_001 (continue,跳过当前订单)
  |
  +-- 条件满足 --> update_001 (处理订单)
  |
  v
finishCycle_001
```

**示例 2: break -- 发现目标后终止循环**

```json
{
  "nodeId": "jumpCycle_002",
  "nodeType": "jumpCycle",
  "callParams": {
    "columnName": "cycle_search",
    "endType": "break"
  }
}
```

典型场景: 在列表中搜索第一个满足条件的元素,找到后不再继续遍历。

---

## 4.4.6 finishCycle -- 结束循环节点

### 功能说明

finishCycle 节点标记循环体的结束位置。cycle 节点与 finishCycle 节点之间的所有节点构成循环体,每次迭代都会执行循环体内的全部节点。

### callParams

finishCycle 节点没有 callParams。

### 示例

```json
{
  "nodeId": "finishCycle_001",
  "nodeType": "finishCycle",
  "callParams": null
}
```

### 结构示意

```
cycle_forEach (开始循环)
  |
  v
node_A (循环体内节点 1)
  |
  v
node_B (循环体内节点 2)
  |
  v
finishCycle_001 (循环体结束,回到 cycle_forEach 判断是否继续)
  |
  v
node_C (循环结束后继续执行)
```

**注意事项:**

- cycle 节点与 finishCycle 节点必须成对出现。
- 如果循环体内有 branch 节点,确保所有分支路径最终都能到达 finishCycle 节点,否则可能导致流程异常。
- jumpCycle(continue) 会跳过当前迭代的剩余节点,直接回到 cycle 节点。
- jumpCycle(break) 会跳过剩余迭代,直接跳转到 finishCycle 节点之后继续执行。

---

## 4.4.7 callModule -- 调用子模块节点

### 功能说明

callModule 节点用于在当前流程中调用另一个已定义的 OptFlow API。通过该节点可以实现流程复用和模块化编排,将公共逻辑封装为独立的 API 模块。

### callParams 参数说明

callModule 的 callParams 实际上引用了目标 API 的配置信息。核心参数为 apiId,用于指定要调用的目标 API。

| 参数名 | 类型 | 必填 | 说明 |
|--------|------|------|------|
| `apiId` | string | 是 | 目标 OptFlow API 的唯一标识 |

### 示例

```json
{
  "nodeId": "callModule_001",
  "nodeType": "callModule",
  "callParams": {
    "apiId": "optflow_send_email_001"
  }
}
```

### 行为说明

1. 流程引擎根据 apiId 定位目标 OptFlow API 的定义。
2. 将当前流程上下文(bizData)中的相关数据作为输入参数传递给目标 API。
3. 执行目标 API 的完整流程。
4. 目标 API 执行完毕后,其输出结果会合并回当前流程的 bizData 中。
5. 当前流程继续执行 callModule 节点之后的节点。

**典型应用场景:**

- **公共校验逻辑**: 将数据校验封装为独立 API,多个流程共用。
- **通知服务**: 将邮件/短信发送封装为独立 API,各业务流程按需调用。
- **数据转换**: 将标准的数据格式转换封装为独立 API,避免重复配置。
- **权限检查**: 将权限验证逻辑封装为独立 API,在需要的地方统一调用。

**多层调用示例:**

```
主流程: order_process
  |
  v
callModule_001 (调用权限检查 API)
  |
  v
callModule_002 (调用库存校验 API)
  |
  v
update_001 (创建订单)
  |
  v
callModule_003 (调用发送通知 API)
```

**注意事项:**

- 避免循环调用(A 调用 B,B 又调用 A),否则会导致栈溢出。
- 调用层级不宜过深,建议不超过 5 层,以保证性能和可维护性。
- 子模块内部对 bizData 的修改会影响调用方的流程上下文,注意变量命名冲突。
