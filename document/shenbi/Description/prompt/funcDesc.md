# 表达式内置函数（funcDesc）

> 对应 `centit-utils` 的 `EmbedFunc`（83 个内置函数）+ locode 注册的扩展函数。这些函数在 [formula.md](./formula.md) 描述的表达式里调用（如 `map` fieldMap、`check` ruleFormula、`filter` 条件、`=expr`）。
>
> 运算符（`+ - * / % ^`、比较、逻辑 `&& || !`、`IN/LIKE/BETWEEN/IS`）见 [formula.md](./formula.md) §4，本文只列**函数**。

---

## 一、调用语法

```
funcName(arg1, arg2, ...)        // 括号必须紧跟函数名
concat(substr('abcdef', 2, 3), if(x > 0, 'A', 'B'))   // 参数本身是表达式，支持嵌套
today()                          // 零参函数
```

- **函数名大小写**：内置函数**不区分大小写**（`SUM()`/`sum()` 等价）；**扩展函数区分大小写**（注册为 `uuid` 必须写 `uuid()`）。
- **可变参数**：聚合/字符串类大多支持不定参数（注册 `nPrmSum=-1`）；嵌套数组/集合会被自动拍平（`sum([1,2,3], 4)` 合法）。
- **字符串字面量**：单引号 `'...'` 或双引号 `"..."`（引号要配对一致）。**反斜杠是转义符**，正则/路径里的 `\` 必须**双写**（`'\\d'` 才能得到 `\d`），详见 [formula.md](./formula.md) §2。
- **列表字面量**：`[a, b, c]` 或 `(a, b, c)`。
- **日期无字面量**：用 `today()` / `toDate('2024-01-01')`。

---

## 二、内置函数（83，按类别）

### 1. 逻辑 / 控制 / 判空

| 函数 | 功能 | 示例 |
|---|---|---|
| `if(cond, val1, val2)` | 三元（**短路**，只求被选中分支；cond 为 null 返回 null） | `if(age>=18, '成年', '未成年')` |
| `nvl(value, default)` | value 为 null 返回 default | `nvl(name, '匿名')` |
| `case(cond, c1,v1, c2,v2, ..., [default])` | 多分支：cond 为 true 走布尔；为数字走数值匹配；否则字符串等值 | `case(level, 1,'低', 2,'中', 3,'高')` |
| `isempty(x1, x2, ...)` | 全部为空才 true | `isempty('', null)` → true |
| `isnotempty(x1, x2, ...)` | 任一非空就 true | `isnotempty('', 'x')` → true |

### 2. 聚合 / 统计（均可变参数，自动拍平嵌套集合）

| 函数 | 功能 | 示例 |
|---|---|---|
| `max(...)` / `min(...)` | 最大/最小（通用比较） | `max(1,2,3,5,4)` → 5 |
| `sum(...)` | 求和（非数字跳过） | `sum(1,2,3,4,5)` → 15 |
| `ave(...)` | 算术平均 | `ave(1,2,3)` → 2 |
| `count(...)` | 参数个数（含空） | `count(1,'2',null,3)` → 4 |
| `countnotnull(...)` / `countnull(...)` | 非空/空参数个数 | |
| `stddev(...)` | 样本标准差（n<2 返 null） | |
| `distinct(...)` | 去重，返回 List | `distinct(1,2,2,3)` |
| `getat(index, item1, item2, ...)` | 按索引取（**支持负索引** -1=末尾） | `getat(-1,'a','b','c')` → "c" |

### 3. 数学

| 函数 | 功能 | 示例 |
|---|---|---|
| `round(x, [pos])` | 四舍五入；pos=0 返 long，≠0 返 double | `round(3.14159, 2)` → 3.14 |
| `floor(x, [pos])` / `ceil(x, [pos])` | 向下/向上取整 | `ceil(3.2)` → 4 |
| `int(x)`（别名 `integer`） | 取整数部分 | `int(12.34)` → 12 |
| `frac(x)` | 取小数部分（保留符号） | `frac(12.34)` → 0.34 |
| `exp(x)` 或 `exp(a, b)` | 一参 eˣ；**两参 a^b** | `exp(2, 10)` → 1024 |
| `log(x)` 或 `log(a, b)` | 一参 log₁₀；**两参 logₐb** | `log(2, 8)` → 3 |
| `ln(x)` | 自然对数（x≤0 返 null） | |
| `sqrt(x)` | 平方根（x<0 返 null） | `sqrt(16)` → 4 |
| `sin(x)` / `cos(x)` / `tan(x)` / `ctan(x)` | 三角函数（弧度） | |

> 幂运算用运算符 `^`（`2^10`）或函数 `exp(2,10)`；取模用 `%` 或 `MOD`。

### 4. 字符串

| 函数 | 功能 | 示例 |
|---|---|---|
| `strlen(s)` | 长度 | `strlen('abc')` → 3 |
| `concat(s1, s2, ...)`（别名 `strcat`） | 拼接 | `concat('12','34')` → "1234" |
| `substr(s, start, [len])` | 子串；start 可负（从尾部）；len 缺省到末尾 | `substr('123456', 2, 3)` → "345"；`substr('123456', -2)` → "56" |
| `lpad(s, len, [pad])` / `rpad(s, len, [pad])` | 左/右填充（pad 缺省空格） | `lpad('5', 3, '0')` → "005" |
| `upcase(s)` / `lowcase(s)` | 转大/小写 | `upcase('abc')` → "ABC" |
| `find(hay, needle, [start], [type])` | 查找位置（找不到 -1）；首参为 List 返回 indexOf；type: `C`=区分大小写、`W`=整词 | `find('123456','34')` → 2 |
| `frequence(hay, needle)` | 子串出现次数 | `frequence('ababab','ab')` → 3 |
| `split(s, [sep])` | 分割；sep 缺省 `,`；单字符按字面、多字符按正则 | `split('a,b,c', ',')` → ["a","b","c"] |
| `replace(s, old1,new1, old2,new2, ...)` 或 `replace(s, Map)` | 替换（可多对；区分大小写） | `replace('abc','b','X')` → "aXc" |
| `byte(obj, n)` | 数字取位 / 字符串取第 n 字符 | `byte('abc', 1)` → "b" |
| `capital(num, [type])` | 中文大写；type: `R/rmb/yuan`=元整、`yjf`=元角分、`S`=简写 | `capital(123.45, 'R')` → "壹佰贰拾叁元肆角伍分" |
| `getpy(str, [type])` | 汉字拼音；type: `0`=首字母(默认)、`1`=全拼 | `getpy('中国','1')` → "zhongguo" |

### 5. 正则 / 匹配

| 函数 | 功能 | 示例 |
|---|---|---|
| `match(pattern, str, [wildcardType])` | 通配符匹配（`* ?`） | `match('a??d', 'abcd')` → true |
| `regexmatch(pattern, str)` | 正则 find，返回布尔 | `regexmatch('^1[3-9]\\d{9}$', '13901390139')` → true |
| `regexmatchvalue(pattern, str)` | 提取匹配；0 组→null、1 组→String、多组→List | |
| `regexmatchgroups(pattern, str, name1, name2, ...)` | 多分组匹配；返回 Map(单)/List<Map>(多)/null；未命名分组键 `g1/g2...` | `regexmatchgroups('(\\w+)=(\\w+)', 'a=1', 'key', 'val')` |

> ⚠️ 正则里的 `\` 必须**双写**：表达式写 `'\\d'`。

### 6. 日期时间

| 函数 | 功能 | 示例 |
|---|---|---|
| `today()`（别名 `currentDatetime`） | 当前日期时间（含时分秒） | |
| `currentDate()` | 当前日期（截断到日） | |
| `currentTimestamp()` | 当前 SQL Timestamp | |
| `year([d])` / `month([d])` / `day([d])` | 取年/月/日；无参默认当前 | `year(today())` |
| `week([d])` / `weekday([d])` | 这年第几周 / 星期几（**周日=0**） | |
| `dateinfo(field, [d])` | 取 Calendar.field 原始值 | |
| `formatdate(fmt, [d])` 或 `formatdate(d, fmt)` | 格式化（参数顺序自适应） | `formatdate('yyyy-MM-dd', today())` |
| `dayspan(d1, d2)` | 相差天数 | |
| `timespan(d1, d2)` | 返回 DateTimeSpan | |
| `addtime([d], span)` / `adddays([d], n)` / `addmonths([d], n)` / `addyears([d], n)` | 日期加（无参 d=now） | `adddays(today(), 7)` |
| `truncdate([d], 'Y/M/D/W')` | 截断到年初/月初/日零点/周一 | |
| `lastofmonth([d])` | 月末 | |
| `toDate(str, [fmt])` 或 `toDate(date)` | 转 Date（无参 now） | `toDate('2024-01-01')` |

### 7. 类型转换

| 函数 | 功能 | 示例 |
|---|---|---|
| `toString(x1, x2, ...)` | 转字符串，返回第一个非空的字符串形式 | `toString(null, 123)` → "123" |
| `toJsonString(obj)` | JSON 序列化 | |
| `toUrlString(obj)` | URL 编码 | |
| `toObject(str, [type])` | 转 JSON 对象；type=`xml` 走 XML 解析 | `toObject('{"a":1}')` |
| `toNumber(str, [default])` | 转 Number；失败返 default | `toNumber('123')` → 123 |
| `toByteArray(obj)` | 转 byte[] | |

### 8. 对象 / 属性

| 函数 | 功能 | 示例 |
|---|---|---|
| `attr(obj, path)` | 反射取属性（支持点路径 `a.b.c`） | `attr(order, 'user.address.city')` |
| `setAttr(obj, path, value)` | 设置属性，返回更新后的对象 | `setAttr(obj, 'name', 'Tom')` |

### 9. 加密 / 编码 / 动态求值

| 函数 | 功能 | 示例 |
|---|---|---|
| `hash(obj, [alg], [key/encode], [encode])` | 哈希；alg: `MD5`(默认)/`SHA`/`SM3`/`HMAC-SHA`/`HMAC-SM3`；无密钥第三参=encode，有密钥第三参=secretKey | `hash('abc', 'md5')`；`hash('d', 'hmac-sha1', 'secret', 'base64')` |
| `encode(bytes, [type])` | 编码；type: `HEX`(默认)/`BASE64`/`BASE64URL` | |
| `decode(str, [type])` | 解码；type: `HEX`(默认)/`BASE64` | |
| `eval(exprString)` | 把字符串当**新表达式**递归求值（共享变量上下文与扩展函数表） | `eval('1 + 2 * 3')` → 7 |

### 10. 其他

| 函数 | 功能 | 示例 |
|---|---|---|
| `random(...)` | `()`→[0,1)；`(max)`→[0,max) 整数；`(min,max)`→[min,max) 整数；`('str', len)`→随机字符串；`('str','uuid'/'uuid32'/'uuid22'/'uuid36')`→UUID | `random(1,100)` |
| `nextValue(x)` | 数字+1；日期+1 天；字符串进位（`A01`→`A02`，`A99`→`B00`） | `nextValue('A01')` → "A02" |
| `prevValue(x)` | 数字-1；日期-1 天；字符串退位 | `prevValue(5)` → 4 |

---

## 三、locode 扩展函数（项目级，区别于 centit-utils 内置）

> 扩展函数名**区分大小写**。求值时**扩展函数优先于内置**（同名且大小写一致时扩展覆盖内置）。

### 1. 全局扩展（`DataSetOptUtil.extendFuncs`，DDE/JSONTransformer 通用）

| 函数 | 功能 | 示例 |
|---|---|---|
| `uuid()` | 32 位 UUID（建议改用 `random('str','uuid')`） | |
| `sha256(value)` | 稳定 SHA-256 摘要；字符串按 UTF-8 计算，非字符串按对象键排序后序列化为 JSON；返回 64 位小写十六进制，空值或无参数返回 null | `sha256('abc')` → `ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad` |
| `dict(catalogCode, valueCsv, [field], [keepNull])` | 字典翻译；前两个参数必填；catalogCode 可为普通数据字典或系统目录 `userCode` / `unitCode`；field: `auto/value/code/dataValue/dataCode/extraCode/parentCode/dataOrder/dataDesc/dataStatus`；租户和语言取自认证运行上下文 | `dict('orderStatus', status)` |
| `dictTrans(catalogCode, expression)` | 字典表达式翻译 | |
| `size(obj)` | Collection/Map/Array.size()；null=0；其他=1（字符串建议用 `strlen`） | |
| `fileToText(fileObjOrMap)` | 用 Tika 从文件流提取文本 | |
| `loadFile(fileId)` | 按 `__topUnit` + fileId 加载文件为 byte[]（注册于 `BizOptFlowImpl.init()` 运行期，非 `DataSetOptUtil` 静态注册，详见 functionUsage.md §12） | |

`sha256` 会保留数组顺序；如果摘要不应受集合顺序影响，调用方必须先对数组稳定排序。

`dict` 的常规用法是二元调用 `dict(catalogCode, value)`。例如 `map.fieldMap` 或
`append.fieldMap` 可用 `dict('orderStatus', status)` 生成 `statusDesc`，用
`dict('userCode', creatorCode)` 生成用户名，用 `dict('unitCode', unitCode)` 生成机构名。
`valueCsv` 支持逗号分隔的多个 code，并返回逗号分隔的显示值。不要从客户端传入
`topUnit` 来切换租户；表达式通过当前认证上下文读取 `__topUnit` 和请求语言。

### 2. 工作流上下文扩展（`FlowOptUtils`，工作流表达式专用）

| 函数 | 功能 |
|---|---|
| `userRank(userCode)` | 用户职级 |
| `userType(userCode)` | 用户类型 |
| `unitType(unitCode)` | 组织机构类型 |
| `userUnits(userCode)` | 用户所属机构 code 集合 |
| `unitUsers(unitCode)` | 机构下用户 code 集合 |
| `userRoles(userCode, [roleType])` | 用户角色集合；roleType: `SYSTEM`(角色)/`GW`(岗位)/默认(职级) |
| `calcUnits(expression)` | 按表达式计算机构集合 |
| `calcUsers(expression)` | 按表达式计算人员集合 |

### 3. 数据校验扩展（`DataCheckResult.extraFunc`，`check` 规则专用）

含 `checkIdCardNo`（身份证校验）、`inDictionary`（字典归属）等，仅在 `check` 算子的规则公式中可用。

---

## 四、别名与注意

- **别名**：`integer`=`int`、`strcat`=`concat`、`currentDatetime`=`today`（共享同一函数 ID）。
- **可变参数**：聚合与字符串拼接类大多支持；嵌套数组/集合自动拍平。
- **正则反斜杠双写**：`regexmatch`/`regexmatchvalue`/`regexmatchgroups` 的 pattern 里 `\` 写成 `\\`。
- **`eval`** 是特殊函数：不在 switch 中实现，由求值器拦截后递归 `VariableFormula.calculate`，**共享当前变量上下文与扩展函数表**。
- 求值顺序：表达式遇到标识符+`(` 时，**先查扩展函数表（区分大小写），再查内置函数表（不区分大小写），都不是才当变量**。
