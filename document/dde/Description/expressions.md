# 表达式语法与使用

所属领域：dde。状态：当前实现与契约。更新日期：2026-10-14。
代码核验：2026-10-14；文档清理基线 `b9177d40d`。

## 表达式语法

> 对应源码：`centit-utils` 的 `com.centit.support.compiler.VariableFormula`（核心引擎）、`ConstDefine`（运算符常量）、`Lexer`（词法）、`OptStack`（优先级栈）、`Pretreatment`（模板渲染）、`VariableTranslate`（变量解析接口）。
>
> 本文描述 **DDE 节点参数表达式**（如 `map` fieldMap、`check` ruleFormula、`filter` 条件、`stat` 表达式）和 **JSONTransformer 的 `=expr` 求值**所共用的表达式语法。
>
> **边界（不要混淆）**：
> - JSON 模板转换（value/key 的 `${}` / `=expr` / `@` / `#` / `$` 修饰符）见 [JSONTransformer.md](json-transform.md)。
> - 内置函数清单（`if` / `round` / `substr` …）见 [funcDesc.md](functions.md)。
> - 参数驱动 SQL 的 `${变量名}` 是 **SQL 引擎占位符**（简单替换，不求值），见 [ParamDriverSql.md](parameter-driven-sql.md)，与本文档无关。
> - 权限表达式（`D(...)` / `R(...)`）见 [roleFormula.md](../../resource/Description/permission-expressions.md)，是独立 DSL，不走本文表达式引擎。

---

## 1. 最易踩坑：`${}` 的两种含义（必读）

`${}` 在两个场景语义完全不同，混用是最高频的错误来源：

### 场景 A —— 模板字符串里：`{expr}` 是「求值并拼入」
在 JSON 模板 / 模板字符串（由 `Pretreatment.mapTemplateStringAsFormula` 处理）中，`{expr}` 是**模板占位符**：对其中的 `expr` 做**表达式求值**，结果字符串化后拼进模板。
- **推荐用 `{expr}`**（省略 `$`）；`${expr}` 仍向前兼容支持，但新写法建议用 `{expr}` 以与表达式场景的 `${变量名}` 区分。
- `你好{name}` → `你好张三`
- `合计={price * qty}` → `合计=12`
- `编号:{'ISS-' + rowIndex}` → `编号:ISS-3` ✅（模板里 `{}` 内可写完整表达式）

### 场景 B —— 表达式里：变量名直接写；`${name}` 仅用于「特殊变量名」转义
在表达式求值场景（`map` fieldMap、`check` ruleFormula、`=expr`、函数参数），**变量名直接写**即可，引擎会自动识别并取值：
- `name`、`user.name`、`__request.param`、`__row_index`、`dept.name` → 直接写，正常取值。

`${name}` 是变量名的**转义/包裹写法**——仅当变量名含**中文、特殊符号、空格**等无法直接作为普通标识符的字符时，才需要用它把名字包起来：
- `${用户名}` → 变量名是中文
- `${特殊 变量}` → 变量名含空格
- 普通变量名（`name` / `user.name` / `__row_index` / `__request.param` 等）**一律直接写，不需要 `${}`**。

⚠️ `${...}` 内的内容会被当作**一个完整的变量名**去取值，**不会**对其中的内容做表达式求值：
- ❌ `${'ISS-' + rowIndex}` → 被当成查一个名叫 `'ISS-' + rowIndex` 的变量 → 查不到 → `null`
- ✅ `'ISS-' + rowIndex` → 直接写表达式，`+` 拼接得到 `"ISS-3"`

### 结论：字符串拼接要直接写表达式，不要包 `${}`
在表达式场景拼接字符串，**直接写表达式**（不要用 `${}` 包裹）：

| 写法 | 结果 | 说明 |
|---|---|---|
| `'ISS-' + rowIndex` | `"ISS-3"` | ✅ `+` 对字符串即拼接 |
| `leftKey + '-' + rightKey` | `"A1-B1"` | ✅ |
| `'a' \|\| b` | `"a"+b 的值` | ✅ `\|\|` 对非布尔也拼接 |
| `${'ISS-' + rowIndex}` | `null` | ❌ 被当变量名 |

> 一句话：**模板里 `${}` 是「求值拼串」，表达式里 `${}` 是「引用变量名」**。两处不要混用。

---

## 2. 字面量

| 类型 | 写法 | 示例 |
|---|---|---|
| 整数 | `123`、`-45` | `42` |
| 小数 | `3.14`、`.5` | `price * 0.8`（最多一个小数点） |
| 字符串 | 单引号 `'abc'`、双引号 `"abc"`、反引号 `` `abc` `` | `'男'` |
| 布尔 | `true` / `false`（不区分大小写） | `isActive && true` |
| null | `null` | `value == null` |

### 字符串反斜杠转义（重要坑）
单/双引号字符串内 `\` 是转义符：`\n`→换行、`\t`→制表符、`\r`→回车；**其他字符（含 `\` 本身）前缀的 `\` 会被丢弃**。所以：

| 想得到的字符串 | 表达式里应写 | 说明 |
|---|---|---|
| `abc` | `'abc'` | |
| 换行 | `'\n'` | |
| `\w+`（正则） | `'\\w+'` | **反斜杠必须双写**，否则 `\w` 变成 `w` |
| `C:\temp`（路径） | `'C:\\temp'` | 否则 `\t` 变成制表符 |

> 写正则（`regexmatch` / `regexmatchvalue`）或 Windows 路径时，**每个 `\` 都要写成 `\\`**。

---

## 3. 变量与属性访问

- 变量名规则：首字符为字母 / 下划线 / 中文；后续可含字母、数字、`_`、`.`、（SQL 模式下）`:`。
- **属性 / 下标访问一律用点分**：`dept.name`、`user.address.city`、`tags.0`（按下标取集合第一个）。词法层把 `a.b.c` 当作一个整体 token。
- ❌ 不支持 `a[i]` 方括号下标语法（方括号是构造 List 字面量）。
- 变量不存在时的行为取决于 `VariableTranslate` 实现（DDE 里通常返回 null）。

### DDE / JSONTransformer 中的作用域变量（业务层约定）
| 写法 | 含义 |
|---|---|
| `field` 或 `.field` | 当前栈顶（如 `map`/`filter` 当前行的字段） |
| `..field` | 外层循环项的字段 |
| `__.dataSetName.field` | 根数据集（BizModel.bizData） |
| `__row_index` / `__row_count` | 当前行索引 / 总行数 |
| `..__row_index` | 外层循环的行索引 |
| `__topUnit` / `__local_lang` | 顶级单位 / 语言 |

> ⚠️ `.field` / `..field` 在 `=expr` 表达式中可用；但**在 `${}` 模板占位符里写 `${.id}` 行为不稳定**，当前行字段建议直接写 `id` 或 `=id`。

---

## 4. 运算符

### 4.1 算术与拼接
| 运算符 | 语义 | 示例 |
|---|---|---|
| `+` | 数值加 / **字符串拼接** / 日期加天数 | `1+2`=3；`'a'+'b'`=`ab`；`'ISS-'+rowIndex` |
| `-` | 数值减 / 日期减 | `10-3`=7 |
| `*` | 乘 | `price*qty` |
| `/` | 浮点除 | `10/4`=2.5 |
| `%` 或 `MOD` | 取模（转 Long，除 0 返 null） | `10%3`=1 |
| `^` | **幂运算**（Math.pow，非异或） | `2^10`=1024.0 |
| `<<` | 数字左移 / **字符串去前 n 位** | `'abcdef'<<2`=`cdef`；`1<<4`=16 |
| `>>` | 数字右移 / **字符串去后 n 位** | `'abcdef'>>2`=`abcd` |

### 4.2 比较
| 运算符 | 语义 |
|---|---|
| `==` 或 `=` | 相等（**单 `=` 等同 `==`，不是赋值**） |
| `!=` 或 `<>` | 不等 |
| `>` `<` `>=` `<=` | 大小比较（字符串按字典序） |

### 4.3 逻辑
| 运算符 | 语义 | 注意 |
|---|---|---|
| `&&` 或 `AND` 或 `&` | 逻辑与 | **强制转 boolean，恒返回布尔**；空串/null/0 为 false |
| `\|\|` 或 `OR` 或 `\|` | 逻辑或（布尔）/ **字符串拼接（非布尔非空）** | 语义不对称，见下 |
| `!` 或 `NOT` | 一元非 | `!isActive` |

> **`&&` 与 `\|\|` 的不对称（务必注意）**：
> - `&&` 永远把操作数强制转 boolean，返回布尔值。
> - `||` 当两侧都是布尔时返回布尔；**当两侧都非空非布尔时返回字符串拼接**（`'a' || 'b'` → `"ab"`）；一侧为空/null 时返回另一侧（类似 coalesce）。
> - **两者都不短路**（两侧操作数都会被求值）。要短路判断请用 `if(cond, a, b)` 函数。`a != null && a.x > 0` 在 `a=null` 时不安全（第二项仍会求值）。

### 4.4 集合 / 模式匹配（关键字，不区分大小写）
| 关键字 | 语义 | 示例 |
|---|---|---|
| `IN` | 集合包含 | `'a' in ('a','b','c')` → true |
| `NOT IN` | 不在集合 | `'x' not in ('a','b')` → true |
| `LIKE` | 通配符匹配（`?` 单字符，`*` 任意长度） | `'abc' like 'a?c'` → true |
| `BETWEEN a AND b` | 范围 | `age between 18 and 65`（between 内的 `and` 是语法的一部分） |
| `IS NULL` / `IS NOT NULL` | 判空 | `userName is not null` |
| `XOR` | 布尔/数值异或；否则字符串拼接 | |

### 4.5 不支持的能力（重要）
- ❌ **不支持三元运算符 `?:`**。条件判断用函数 `if(cond, then, else)`。
- ❌ **不支持单 `=` 赋值**。`=` 就是 `==`（比较）。
- ❌ **`&` `|` 不是位运算**（等同 `&&` `||`）。`^` 是幂不是异或；位异或用 `XOR`。无位取反 `~`。
- ❌ 不支持方括号下标 `a[i]`。

### 4.6 优先级（高 → 低）与结合性
所有二元运算符**左结合**（同优先级先算左边，含 `^` 幂：`2^2^3 = (2^2)^3 = 64`）。

| 优先级 | 运算符 |
|:---:|---|
| 最高 | `!`（一元，右结合） |
| ↑ | `^` 幂 |
| | `IN` / `NOT IN`（特殊处理） |
| | `*` `/` |
| | `+` `-` `%` `MOD` `DBMOD` |
| | `<<` `>>` |
| | `>` `<` `>=` `<=` |
| | `==` `!=` `<>` `=` `LIKE` `BETWEEN` `IS` |
| | `&&` `AND` `&` |
| | `\|\|` `OR` `\|` |
| 最低 | `XOR` |

---

## 5. 函数调用

语法：`funcName(arg1, arg2, ...)`，支持嵌套。函数名不区分大小写。完整清单见 [funcDesc.md](functions.md)。

三个特殊函数（控制流，引擎内单独处理）：
- `if(cond, a, b)` —— **真正的短路**，只对被选中分支求值。条件为 null 时不进入任何分支，返回 null。（替代不可用的 `?:`）
- `case(...)` —— 多分支 switch。
- `eval(exprString)` —— 把字符串当新表达式动态求值。

其余函数（`round` / `substr` / `concat` / `nvl` / `regexmatch` / `today` …）见 [funcDesc.md](functions.md)。

---

## 6. null 参与运算

- `null + Number` → null；`null + 非Number(字符串)` → 那个非 Number 值。
- `null - 任何` → null。
- `x % 0`、`x % null` → null。
- 比较：null 视作最小，可参与 `>` `<` 比较。
- 用 `nvl(value, default)` 给默认值；用 `value is null` / `is not null` 判空。

---

## 7. 常用示例

> 假设上下文：`{userCode:'U001', userName:'张三', age:30, salary:8500.5, dept:{name:'研发'}, tags:['a','b','c'], rowIndex:3, isAdmin:false}`

| 类别 | 表达式 | 结果 |
|---|---|---|
| 算术 | `1 + 2 * 3` | `7` |
| 算术 | `(1 + 2) * 3` | `9` |
| 算术 | `10 / 4` | `2.5` |
| 算术 | `2 ^ 10` | `1024.0` |
| 算术 | `2 ^ 2 ^ 3` | `64.0`（左结合） |
| 比较 | `age > 18` | `true` |
| 比较 | `salary == 8500.5` | `true` |
| 逻辑 | `age > 18 && isAdmin` | `false` |
| 逻辑 | `age > 18 \|\| isAdmin` | `true` |
| 逻辑 | `!isAdmin` | `true` |
| 逻辑 | `'x' \|\| 'y'` | `"xy"`（非布尔拼接） |
| 条件 | `if(age >= 18, '成年', '未成年')` | `"成年"` |
| 拼接 | `'ISS-' + rowIndex` | `"ISS-3"` |
| 拼接 | `'姓名:' + userName + ',年龄:' + age` | `"姓名:张三,年龄:30"` |
| 属性 | `dept.name` | `"研发"` |
| 下标 | `tags.0` | `"a"` |
| 集合 | `'a' in ('a','b','c')` | `true` |
| 范围 | `age between 18 and 65` | `true` |
| 模式 | `'abc' like 'a?c'` | `true` |
| 判空 | `userName is not null` | `true` |
| 默认值 | `nvl(missing, '默认')` | `"默认"` |
| 函数 | `round(3.14159, 2)` | `3.14` |
| 函数 | `substr('123456', 2, 3)` | `"345"` |
| 函数 | `adddays(currentDate(), 7)` | 今日 +7 天 |
| 字符串位移 | `'abcdef' << 2` | `"cdef"` |

---

## 8. 已知坑速查

1. **变量名直接写，`${}` 仅用于特殊变量名（中文/符号/空格）**；**拼接不要包 `${}`**（`${'a'+b}` 会把 `'a'+b` 当变量名 → null，直接写 `'a' + b`）。
2. **没有 `?:`** —— 用 `if(cond, a, b)`。
3. **`=` 是 `==`** —— 不要写成赋值。
4. **`&` `|` 是逻辑与/或**（同 `&&` `||`），不是位运算；`^` 是幂。
5. **`||` 对非布尔是拼接**，`&&` 强制布尔；**两者都不短路**。
6. **`^` 左结合**：`2^2^3 = 64`，不是 256。
7. **正则/路径的 `\` 必须双写 `\\`**。
8. **下标用点分 `a.0`**，不是 `a[0]`。
9. **`.field` / `..field`** 在 `=expr` 里可用；但在 `${}` 模板里写 `${.id}` 不稳定，当前行字段建议直接写 `id` 或 `=id`。

## 配置位置与错误规避

本文档描述 DDE Java 后台当前实际支持的参数表达式、模板表达式、变量引用和 JSONTransformer 模板规则。内容以 `OptNodeParamUtil`、`BizModelJSONTransform`、`JSONTransformer`、`VariableFormula` 的运行结果为准；对应行为由 `OptNodeParamUtilExpressionTest` 和 `JsonTransformerTemplateTest` 覆盖。

> **权威文档分工（冲突时以下列为准）**：表达式语法 / 运算符 / `${}` 双场景语义见 [formula.md](expressions.md)；JSON 模板转换（value/key 修饰符、循环）见 [JSONTransformer.md](json-transform.md)；内置 + 扩展函数清单见 [funcDesc.md](functions.md)；callParams `__type__` 包装层见 [optNodeCallParams.md](call-params.md)。本文为**测试基准 + 用法补充**，与上述权威文档冲突时以权威文档为准。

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
