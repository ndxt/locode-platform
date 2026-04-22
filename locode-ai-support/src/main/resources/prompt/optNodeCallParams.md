# callParams 参数值提供方式规范

## 概述

`callParams` 是 DDE 业务操作节点（OptNode）中的调用参数对象，每个操作类型有不同的参数。参数值支持多种提供方式，通过 `__type__` 字段区分。

## 参数值类型

### 1. 常量值（无 `__type__`）

直接提供字符串、数字、布尔值等常量，原样返回。

```json
{
  "paramName": "常量字符串",
  "paramAge": 18,
  "paramFlag": true,
  "filterMap": {
    "column1": "这是一个Map常量",
    "column2": {
      "column3": "常量也是可以为任意格式的json",
      "column4": "嵌套常量"
    }
  }
}
```

### 2. 模板表达式（`__type__: "template"`）

值为模板表达式，运行时通过变量上下文进行模板转换。支持嵌入变量引用和表达式计算。

```json
{
  "paramName": {
    "__type__": "template",
    "value": "用户姓名：${userName}，年龄：${age}"
  },
  "paramName2": {
    "__type__": "template",
    "value": "=userName + age  + '=开头的为计算表达式'"
  },
  "paramName3": {
     "subAttr" : {
        "__type__": "template",
        "value": "=column1 + column2, 变量也是可以嵌套的，层次没有限制"
     },
    "subAttr2" : "字符串常量，和变量是可以混合的，互不影响"
  }
}
```

### 3. 变量引用（`__type__: "variable"`）

值为变量名，运行时从变量上下文中获取对应变量的值。通常用于引用数据集。

```json
{
  "paramName": {
    "__type__": "variable",
    "value": "dataSetName"
  }
}
```

### 4. JSON 字符串（`__type__: "json-string"`）

值为 JSON 格式的字符串，运行时解析为 JSON 对象或数组。适用于需要传递固定结构数据的场景。

```json
{
  "paramName": {
    "__type__": "json-string",
    "value": "[{\"key\":\"value\"}]"
  }
}
```

### 5. JSON 模板字符串（`__type__: "json-string-template"`）

值为包含模板表达式的 JSON 字符串，运行时先解析为 JSON，再进行模板转换。

```json
{
  "paramName": {
    "__type__": "json-string-template",
    "value": "{\"userId\":\"${userId}\",\"name\":\"${userName}\"}"
  }
}
```

### 6. 列表转Map（`__type__: "list-as-map"`）

值为 key-value 数组，运行时转换为 Map 对象。每项支持 `template`（模板表达式，优先级高于 value）和 `value`（递归解析的值）。

```json
{
  "paramName": {
    "__type__": "list-as-map",
    "value": [
      {
        "key": "fieldA",
        "value": "常量值"
      },
      {
        "key": "fieldB",
        "template": "${expression}"
      },
      {
        "key": "fieldC",
        "value": {
          "__type__": "variable",
          "value": "dataSetName"
        }
      }
    ]
  }
}
```

### 7. 文件引用（`__type__: "fileId"`）

值为文件ID的模板表达式，运行时解析为文件ID后加载文件内容。用于 `getFileParam` 和 `getFileListParam` 方法。

```json
{
  "paramName": {
    "__type__": "fileId",
    "value": "${fileId}"
  }
}
```

### 8. 赋值目标（`__type__: "rightValue"`）

值为变量名，用于指定赋值操作的目标变量。用于 `getRightValue` 方法。以 `__` 开头的变量（调用栈中的数据集）不能作为赋值对象。

```json
{
  "destParam": {
    "__type__": "rightValue",
    "value": "targetDataSet"
  }
}
```

赋值目标也支持简写形式，直接用字符串表示变量名：

```json
{
  "destParam": "targetDataSet"
}
```

### 9. 原始对象（`__type__: "raw"` 或无 `__type__` 的 JSONObject）

当 JSONObject 没有 `__type__` 字段或 `__type__` 为 `"raw"` 时，递归处理每个字段的值。

```json
{
  "paramName": {
    "field1": "常量值",
    "field2": {
      "__type__": "variable",
      "value": "dataSetName"
    }
  }
}
```

## 递归处理规则

- **JSONObject**：根据 `__type__` 字段判断类型并处理；无 `__type__` 时递归处理每个字段
- **JSONArray**：递归处理数组中的每个元素
- **基本类型**（字符串、数字、布尔值等）：原样返回

## 类型总结

| `__type__` 值 | 说明 | value 类型 | 运行时结果 |
|---|---|---|---|
| （无，直接常量） | 常量值 | String/Number/Boolean | 原样返回 |
| `template` | 模板表达式 | String（含 `${}` 占位符） | 模板转换后的值 |
| `variable` | 变量引用 | String（变量名） | 变量上下文中的值 |
| `json-string` | JSON 字符串 | String（JSON 格式） | 解析后的 JSON 对象/数组 |
| `json-string-template` | JSON 模板字符串 | String（含 `${}` 的 JSON） | 解析并模板转换后的 JSON |
| `list-as-map` | 列表转 Map | Array（key/value/template） | JSONObject（Map） |
| `fileId` | 文件引用 | String（文件ID 模板） | FileDataSet 文件对象 |
| `rightValue` | 赋值目标 | String（变量名） | LeftRightPair（变量名, 变量值） |
| `raw` 或无 | 原始对象 | JSONObject | 递归处理后的 JSONObject |
