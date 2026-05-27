# 附录A：表达式内置函数参考

Locode 平台的表达式解释器（`VariableFormula`）内置了 80 余个函数，可用于校验规则（`ruleFormula`）、模板表达式、流程分支条件、字段映射等场景。本章按功能分类给出每个函数的语法、参数说明、返回值和使用示例。

---

## A.1 数组和取值函数

### getat(index, values...)

从可变参数列表中按索引取值。第一个参数为索引（从 0 开始），后续参数为候选值。支持负索引（-1 表示最后一个）。

- **参数**：`index` -- 整数索引；`values...` -- 任意数量的候选值
- **返回值**：索引对应位置的值，越界返回 `null`

```
getat(0, "苹果", "香蕉", "橘子")       --> "苹果"
getat(2, 10, 20, 30, 40)              --> 30
getat(-1, "甲", "乙", "丙")            --> "丙"
```

### attr(object, name)

获取对象的属性值。等价于反射调用 `object.name` 或 `object.getName()`。常用于从 JSON 对象中提取字段。

- **参数**：`object` -- 目标对象；`name` -- 属性名（字符串）
- **返回值**：属性值，不存在时返回 `null`

```
attr(userObj, "userName")             --> "张三"
attr(order, "amount")                 --> 1250.50
attr(jsonRow, "deptCode")             --> "D001"
```

### setAttr(object, name, value)

设置对象属性值，返回修改后的对象。仅对 JSON 对象（`JSONObject`）有效。

- **参数**：`object` -- 目标 JSON 对象；`name` -- 属性名；`value` -- 属性值
- **返回值**：修改后的 JSON 对象

```
setAttr(row, "status", "已审核")       --> row 中 status 被设为 "已审核"
setAttr(data, "total", sum(1,2,3))    --> data 中 total 被设为 6
setAttr(obj, "flag", true)            --> obj 中 flag 被设为 true
```

---

## A.2 数学运算函数

### byte(value, pos)

取数值或字符串中指定位置的字符（位值）。对数值取数字位；对字符串取字符位。

- **参数**：`value` -- 数值或字符串；`pos` -- 位置索引（从 0 开始）
- **返回值**：对应位置的字符（字符串形式）

```
byte(4321.789, 0)                     --> "1"（个位）
byte(4321.789, 3)                     --> "4"（千位）
byte("ABCDEFG", 2)                    --> "C"
```

### max(values...)

求所有参数中的最大值。参数可以为数组或集合，会自动展开。

- **参数**：`values...` -- 任意数量的数值
- **返回值**：最大值

```
max(1, 5, 3, 9, 2)                    --> 9
max(-10, 0, 10)                       --> 10
max(arr)                              --> 数组 arr 中的最大值
```

### min(values...)

求所有参数中的最小值。

- **参数**：`values...` -- 任意数量的数值
- **返回值**：最小值

```
min(3, 7, 1, 9)                       --> 1
min(0.5, 1.2, 0.3)                    --> 0.3
```

### round(number, precision)

四舍五入到指定小数位数。省略 `precision` 时取整。

- **参数**：`number` -- 数值；`precision` -- 保留小数位数（可选，默认 0）
- **返回值**：四舍五入后的数值

```
round(3.14159, 2)                     --> 3.14
round(3.14159)                        --> 3
round(2.5)                            --> 3
```

### floor(number, precision)

向下取整到指定小数位数。省略 `precision` 时取整。

- **参数**：`number` -- 数值；`precision` -- 保留小数位数（可选，默认 0）
- **返回值**：向下取整后的数值

```
floor(3.14159, 2)                     --> 3.14
floor(3.99)                           --> 3
floor(-3.14, 1)                       --> -3.2
```

### ceil(number, precision)

向上取整到指定小数位数。省略 `precision` 时取整。

- **参数**：`number` -- 数值；`precision` -- 保留小数位数（可选，默认 0）
- **返回值**：向上取整后的数值

```
ceil(3.14159, 2)                      --> 3.15
ceil(3.01)                            --> 4
ceil(3.0)                             --> 3
```

### int(number) / integer(number)

取数值的整数部分（向零截断）。

- **参数**：`number` -- 数值
- **返回值**：整数部分

```
int(12.34)                            --> 12
int(-12.34)                           --> -12
integer(99.99)                        --> 99
```

### frac(number)

取数值的小数部分。

- **参数**：`number` -- 数值
- **返回值**：小数部分

```
frac(12.34)                           --> 0.34
frac(-12.34)                          --> -0.34
frac(100)                             --> 0.0
```

### sin(x) / cos(x) / tan(x)

三角函数，参数为弧度制。

- **参数**：`x` -- 弧度值
- **返回值**：对应的三角函数值

```
sin(3.1415926 / 2)                    --> 1.0
cos(0)                                --> 1.0
tan(0.785398)                         --> 约 1.0（45度）
```

### ctan(x)

余切函数（实际为 `atan` 反正切）。

- **参数**：`x` -- 数值
- **返回值**：`Math.atan(x)` 的值

```
ctan(1)                               --> 0.785398...
ctan(0)                               --> 0.0
```

### log(x)

以 10 为底的常用对数。

- **参数**：`x` -- 正数
- **返回值**：`log10(x)` 的值

```
log(100)                              --> 2.0
log(1000)                             --> 3.0
```

### ln(x)

自然对数（以 e 为底）。

- **参数**：`x` -- 正数
- **返回值**：`ln(x)` 的值

```
ln(2.7182818)                         --> 约 1.0
ln(1)                                 --> 0.0
```

### exp(x)

以 e 为底的指数函数，返回 `e^x`。

- **参数**：`x` -- 指数
- **返回值**：`e^x` 的值

```
exp(1)                                --> 2.7182818...
exp(0)                                --> 1.0
```

### sqrt(x)

求平方根。

- **参数**：`x` -- 非负数值
- **返回值**：`x` 的平方根

```
sqrt(16)                              --> 4.0
sqrt(2)                               --> 1.4142135...
```

---

## A.3 字符串函数

### strlen(s)

获取字符串长度。

- **参数**：`s` -- 字符串
- **返回值**：字符串长度（整数）

```
strlen("hello")                       --> 5
strlen("中文测试")                     --> 4
strlen("")                            --> 0
```

### concat(s1, s2, ...) / strcat(s1, s2, ...)

连接多个字符串。`concat` 和 `strcat` 功能完全相同。

- **参数**：`s1, s2, ...` -- 待连接的值（自动转为字符串）
- **返回值**：拼接后的字符串

```
concat("Hello", " ", "World")         --> "Hello World"
strcat("20", "24", "-", "01")         --> "2024-01"
concat(100, "元")                      --> "100元"
```

### substr(s, start, length)

截取子字符串。

- **参数**：`s` -- 源字符串；`start` -- 起始位置（从 0 开始）；`length` -- 截取长度（可选，默认到末尾）
- **返回值**：子字符串

```
substr("Hello World", 0, 5)           --> "Hello"
substr("Hello World", 6)              --> "World"
substr("ABCDEF", 2, 3)                --> "CDE"
```

### lpad(s, len, pad) / rpad(s, len, pad)

将字符串左/右填充到指定长度。省略 `pad` 时默认用空格填充。

- **参数**：`s` -- 源字符串；`len` -- 目标长度；`pad` -- 填充字符（可选）
- **返回值**：填充后的字符串

```
lpad("5", 3, "0")                     --> "005"
rpad("abc", 10, "x")                  --> "abcxxxxxxx"
lpad("2024", 6, "20")                 --> "202024"
```

### upcase(s) / lowcase(s)

字符串大小写转换。

- **参数**：`s` -- 源字符串
- **返回值**：转换后的字符串

```
upcase("hello")                       --> "HELLO"
lowcase("HELLO World")                --> "hello world"
upcase("abc123")                      --> "ABC123"
```

### find(source, target, start, type)

查找子字符串位置或集合中元素索引。当 `source` 为集合时，返回 `target` 在集合中的索引。当 `source` 为字符串时，返回子串的起始位置。

- **参数**：`source` -- 源字符串或集合；`target` -- 目标子串或元素；`start` -- 起始位置（可选，默认 0）；`type` -- 查找类型（可选，`"C"` 区分大小写，`"W"` 按词匹配）
- **返回值**：位置索引（从 0 开始），未找到返回 -1

```
find("Hello World", "World")          --> 6
find("Hello World", "world")          --> 6（默认不区分大小写）
find("Hello World", "o", 5)           --> 7
find("Hello World", "World", 0, "C")  --> 6（区分大小写）
find(["甲","乙","丙"], "丙")           --> 2
```

### frequence(s, sub)

统计子串在源字符串中出现的次数。

- **参数**：`s` -- 源字符串；`sub` -- 目标子串
- **返回值**：出现次数（整数）

```
frequence("hello world", "l")         --> 3
frequence("ABABABAB", "AB")           --> 4
frequence("你好", "好")                --> 1
```

### split(s, delim)

按分隔符分割字符串为数组。

- **参数**：`s` -- 源字符串；`delim` -- 分隔符（可选，默认 `,`）
- **返回值**：字符串数组

```
split("a,b,c,d")                      --> ["a", "b", "c", "d"]
split("甲|乙|丙", "|")                 --> ["甲", "乙", "丙"]
split("one two three", " ")           --> ["one", "two", "three"]
```

### replace(s, old, new, ...)

字符串替换。支持多组替换参数，也支持用 Map 作为替换规则。

- **参数**：`s` -- 源字符串；`old` -- 被替换的子串；`new` -- 替换后的子串。可追加多组 old/new 对。第二参数也可传入 Map。
- **返回值**：替换后的字符串

```
replace("Hello World", "World", "Locode")   --> "Hello Locode"
replace("aabbcc", "aa", "AA", "cc", "CC")   --> "AAbbCC"
replace("Hello", "l", "L")                  --> "HeLLo"
```

### match(pattern, s, type)

通配符匹配。`*` 匹配任意多个字符，`?` 匹配单个字符。

- **参数**：`pattern` -- 通配符模式；`s` -- 目标字符串；`type` -- 匹配类型（可选，0=精确匹配，1=不区分大小写，2=通配符，默认 2）
- **返回值**：匹配成功返回 `true`，否则 `false`

```
match("a*d", "abcd")                  --> true
match("a??d", "abcd")                 --> true
match("hello", "HELLO", 1)            --> true（不区分大小写）
```

### regexmatch(pattern, s)

正则表达式匹配，判断目标字符串中是否存在匹配子串。

- **参数**：`pattern` -- 正则表达式；`s` -- 目标字符串
- **返回值**：匹配成功返回 `true`，否则 `false`

```
regexmatch("^\\d+$", "12345")         --> true
regexmatch("^1[3-9]\\d{9}$", "13901234567")  --> true
regexmatch("\\d{4}-\\d{2}", "2024-01")  --> true
```

### regexmatchvalue(pattern, s)

正则匹配并返回匹配到的值。如果正则包含捕获组则返回组内容；多个匹配返回列表。

- **参数**：`pattern` -- 正则表达式；`s` -- 目标字符串
- **返回值**：单个匹配返回字符串，多个匹配返回列表，无匹配返回 `null`

```
regexmatchvalue("\\d+", "a12b34c")     --> "12"
regexmatchvalue("a\\S", "abcdacda2ef") --> ["ab", "ac", "a2"]
regexmatchvalue("(\\d{4})-(\\d{2})", "日期2024-01")  --> ["2024", "01"]
```

### capital(n, type)

将数值转为中文大写。当参数不是数值时，转为大写字母。

- **参数**：`n` -- 数值或字符串；`type` -- 转换类型（可选）：`"N"` 中文数字（默认），`"R"/"RMB"/"YUAN"` 人民币大写，`"YJF"/"YUANJIAOFEN"` 元角分大写，`"S"/"SIMPLE"` 简洁中文
- **返回值**：中文大写字符串

```
capital(123.45)                       --> "一百二十三点四五"
capital(123.45, "rmb")               --> "壹佰贰拾叁元肆角伍分"
capital(123.45, "yjf")               --> "壹佰贰拾叁元肆角伍分"
capital(100, "s")                     --> "一〇〇"
```

### getpy(chinese, type)

取汉字拼音。

- **参数**：`chinese` -- 中文字符串；`type` -- 拼音类型（可选）：`"0"` 首字母（默认），`"1"` 全拼
- **返回值**：拼音字符串

```
getpy("张三")                          --> "ZS"
getpy("张三", "1")                     --> "zhangsan"
getpy("北京")                          --> "BJ"
```

---

## A.4 日期时间函数

### currentDate()

返回当前日期（截断到天，时间为 00:00:00）。

- **参数**：无
- **返回值**：当前日期（`Date`）

```
currentDate()                         --> 2026-04-23 00:00:00
formatdate(currentDate(), "yyyy-MM-dd")  --> "2026-04-23"
```

### currentDatetime() / today()

返回当前日期时间，精确到毫秒。`today` 是 `currentDatetime` 的别名。

- **参数**：无
- **返回值**：当前日期时间（`Date`）

```
currentDatetime()                     --> 2026-04-23 14:30:00.123
today()                               --> 与 currentDatetime() 相同
```

### currentTimestamp()

返回当前的 SQL 时间戳（`Timestamp`）。

- **参数**：无
- **返回值**：当前时间戳

```
currentTimestamp()                    --> 2026-04-23 14:30:00.123456789
```

### year(date) / month(date) / day(date)

提取日期中的年、月、日。省略 `date` 时默认当前日期。

- **参数**：`date` -- 日期（可选，默认当前日期）
- **返回值**：对应的年/月/日（整数）

```
year("2026-04-23")                    --> 2026
month("2026-04-23")                   --> 4
day("2026-04-23")                     --> 23
year()                                --> 当前年份
```

### week(date) / weekday(date)

提取日期信息。`week` 返回该日期为当年的第几周；`weekday` 返回星期几（周日为 0，周一至周六为 1~6）。

- **参数**：`date` -- 日期（可选，默认当前日期）
- **返回值**：周数或星期几（整数）

```
week("2026-01-01")                    --> 1
weekday("2026-04-23")                 --> 4（周四）
weekday("2026-04-26")                 --> 0（周日）
```

### formatdate(date, pattern)

将日期格式化为字符串。

- **参数**：`date` -- 日期；`pattern` -- 格式模式（如 `"yyyy-MM-dd HH:mm:ss"`）
- **返回值**：格式化后的字符串

```
formatdate(currentDatetime(), "yyyy-MM-dd")          --> "2026-04-23"
formatdate(currentDatetime(), "yyyy年MM月dd日")        --> "2026年04月23日"
formatdate("2026-04-23", "yyyyMMdd")                  --> "20260423"
```

### addTime(date, n) / adddays(date, n)

日期加减天数。`addTime` 毫秒 ；`adddays` 仅支持整数天数。省略 `date` 时默认当前日期。

- **参数**：`date` -- 日期（可选）；`n` -- 天数（正数为加，负数为减）或者 DateTimeSpan 类型，或者 ‘5D3H’字符串 表示 5 天 3 小时
- **返回值**：计算后的日期

```
adddays("2026-04-23", 7)                  --> 2026-04-30
adddays("2026-04-23", -1)                 --> 2026-04-22
addTime("2026-04-23", 1.5*24*3600*1000)   --> 2026-04-24 12:00:00
```

### addmonths(date, n) / addyears(date, n)

日期加减月数/年数。省略 `date` 时默认当前日期。

- **参数**：`date` -- 日期（可选）；`n` -- 月数/年数
- **返回值**：计算后的日期

```
addmonths("2026-04-23", 3)            --> 2026-07-23
addmonths("2026-01-31", 1)            --> 2026-02-28
addyears("2026-04-23", -1)            --> 2025-04-23
```

### dayspan(d1, d2) / timespan(d1, d2)

计算两个日期之间的天数差。`dayspan` 按完整天数计算（忽略时分秒）；`timespan` 按日历天数差计算。

- **参数**：`d1` -- 日期 1；`d2` -- 日期 2
- **返回值**：天数差（`d1 - d2`，可为负数）

```
dayspan("2026-04-23", "2026-04-20")   --> 3
dayspan("2026-04-20", "2026-04-23")   --> -3
timespan("2026-01-01", "2026-12-31")  --> -364
```

### truncdate(date, unit)

将日期截断到指定单位。

- **参数**：`date` -- 日期（可选，默认当前日期）；`unit` -- 截断单位：`"Y"` 年初，`"M"` 月初，`"W"` 周一，`"D"` 当天零点
- **返回值**：截断后的日期

```
truncdate("2026-04-23", "Y")          --> 2026-01-01
truncdate("2026-04-23", "M")          --> 2026-04-01
truncdate("2026-04-23", "W")          --> 2026-04-20（周一）
truncdate("2026-04-23 14:30:00", "D") --> 2026-04-23 00:00:00
```

### lastofmonth(date)

返回指定日期所在月的最后一天。省略 `date` 时默认当前日期。

- **参数**：`date` -- 日期（可选）
- **返回值**：月末日期

```
lastofmonth("2026-04-15")             --> 2026-04-30
lastofmonth("2026-02-10")             --> 2026-02-28
lastofmonth("2024-02-10")             --> 2024-02-29（闰年）
```

### dateinfo(field, date)

获取日期的日历字段值，对应 `Calendar.get(field)`。

- **参数**：`field` -- Calendar 字段常量（整数），如 1=YEAR, 2=MONTH, 5=DAY_OF_MONTH, 11=HOUR, 12=MINUTE；`date` -- 日期（可选，默认当前日期）
- **返回值**：字段值（整数）

```
dateinfo(1, "2026-04-23")             --> 2026（年）
dateinfo(5, "2026-04-23")             --> 23（日）
dateinfo(2, "2026-04-23")             --> 3（月，0=一月）
```

---

## A.5 条件判断函数

### if(cond, trueVal, falseVal)

条件判断。当 `cond` 为真时返回 `trueVal`，否则返回 `falseVal`。采用惰性求值，仅计算返回的分支。

- **参数**：`cond` -- 条件表达式；`trueVal` -- 条件为真时的返回值；`falseVal` -- 条件为假时的返回值
- **返回值**：`trueVal` 或 `falseVal`

```
if(score >= 60, "及格", "不及格")       --> 分数 >= 60 返回 "及格"
if(isempty(name), "匿名", name)       --> name 为空时返回 "匿名"
if(amount > 0, amount * 0.9, 0)       --> 金额大于零时打九折
```

### nvl(val, default)

空值替换。当 `val` 不为 `null` 时返回 `val`，否则返回 `default`。

- **参数**：`val` -- 待检查的值；`default` -- 默认值（`val` 为 `null` 时使用）
- **返回值**：`val` 或 `default`

```
nvl(nickname, "未设置")                --> nickname 为 null 时返回 "未设置"
nvl(0, 100)                           --> 0（0 不是 null）
nvl(null, "默认值")                    --> "默认值"
```

### case(cond, c1, v1, c2, v2, ..., default)

多分支条件判断。当 `cond` 为 `true` 时，`cN` 视为布尔表达式判断；当 `cond` 为数值时按值匹配；当 `cond` 为字符串时按字符串匹配。最后一个不成对参数作为默认值。

- **参数**：`cond` -- 条件值或表达式；后续参数成对出现：候选值 + 返回值。可附加一个默认值。
- **返回值**：匹配的返回值或默认值

```
case("red", "red", "红色", "blue", "蓝色", "未知")   --> "红色"
case(2, 1, "一", 2, "二", 3, "三", "其他")            --> "二"
case(true, x > 90, "优秀", x > 60, "及格", "不及格")  --> 按条件匹配
```

### isempty(vals...)

判断所有参数是否都为空。空值包括 `null`、空字符串、空白字符串。

- **参数**：`vals...` -- 待检查的值
- **返回值**：全部为空返回 `true`，否则 `false`

```
isempty("")                           --> true
isempty("", null)                     --> true
isempty("", "有值")                    --> false
isempty(name, phone)                  --> 两者都为空时 true
```

### isnotempty(vals...)

判断是否存在非空值。至少一个参数非空即返回 `true`。

- **参数**：`vals...` -- 待检查的值
- **返回值**：存在非空值返回 `true`，否则 `false`

```
isnotempty("", "有值")                --> true
isnotempty(null, null)                --> false
isnotempty("")                        --> false
isnotempty(mobile, email)             --> 至少有一个非空时 true
```

---

## A.6 类型转换函数

### toDate(val, pattern)

将值转换为日期。支持传入格式模式进行解析。

- **参数**：`val` -- 日期字符串或日期对象；`pattern` -- 格式模式（可选，如 `"yyyy-MM-dd"`）
- **返回值**：`Date` 对象

```
toDate("2026-04-23")                  --> Date(2026-04-23)
toDate("23/04/2026", "dd/MM/yyyy")    --> Date(2026-04-23)
toDate(null)                          --> 当前日期
```

### toString(vals...)

将参数转为字符串。传入多个参数时，返回第一个非空字符串。

- **参数**：`vals...` -- 待转换的值
- **返回值**：字符串，或 `null`（所有参数都为空时）

```
toString(123)                         --> "123"
toString(null, "默认")                 --> "默认"
toString("", "第一个非空", "值")        --> "第一个非空"
```

### toJsonString(obj)

将对象序列化为 JSON 字符串。如果参数已是字符串则直接返回。

- **参数**：`obj` -- 待序列化的对象
- **返回值**：JSON 字符串

```
toJsonString(userObj)                 --> '{"userName":"张三","age":25}'
toJsonString([1,2,3])                 --> "[1,2,3]"
toJsonString("已经是字符串")            --> "已经是字符串"
```

### toUrlString(obj)

将对象转为 URL 编码的查询字符串形式。

- **参数**：`obj` -- 待转换的对象（通常为 Map 或 JSON 对象）
- **返回值**：URL 编码字符串

```
toUrlString(params)                   --> "name=%E5%BC%A0%E4%B8%89&age=25"
```

### toObject(s, type)

将字符串解析为对象。默认按 JSON 解析；指定 `"xml"` 时按 XML 解析。

- **参数**：`s` -- JSON 或 XML 字符串；`type` -- 解析类型（可选，`"json"` 或 `"xml"`，默认 `"json"`）
- **返回值**：解析后的对象

```
toObject('{"name":"张三","age":25}')   --> {name: "张三", age: 25}
toObject('<root><name>张三</name></root>', "xml")  --> XML 对象
toObject(alreadyObj)                  --> 直接返回（非字符串不转换）
```

### toNumber(val, default)

将值转换为数值。转换失败时返回 `default`。

- **参数**：`val` -- 待转换的值；`default` -- 转换失败时的默认值（可选）
- **返回值**：数值或默认值

```
toNumber("123")                       --> 123
toNumber("abc", 0)                    --> 0
toNumber("3.14")                      --> 3.14
```

### toByteArray(val)

将值转换为字节数组。

- **参数**：`val` -- 待转换的值
- **返回值**：`byte[]`

```
toByteArray("hello")                  --> [104, 101, 108, 108, 111]
toByteArray(hexStr)                   --> 十六进制字符串转为字节数组
```

---

## A.7 聚合统计函数

### count(vals...)

计算参数个数。支持展开数组和集合。

- **参数**：`vals...` -- 任意值（包括数组、集合）
- **返回值**：参数总数

```
count(1, 2, 3)                        --> 3
count("a", "b", "c", "d")            --> 4
count([1, 2], [3, 4, 5])             --> 5（数组展开后计数）
```

### countnotnull(vals...)

计算非空参数的个数。空值包括 `null`、空字符串、空白字符串。

- **参数**：`vals...` -- 任意值
- **返回值**：非空参数个数

```
countnotnull(1, null, "a", "", "b")   --> 3
countnotnull(null, null)              --> 0
```

### countnull(vals...)

计算空参数的个数。

- **参数**：`vals...` -- 任意值
- **返回值**：空参数个数

```
countnull(1, null, "a", "", "b")      --> 2
countnull("值1", "值2")               --> 0
```

### sum(vals...)

对所有数值参数求和。支持展开数组和集合。

- **参数**：`vals...` -- 数值（包括数组、集合）
- **返回值**：总和

```
sum(1, 2, 3, 4, 5)                    --> 15
sum([10, 20], 30)                     --> 60
sum(1.5, 2.5, 3.0)                    --> 7.0
```

### ave(vals...)

计算数值参数的算术平均值。

- **参数**：`vals...` -- 数值（包括数组、集合）
- **返回值**：平均值

```
ave(1, 2, 3)                          --> 2.0
ave(10, 20, 30, 40)                   --> 25.0
```

### stddev(vals...)

计算数值参数的样本标准偏差（除以 n-1）。

- **参数**：`vals...` -- 数值（包括数组、集合）
- **返回值**：标准偏差

```
stddev(1, 2, 3, 4, 5)                 --> 约 1.581
stddev(10, 10, 10)                    --> 0.0
```

### distinct(vals...)

对参数去重，返回不重复的值列表。

- **参数**：`vals...` -- 任意值（包括数组、集合）
- **返回值**：去重后的列表

```
distinct(1, 1, 2, 3, 3, 2)            --> [1, 2, 3]
distinct("甲", "乙", "甲", "丙")        --> ["甲", "乙", "丙"]
```

---

## A.8 加密编码函数

### hash(data, algo, encoding)

计算哈希值。

- **参数**：`data` -- 待计算的数据；`algo` -- 算法（可选，默认 `"MD5"`）：`"MD5"`、`"SHA"/"SHA1"`、`"SM3"`、`"HMAC-SHA1"/"HMACSHA"`（需第 3 个参数作为密钥）、`"HMAC-SM3"`（需第 3 个参数作为密钥）；`encoding` -- 输出编码（可选，默认 `"HEX"`）：`"HEX"`、`"BASE64"`、`"BASE64URLSAFE"`
- **返回值**：哈希值字符串

```
hash("hello")                         --> MD5 哈希的 HEX 编码
hash("hello", "SHA")                  --> SHA-1 哈希的 HEX 编码
hash("hello", "MD5", "BASE64")        --> MD5 哈希的 BASE64 编码
hash("data", "HMAC-SHA1", "secret")   --> HMAC-SHA1 哈希（使用密钥 "secret"）
hash("data", "SM3")                   --> 国密 SM3 哈希
hash("data", "HMAC-SM3", "key", "BASE64")  --> HMAC-SM3 哈希的 BASE64 编码
```

### encode(data, type)

数据编码。

- **参数**：`data` -- 待编码的数据；`type` -- 编码类型（可选，默认 `"HEX"`）：`"HEX"`、`"BASE64"`、`"BASE64URLSAFE"/"URLSAFE"`
- **返回值**：编码后的字符串

```
encode("hello", "BASE64")             --> "aGVsbG8="
encode(bytes, "HEX")                  --> 十六进制字符串
encode(data, "URLSAFE")               --> URL 安全的 Base64
```

### decode(data, type)

数据解码。

- **参数**：`data` -- 待解码的数据；`type` -- 编码类型（可选，默认 `"HEX"`）：`"HEX"`、`"BASE64"/"URLSAFE"`
- **返回值**：解码后的字节数组

```
decode("aGVsbG8=", "BASE64")          --> "hello" 的字节数组
decode("68656c6c6f")                  --> "hello" 的字节数组（HEX 解码）
```

---

## A.9 工具函数

### random(args...)

生成随机数或随机字符串。支持多种调用方式。

- **参数**：
  - `random()` -- 返回 0.0~1.0 之间的随机小数
  - `random(n)` -- 返回 0~n-1 之间的随机整数
  - `random(min, max)` -- 返回 min~max-1 之间的随机整数
  - `random("str", len)` -- 返回指定长度的随机字符串
  - `random("str", "uuid")` -- 返回 UUID（`"uuid"/"uuid32"` 32位、`"uuid22"` 22位、`"uuid36"` 36位）
- **返回值**：随机数值或字符串

```
random()                              --> 0.7231...（随机小数）
random(100)                           --> 42（0~99 随机整数）
random(10, 20)                        --> 15（10~19 随机整数）
random("str", 8)                      --> "xK3mP9qL"（8位随机字符串）
random("str", "uuid")                 --> "a1b2c3d4e5f6..."（32位 UUID）
random("str", "uuid22")               --> 22位短 UUID
```

### eval(expr, context)

动态执行表达式。将字符串作为表达式在当前上下文中求值。

- **参数**：`expr` -- 表达式字符串；`context` -- 上下文变量（可选）
- **返回值**：表达式求值结果

```
eval("1 + 2")                         --> 3
eval("max(1, 5, 3)")                  --> 5
eval("score * 0.9", data)             --> 在 data 上下文中计算 score * 0.9
```

---

## A.10 表达式运算符参考

除内置函数外，表达式解释器还支持以下运算符：

| 运算符 | 说明 | 示例 |
|--------|------|------|
| `+` `-` `*` `/` | 算术运算 | `1 + 2 * 3` --> 7 |
| `%` `MOD` | 取模 | `10 % 3` --> 1 |
| `^` | 幂运算 | `2 ^ 10` --> 1024 |
| `=` `==` | 等于 | `a == b` |
| `!=` `<>` | 不等于 | `a != b` |
| `>` `<` `>=` `<=` | 比较 | `score >= 60` |
| `AND` `&&` | 逻辑与 | `a > 0 AND b > 0` |
| `OR` `\|\|` | 逻辑或 | `a == 1 \|\| a == 2` |
| `NOT` `!` | 逻辑非 | `NOT isempty(name)` |
| `LIKE` | 通配符匹配 | `name LIKE "张*"` |
| `IN` | 包含于 | `status IN ("A", "B")` |
| `BETWEEN ... AND ...` | 区间判断 | `age BETWEEN 18 AND 60` |
| `IS NULL` / `IS NOT NULL` | 空值判断 | `name IS NOT NULL` |
| `>>` `<<` | 位移 / 字符串裁剪 | `"hello" >> 2` --> "hel" |

变量引用语法：`${变量名}`，如 `${userName}` 引用上下文中的 `userName` 变量。
