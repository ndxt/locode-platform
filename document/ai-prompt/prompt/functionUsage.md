# 函数使用文档

本文档描述表达式引擎可用函数。函数来源分两类：

- `centit-utils` 中 `com.centit.support.compiler.EmbedFunc` 的内置函数。
- locode 后台 `DataSetOptUtil.extendFuncs` 注册的业务扩展函数。

> **权威函数清单见 [funcDesc.md](funcDesc.md)**（83 内置 + locode 全局/工作流/校验扩展，已校正）。本文为**函数测试基准**（覆盖示例 + 已验证行为），与 funcDesc.md 冲突时以 funcDesc.md 为准（例如 `exp(a,b)` 两参即 a^b、`log(a,b)` 即 logₐb）。

表达式通过 `BizModelJSONTransform.attainExpressionValue(...)` 执行，可用于 `__type__: "variable"`、`__type__: "template"` 的 `=expr`、普通模板字符串 `${expr}`、JSONTransformer 动态 key 和循环 key。

相关行为由 `ExpressionFunctionTest` 覆盖；随机、当前时间、外部字典、文件服务等函数只断言稳定性质或在文档中说明运行前提。

## 1. 使用方式

```json
{
  "total": {
    "__type__": "template",
    "value": "=price * quantity"
  },
  "nextCode": {
    "__type__": "variable",
    "value": "nextValue(code)"
  },
  "label": {
    "__type__": "template",
    "value": "用户=${userName}, 编码=${nextValue(code)}"
  }
}
```

表达式可以访问变量、对象属性、数组、函数和运算符。整数运算的 Java 包装类型可能是 `Integer` 或 `Long`，调用方不要依赖具体包装类型，按 `Number` 处理更稳妥。

## 2. 数组和取值函数

| 函数 | 语法 | 返回 | 说明 |
|---|---|---|---|
| `getat` | `getat(index, value1, value2, ...)` | 任意 | 按索引取参数列表元素，测试覆盖 `getat(1, "A", "B") -> "B"` |
| `attr` | `attr(object, attrName)` | 任意 | 从对象/Map 中取属性，支持嵌套属性 |
| `setAttr` | `setAttr(object, attrName, value)` | 任意 | 设置对象属性；会修改传入对象，使用前建议单独测试副作用 |

示例：

```text
attr(user, "name")        -> "Alice"
getat(1, "A", "B", "C")   -> "B"
```

## 3. 条件和空值函数

| 函数 | 语法 | 说明 |
|---|---|---|
| `if` | `if(condition, trueValue, falseValue)` | 条件表达式为真返回第二个参数，否则返回第三个参数 |
| `nvl` | `nvl(value, fallback)` | value 为空时返回 fallback |
| `case` | `case(...)` | 多分支匹配，适合枚举映射；复杂参数建议先写测试 |
| `match` | `match(...)` | 匹配函数，具体参数按 `EmbedFunc` 实现 |
| `isempty` | `isempty(value...)` | 判断参数是否为空 |
| `isnotempty` | `isnotempty(value...)` | 判断是否存在非空参数 |

示例：

```text
if(score > 80, "pass", "fail")  -> "pass"
nvl(missingValue, "fallback")   -> "fallback"
isempty(missingValue)           -> true
isnotempty(userName)            -> true
```

## 4. 数学函数

| 函数 | 语法 | 说明 |
|---|---|---|
| `byte` | `byte(value, position)` | 取数字或字符串指定位置 |
| `max` / `min` | `max(a,b,...)` / `min(a,b,...)` | 最大/最小值 |
| `round` | `round(number, scale)` | 四舍五入 |
| `floor` / `ceil` | `floor(number)` / `ceil(number)` | 向下/向上取整 |
| `int` / `integer` | `int(value)` / `integer(value)` | 转整数 |
| `frac` | `frac(number)` | 取小数部分 |
| `log` / `ln` | `log(number)` / `ln(number)` | 对数 |
| `sin` / `cos` / `tan` / `ctan` | `sin(x)` 等 | 三角函数 |
| `exp` | `exp(x)` / `exp(a, b)` | 一参返回 eˣ；两参返回 a^b，已验证 `exp(2, 3) -> 8` |
| `sqrt` | `sqrt(number)` | 平方根 |

示例：

```text
max(1, 10, 3)     -> 10
min(1, 10, 3)     -> 1
round(3.14159, 2) -> 3.14
sqrt(16)          -> 4
log(100)          -> 2
```

## 5. 聚合统计函数

| 函数 | 语法 | 说明 |
|---|---|---|
| `sum` | `sum(value...)` | 求和 |
| `ave` | `ave(value...)` | 平均值 |
| `count` | `count(value...)` | 参数个数 |
| `countnotnull` | `countnotnull(value...)` | 非空参数个数 |
| `countnull` | `countnull(value...)` | 空参数个数 |
| `stddev` | `stddev(value...)` | 标准差 |
| `distinct` | `distinct(value...)` | 去重 |

示例：

```text
sum(1, 2, 3)             -> 6
ave(1, 2, 3)             -> 2
count(1, null, "")       -> 3
countnotnull(1,null,"x") -> 2
countnull(1,null,"x")    -> 1
```

## 6. 字符串函数

| 函数 | 语法 | 说明 |
|---|---|---|
| `strlen` | `strlen(string)` | 字符串长度 |
| `concat` / `strcat` | `concat(a,b,...)` | 拼接字符串 |
| `capital` | `capital(string)` | 当前测试 `capital("ord0001") -> "ORD0001"` |
| `upcase` / `lowcase` | `upcase(s)` / `lowcase(s)` | 大小写转换 |
| `substr` | `substr(s, start, length)` | 截取字符串 |
| `lpad` / `rpad` | `lpad(s, len, pad)` | 左/右补齐 |
| `find` | `find(s, part)` | 查找子串位置 |
| `frequence` | `frequence(...)` | 频率统计，边界行为建议补测试 |
| `split` | `split(s, separator)` | 当前返回 `String[]`，不是 `List` |
| `replace` | `replace(s, search, replacement)` | 替换字符串 |
| `getpy` | `getpy(text, mode?)` | 中文拼音/首字母，需要中文拼音库支持 |

示例：

```text
strlen("hello")              -> 5
concat("a", "b", "c")        -> "abc"
upcase("abc")                -> "ABC"
lowcase("ABC")               -> "abc"
substr("hello", 1, 3)        -> "ell"
lpad("12", 4, "0")           -> "0012"
rpad("12", 4, "0")           -> "1200"
split("a,b", ",")            -> String[]{"a", "b"}
replace("hello world","world","java") -> "hello java"
```

## 7. 正则函数

| 函数 | 语法 | 说明 |
|---|---|---|
| `regexmatch` | `regexmatch(pattern, value)` | 是否匹配 |
| `regexmatchvalue` | `regexmatchvalue(pattern, value, groupIndex?)` | 返回匹配分组 |
| `regexmatchgroups` | `regexmatchgroups(pattern, value)` | 返回匹配分组集合 |

示例：

```text
regexmatch("^A.*", userName)                       -> true
regexmatchvalue("name=(\\w+)", "name=Alice", 1)    -> "Alice"
```

在 JSON 字符串中写正则时注意反斜杠需要按 JSON 再转义一层。

## 8. 日期时间函数

| 函数 | 语法 | 说明 |
|---|---|---|
| `today` | `today()` | 当前日期时间，返回 `java.util.Date` |
| `currentDate` | `currentDate()` | 当前日期，返回 `Date` |
| `currentDatetime` | `currentDatetime()` | 当前日期时间，返回 `Date` |
| `currentTimestamp` | `currentTimestamp()` | 当前时间戳 |
| `toDate` | `toDate(value, pattern?)` | 转日期 |
| `formatdate` | `formatdate(date, pattern)` | 格式化日期 |
| `day` / `month` / `year` | `day(date)` 等 | 取日期部分 |
| `week` / `weekday` | `week(date)` / `weekday(date)` | 周相关信息 |
| `dateinfo` | `dateinfo(field, date)` | 按字段取日期信息 |
| `dayspan` / `timespan` | `dayspan(a,b)` 等 | 时间差 |
| `addtime` | `addtime(date, span)` | 增加时间 |
| `adddays` / `addmonths` / `addyears` | `adddays(date,n)` | 日期加减 |
| `truncdate` | `truncdate(date, field?)` | 截断日期 |
| `lastofmonth` | `lastofmonth(date)` | 月末日期 |

示例：

```text
formatdate(toDate("2026-06-23"), "yyyy-MM-dd")          -> "2026-06-23"
formatdate(adddays(toDate("2026-06-23"), 1), "yyyy-MM-dd")  -> "2026-06-24"
formatdate(addmonths(toDate("2026-06-23"), 1), "yyyy-MM-dd") -> "2026-07-23"
formatdate(addyears(toDate("2026-06-23"), 1), "yyyy-MM-dd")  -> "2027-06-23"
year(toDate("2026-06-23"))  -> 2026
month(toDate("2026-06-23")) -> 6
day(toDate("2026-06-23"))   -> 23
```

## 9. 类型转换函数

| 函数 | 语法 | 说明 |
|---|---|---|
| `toString` | `toString(value)` | 转字符串 |
| `toJsonString` | `toJsonString(value)` | 转 JSON 字符串 |
| `toUrlString` | `toUrlString(value)` | 转 URL 参数字符串 |
| `toObject` | `toObject(jsonString)` | JSON 字符串转对象 |
| `toNumber` | `toNumber(value)` | 转数字 |
| `toByteArray` | `toByteArray(value)` | 转字节数组 |

示例：

```text
toString(123)                     -> "123"
toNumber("123")                   -> 123
toObject("{\"a\":1}")             -> Map/JSONObject
toJsonString(toObject("{\"a\":1}")) -> "{\"a\":1}"
toByteArray("abc")                -> byte[]{97,98,99}
```

## 10. 编码和加密函数

| 函数 | 语法 | 说明 |
|---|---|---|
| `hash` | `hash(data, algorithm, encodingOrSecret?, encoding?)` | 哈希/HMAC |
| `encode` | `encode(data, encoding)` | 编码 |
| `decode` | `decode(data, encoding)` | 解码 |

示例：

```text
encode("abc", "HEX")      -> "616263"
decode("616263", "HEX")   -> byte[]{97,98,99}
hash("abc", "MD5", "HEX") -> 非空哈希字符串
```

`decode` 的返回值可能是字节数组，不一定直接返回字符串。

## 11. 工具函数

| 函数 | 语法 | 说明 |
|---|---|---|
| `random` | `random()` / `random(max)` / `random(type,param)` | 随机数/随机字符串，测试只断言范围和类型 |
| `eval` | `eval(expression)` | 对字符串表达式二次求值 |
| `nextValue` | `nextValue(value)` | 下一个值 |
| `prevValue` | `prevValue(value)` | 上一个值 |

示例：

```text
eval("column1 + column2") -> 12
random(10)               -> [0, 10) 范围内数字
```

### nextValue / prevValue

`nextValue` 和 `prevValue` 来自 `EmbedFunc`，当前函数表中注册为：

```text
nextValue(value)
prevValue(value)
```

处理规则：

| 输入类型 | nextValue | prevValue |
|---|---|---|
| 整数/整数数字字符串 | 加 1，返回整数数字类型 | 减 1，返回整数数字类型 |
| 浮点数 | 加 1，返回浮点数字类型 | 减 1，返回浮点数字类型 |
| `Date` / `LocalDateTime` / `LocalDate` | 加 1 天 | 减 1 天 |
| 其他字符串 | 调用 `StringBaseOpt.nextCode` 字符进位 | 调用 `StringBaseOpt.prevCode` 字符退位 |

已验证示例：

```text
nextValue(123)                                      -> 124
prevValue(123)                                      -> 122
nextValue(3.14)                                     -> 4.14
nextValue("000AZZZ")                                -> "000BAAA"
nextValue("ORD0001")                                -> "ORD0002"
prevValue("ORD0002")                                -> "ORD0001"
formatdate(nextValue(toDate("2026-06-23")), "yyyy-MM-dd") -> "2026-06-24"
formatdate(prevValue(toDate("2026-06-23")), "yyyy-MM-dd") -> "2026-06-22"
```

注意：字符串形式的日期不会自动按日期加减；需要先用 `toDate(...)` 转为日期。纯数字字符串可能被当数字处理，前导零可能丢失；需要保留编码位数时，建议包含非数字前缀，如 `"NO000200"`。

## 12. locode 扩展函数

除 `loadFile` 外，这些函数由 `DataSetOptUtil.extendFuncs` 静态注册；`loadFile` 由
`BizOptFlowImpl.init()` 在运行期注册到同一函数表。它们都不属于 `EmbedFunc` 原生函数。

| 函数 | 语法 | 说明 | 测试策略 |
|---|---|---|---|
| `uuid` | `uuid()` | 返回 32 位 UUID 字符串；已废弃，推荐 `random("str","uuid")` | 断言非空 |
| `sha256` | `sha256(value)` | 稳定 SHA-256 摘要；字符串按 UTF-8 计算，非字符串按对象键排序后序列化为 JSON（保留数组顺序）；返回 64 位小写十六进制，空值或无参数返回 null | 标准向量：`sha256("abc") -> ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad` |
| `dict` | `dict(catalog, value, field?, keepNull?)` | 字典值/编码转换，依赖 `CodeRepositoryUtil`、`topUnit`、语言 | 文档说明，不做无仓库强测 |
| `dictTrans` | `dictTrans(catalog, expression)` | 字典表达式转换，依赖字典仓库 | 文档说明，不做无仓库强测 |
| `size` | `size(value)` | Collection/Map/数组返回长度，其他非空对象返回 1 | 已测试 `size(numbers) -> 4` |
| `fileToText` | `fileToText(file)` | 通过 Tika 从文件或文件 Map 提取文本 | 断言可调用且返回字符串；具体内容依赖文件类型/Tika |
| `loadFile` | `loadFile(fileId)` | 运行期由 `BizOptFlowImpl.init()` 注册，依赖 `FileManager` | 文档说明，不做无服务强测 |

`fileToText` 支持传入包含 `fileName` 和 `fileContent` 的 Map/FileDataSet。纯字符串不是稳定的文件输入，实际提取内容取决于 `FileIOOpt` 和 Tika。

## 13. 函数清单

当前 `centit-utils-JDK17-SNAPSHOT.jar` 中通过反射确认的内置函数包括：

```text
getat, byte, capital, if, nvl, case, match,
regexmatch, regexmatchvalue, regexmatchgroups,
max, min, ave, count, countnotnull, countnull, sum, stddev, distinct,
round, floor, ceil, strlen, concat, strcat, isempty, isnotempty,
log, ln, sin, cos, tan, ctan, exp, sqrt,
upcase, lowcase, substr, lpad, rpad, find, frequence, split, replace,
int, integer, frac,
today, currentDate, currentDatetime, currentTimestamp,
day, month, year, week, weekday, formatdate, dateinfo,
dayspan, timespan, addtime, adddays, addmonths, addyears,
truncdate, lastofmonth,
toDate, toString, toJsonString, toUrlString, toObject, toNumber, toByteArray,
attr, setAttr, getpy, random, hash, eval, encode, decode,
nextValue, prevValue
```

加上 locode 扩展函数：

```text
uuid, sha256, dict, dictTrans, size, fileToText, loadFile
```

## 14. 使用建议

- 对返回类型敏感的参数，优先用 `=expr` 或 `variable`，不要用普通模板字符串。
- 对整数结果只依赖 `Number`，不要依赖 `Integer`/`Long` 的具体包装类型。
- 随机、当前时间、字典、文件提取等函数不要写死结果，只校验类型、范围或依赖环境。
- 文档中的边界行为如果未被测试覆盖，新增业务使用前应补一条最小单元测试。
