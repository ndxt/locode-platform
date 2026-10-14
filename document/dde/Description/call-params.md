# 节点调用参数求值

所属领域：dde。状态：当前实现与契约。更新日期：2026-10-14。
代码核验：2026-10-14；文档清理基线 `b9177d40d`。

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

> **易错警示：顶层裸字符串不做任何求值。** `"paramName": "=dataSet.field"`、
> `"paramName": "${dataSet.field}"`、`"paramName": "#$.user.name"` 都会**原样作为字符串传递**，
> 不会被当作表达式执行——`=expr` / `${expr}` / `#jsonPath` 语法只在 `__type__` 包装
> （`template` 等，见下）或无 `__type__` 的 JSONObject 内部字段中生效。要在参数中引用
> 上游数据集，必须写 `"paramName": {"__type__": "template", "value": "=dataSet.field"}`。

### 2. 模板表达式（`__type__: "template"`）

`value` 为模板，运行时基于变量上下文进行转换。转换规则与 JSONTransformer 一致（完整的 key/value 修饰符语法见 [JSONTransformer.md](json-transform.md)）。

当 `value` 为**字符串**时，按首字符分为三种求值方式：

| 写法 | 含义 | 返回类型 |
|---|---|---|
| 普通字符串（默认） | **模板字符串**：把 `{表达式}` 占位符计算后替换（也兼容 `${表达式}`），并与周围文字拼接 | **字符串** |
| `=expr`（以 `=` 开头） | **计算表达式**：把 `=` 之后的内容作为表达式求值 | **任意类型**（数值 / 布尔 / 对象 / 数组等） |
| `#jsonPath`（以 `#` 开头） | **JSONPath 提取**：按路径从变量上下文中取值，如 `#$.user.name` | 提取到的值（任意类型） |

> 要点：模板表达式**默认返回字符串**；当需要返回非字符串类型（数字、布尔、对象、数组等）时，必须用 `=` 开头的计算表达式，或 `#` 开头的 JSONPath。参见 [JSONTransformer.md](json-transform.md)。
>
> **`${}` 语义提示**：在 `template` 的 value（普通字符串）里，`${expr}` 是**模板占位符**（对 expr 求值并字符串化拼接）。但在 `=expr` 表达式内部，变量名**一般直接写**（`name` / `user.name`），`${name}` 仅用于变量名含中文/特殊符号/空格时的转义包裹（当变量名取值，不求值）。两者语义不同，详见 [formula.md](expressions.md)。

```json
{
  "paramName": {
    "__type__": "template",
    "value": "用户姓名：${userName}，年龄：${age}"
  },
  "paramTotal": {
    "__type__": "template",
    "value": "=price * quantity"
  },
  "paramList": {
    "__type__": "template",
    "value": "=${userList}"
  },
  "paramUserName": {
    "__type__": "template",
    "value": "#$.user.name"
  }
}
```

- `paramName`：普通模板字符串 → **字符串**，如 `"用户姓名：张三，年龄：18"`。
- `paramTotal`：`=` 计算表达式 → 数值，`price * quantity` 的求值结果。
- `paramList`：`=` 直接返回变量本身 → 原样返回 `userList`（数组/对象，类型不变，不转为字符串）。
- `paramUserName`：`#` JSONPath → 按 `$.user.name` 从变量上下文提取的值。

`value` 也可以是**嵌套的任意 JSON 结构**（对象、数组），其中每个字段都会按上述规则递归转换，层次没有限制：

```json
{
  "paramObj": {
    "__type__": "template",
    "value": {
      "sum": "=column1 + column2",
      "label": "合计：${column3}",
      "subAttr2": "字符串常量，与上面的计算字段互不影响"
    }
  }
}
```

### 3. 变量引用（`__type__: "variable"`）

`value` 为**表达式**，运行时在变量上下文中对该表达式求值并返回结果（任意类型）。

单个变量名是表达式的最简形式——即"只含一个变量的表达式"。因此 `variable` 同时支持**单个变量**和**任意复杂度的表达式**（运算、函数、属性访问等）。通常用于原样引用某个数据集（List / Map / 对象）。

> 与 `template` 的区别：`template` 的普通字符串会做模板拼接（默认返回字符串），而 `variable` 直接把整个 `value` 作为表达式求值，不做字符串拼接，适合原样取回对象/数组类型的值。可以把 `variable` 理解为 `template` 中 `=expr` 的专用快捷写法。

```json
{
  "paramName": {
    "__type__": "variable",
    "value": "dataSetName"
  },
  "paramUserList": {
    "__type__": "variable",
    "value": "userList"
  },
  "paramTotal": {
    "__type__": "variable",
    "value": "price * quantity"
  }
}
```

- `paramName` / `paramUserList`：单个变量名，原样返回变量上下文中对应的值（数据集 / 数组 / 对象，类型不变）。
- `paramTotal`：表达式 `price * quantity`，返回计算结果（数值）。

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

> **fieldMap 场景的行上下文**：`map` / `sqlWrite` 组件的 fieldMap 即此类型，且对输入**逐行**求值——
> `template` 里的裸变量名（如 `${nodeInstId}`）解析的是**当前行**的属性；要引用行外的数据集
> （如另一个节点的输出、批次号等全局值），必须加根前缀：`${__.dataSetName.field}`
> （`__.` 从 BizModel 根取数据集，见 [JSONTransformer.md](json-transform.md) §访问数据集）。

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

### 8. 赋值目标（`__type__: "leftValue"`）

值为变量名，用于指定赋值操作的目标变量。用于 `getLeftValue` 方法。以 `__` 开头的变量（调用栈中的数据集）不能作为赋值对象。

```json
{
  "destParam": {
    "__type__": "leftValue",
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
| `template` | 模板表达式 | String（`${}` / `=expr` / `#jsonPath`）或任意 JSON 结构 | 默认字符串；`=expr` / `#jsonPath` 返回任意类型 |
| `variable` | 变量引用 / 表达式 | String（表达式） | 表达式求值结果（任意类型） |
| `json-string` | JSON 字符串 | String（JSON 格式） | 解析后的 JSON 对象/数组 |
| `json-string-template` | JSON 模板字符串 | String（含 `${}` 的 JSON） | 解析并模板转换后的 JSON |
| `list-as-map` | 列表转 Map | Array（key/value/template） | JSONObject（Map） |
| `fileId` | 文件引用 | String（文件ID 模板） | FileDataSet 文件对象 |
| `leftValue` | 赋值目标 | String（变量名） | LeftRightPair（变量名, 变量值） |
| `raw` 或无 | 原始对象 | JSONObject | 递归处理后的 JSONObject |
