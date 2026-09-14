# 表达式使用文档

本文档描述 DDE Java 后台当前实际支持的参数表达式、模板表达式、变量引用和 JSONTransformer 模板规则。内容以 `OptNodeParamUtil`、`BizModelJSONTransform`、`JSONTransformer`、`VariableFormula` 的运行结果为准；对应行为由 `OptNodeParamUtilExpressionTest` 和 `JsonTransformerTemplateTest` 覆盖。

> **权威文档分工（冲突时以下列为准）**：表达式语法 / 运算符 / `${}` 双场景语义见 [formula.md](formula.md)；JSON 模板转换（value/key 修饰符、循环）见 [JSONTransformer.md](JSONTransformer.md)；内置 + 扩展函数清单见 [funcDesc.md](funcDesc.md)；callParams `__type__` 包装层见 [optNodeCallParams.md](optNodeCallParams.md)。本文为**测试基准 + 用法补充**，与上述权威文档冲突时以权威文档为准。

## 1. 后台执行链路

业务节点参数统一从 `OptNode.callParams` 读取：

```text
OptNode.callParams
  -> OptNodeParamUtil.getParam / getMapParam / getStringParam / getFileParam / getLeftValue
  -> BizModelJSONTransform
  -> JSONTransformer / VariableFormula
  -> EmbedFunc 内置函数 + DataSetOptUtil.extendFuncs 扩展函数
```

常规参数走 `OptNodeParamUtil.getParam(...)`；文件参数走 `getFileParam(...)` / `getFileListParam(...)`；赋值目标走 `getLeftValue(...)`。`fileId`、`filePath`、`leftValue` 这类类型不能只看 `getParam(...)` 的结果，要看对应专用取参方法。

## 2. 变量上下文

表达式求值使用 `BizModelJSONTransform`。变量查找规则如下：

| 写法 | 含义 |
|---|---|
| `userName` | 从当前栈数据优先取字段，取不到再从根业务数据集取名为 `userName` 的数据 |
| `user.name` | 从根业务数据集 `user` 中取 `name` |
| `orders.__data_size` | 取数据集大小 |
| `__.` | 根业务数据对象 |
| `__.user.name` | 从根业务数据对象取 `user.name` |
| `__topUnit` | 当前 API 顶层单位 |
| `__local_lang` | 当前语言，默认 `zh_CN` |
| `__row_index` / `__row_count` | JSONTransformer 循环内当前行索引和总数 |

实现里的 `getVarValue` 支持 `.field` 和 `..field`，但当前通过 `${...}` / `VariableFormula` 解析时，`${.id}`、`${..id}` 的结果并不可靠。实际测试中当前行字段应写成 `${id}` 或 `=id`。父级行字段不建议在模板表达式里直接依赖 `..field`，需要使用前应先补专门测试。

## 3. callParams 参数类型

### 3.1 常量值

没有 `__type__` 的字符串、数字、布尔值会原样返回。

```json
{
  "name": "Alice",
  "age": 18,
  "active": true
}
```

如果值是对象或数组，后台会递归处理其中的子值。因此无 `__type__` 的对象不是完全静态对象，而是“递归参数对象”。

### 3.2 template

`__type__: "template"` 会把 `value` 交给 `JSONTransformer.transformer(...)`。`value` 可以是字符串、对象、数组或任意嵌套 JSON。

字符串按首字符分派：

| 写法 | 行为 | 返回类型 |
|---|---|---|
| `@text` | 去掉首字符 `@` 后按字面量返回，不做表达式计算 | String |
| `=expr` | 计算 `expr` | 任意类型 |
| `#jsonPath` | 按 JSONPath 取值 | 任意类型 |
| 普通字符串 | 按模板字符串处理 `${expr}` | String |
| 空字符串 `""` | 返回 `null` | null |

示例：

```json
{
  "param": {
    "__type__": "template",
    "value": {
      "label": "user=${userName}, age=${age}",
      "total": "=price * quantity",
      "nameByPath": "#$.user.name",
      "nested": {
        "sum": "=column1 + column2",
        "text": "column=${column3}"
      }
    }
  }
}
```

测试输入中 `userName=Alice`、`age=18`、`price=12.5`、`quantity=4` 时，结果为：

```json
{
  "label": "user=Alice, age=18",
  "total": 50.0,
  "nameByPath": "Alice",
  "nested": {
    "sum": 12,
    "text": "column=C3"
  }
}
```

注意：当前模板替换对占位符前的单个空白不应作为格式保证。例如测试中 `"Hello ${userName}"` 的结果是 `"HelloAlice"`。需要稳定分隔符时，推荐写成 `"Hello:${userName}"`、`"Hello_${userName}"`，或在表达式结果中显式拼接空格。

### 3.3 variable

`__type__: "variable"` 直接把 `value` 整体作为表达式求值，不做字符串模板拼接。它适合返回对象、数组、数字、布尔等非字符串结果。

```json
{
  "userListParam": {
    "__type__": "variable",
    "value": "userList"
  },
  "totalParam": {
    "__type__": "variable",
    "value": "price * quantity"
  }
}
```

`variable` 可以理解为 `template` 中 `=expr` 的专用写法。

数组下标取属性时，变量表达式使用 `${array[0].attr}`；在 `template` 中使用 `=${array[0].attr}`，由前缀 `=` 进入表达式求值，再由 `${...}` 完整解析带下标的变量路径：

```json
{
  "byVariable": {"__type__": "variable", "value": "${array[0].attr}"},
  "byTemplate": {"__type__": "template", "value": "=${array[0].attr}"}
}
```

这两种写法均返回属性原值，不能将第二种写法省略 `=` 后的普通字符串插值视为同一条求值路径。本体生成切片的 `OilOutboundSubmitProjectionTest` 同时验证了这两种取值方式。

### 3.4 variable-template

`__type__: "variable-template"` 先把 `value` 当表达式求值，再把求得的对象继续交给 `JSONTransformer` 转换。

适用场景：变量本身保存的是一个模板对象，需要运行时二次转换。

### 3.5 json-string

`__type__: "json-string"` 把 `value` 当 JSON 字符串解析，解析后直接返回，不做模板转换。

```json
{
  "list": {
    "__type__": "json-string",
    "value": "[{\"key\":\"value\"}]"
  }
}
```

### 3.6 json-string-template

`__type__: "json-string-template"` 先把 `value` 当 JSON 字符串解析，再对解析后的 JSON 递归执行 JSONTransformer。

```json
{
  "user": {
    "__type__": "json-string-template",
    "value": "{\"name\":\"${userName}\",\"total\":\"=price * quantity\"}"
  }
}
```

结果中 `name` 为字符串，`total` 为数值。

### 3.7 list-as-map

`__type__: "list-as-map"` 把数组转换成 `JSONObject`。每个数组项包含 `key`，并可包含 `template` 或 `value`：

- 有 `template` 时优先使用 `template`，直接交给 JSONTransformer。
- 没有 `template` 时递归解析 `value`。

```json
{
  "headers": {
    "__type__": "list-as-map",
    "value": [
      {"key": "fieldA", "template": "name=${userName}"},
      {"key": "fieldB", "value": {"__type__": "variable", "value": "age + 1"}}
    ]
  }
}
```

### 3.8 raw

`__type__: "raw"` 或没有 `__type__` 的对象会递归处理每个字段。它不会阻止子字段继续解析。

### 3.9 fileId / filePath

文件参数应通过 `OptNodeParamUtil.getFileParam(...)` 或 `getFileListParam(...)` 获取。

```json
{
  "file": {
    "__type__": "fileId",
    "value": "${fileId}"
  }
}
```

`fileId` 的 `value` 会先按模板转换成实际文件 ID，再调用 `FileManager.loadFileContent(topUnit, fileId)`。

```json
{
  "file": {
    "__type__": "filePath",
    "value": "${filePath}"
  }
}
```

`filePath` 支持 `libraryId:folder/path/fileName` 形式；后台会拆成文件库、目录列表、文件名，再调用 `FileManager.getLastVersionFileByPath(...)`。

如果参数对象已直接包含 `fileName` 和 `fileContent`，后台会直接转成 `FileDataSet`，不调用远程文件服务。

### 3.10 leftValue

赋值目标必须通过 `OptNodeParamUtil.getLeftValue(...)` 获取。

```json
{
  "target": {
    "__type__": "leftValue",
    "value": "userName"
  }
}
```

结果是 `(变量名, 当前变量值)`。以 `__` 开头的调用栈变量不能作为赋值目标。

## 4. JSONTransformer 对象模板

### 4.1 value 修饰符

```json
{
  "literal": "@=not expression",
  "total": "=price * quantity",
  "name": "#$.user.name",
  "label": "user=${userName}"
}
```

结果：

```json
{
  "literal": "=not expression",
  "total": 50.0,
  "name": "Alice",
  "label": "user=Alice"
}
```

### 4.2 key 修饰符

| key 写法 | 行为 |
|---|---|
| 普通 key | 保留 key，递归转换 value |
| `=expr` | 计算表达式作为动态 key |
| `@key` | value 为对象时合并到当前对象；否则输出去掉 `@` 的 key |
| `#expr` | expr 返回集合后循环生成数组 |
| `$expr` | 当前实现也进入集合循环分支；建议优先使用 `#expr` |

动态 key 和合并示例：

```json
{
  "=fieldName": "${userName}",
  "@merged": {
    "city": "${city}",
    "age": "=age"
  },
  "@literalKey": "@literalValue"
}
```

在 `fieldName=displayName` 时结果为：

```json
{
  "displayName": "Alice",
  "city": "Nanjing",
  "age": 18,
  "literalKey": "literalValue"
}
```

### 4.3 循环

key 为 `#orders` 时，后台先计算表达式 `orders`，再把结果转成列表逐条压入栈。

```json
{
  "#orders": {
    "line": "${__row_index + 1}/${__row_count}:${id}:${__.user.name}",
    "amount": "=amount"
  }
}
```

结果是数组：

```json
[
  {"line": "1/2:O1:Alice", "amount": 10},
  {"line": "2/2:O2:Alice", "amount": 20}
]
```

循环内当前行字段推荐直接写字段名：`${id}`、`=amount`。不要在 `${...}` 中写 `${.id}`；当前实现测试结果不是目标字段值。

如果循环 value 为 `"."` 或空白，直接返回当前项：

```json
{"#userList": "."}
```

结果为原始用户列表。

### 4.4 嵌套循环

嵌套循环可以通过当前行字段继续取子列表：

```json
{
  "#orders": {
    "orderId": "${id}",
    "items": {
      "#items": {
        "sku": "${sku}",
        "index": "=__row_index",
        "count": "=__row_count"
      }
    }
  }
}
```

当前实现中 `${..id}` 在模板公式里没有按父级字段解析，测试结果为 `"."`。因此父级字段不要直接依赖 `..field` 写法；需要父子拼接时，建议在数据准备阶段把父级字段下推到子项，或为目标写专门单元测试确认。

### 4.5 空值处理

- 字符串 `""` 转换结果为 `null`。
- 对象字段转换结果为 `null` 时，该字段会被移除。
- 数组元素转换结果为 `null` 时，该元素会被跳过。

```json
{
  "removeMe": "=missingValue",
  "keep": "ok"
}
```

结果只保留 `keep`。

## 5. 常见建议

- 需要返回对象、数组、数字、布尔时，用 `variable` 或 `template` 的 `=expr` / `#jsonPath`。
- 普通模板字符串总是返回字符串，不适合传递原始数组或对象。
- 文件参数和赋值目标必须用专用方法读取，不要只看 `getParam(...)`。
- JSONPath 推荐写根路径 `#$.user.name`；在复杂嵌套中先用测试确认路径作用域。
- 文档或 prompt 中出现的 `.field`、`..field` 写法需要以当前后台测试为准；当前模板表达式里推荐当前行字段直接写字段名。
