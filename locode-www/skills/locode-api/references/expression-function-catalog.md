# Backend Expression Function Catalog

Read this only when a Gateway API needs function details beyond the common helpers in
`recipes/expression-functions.md`.

Functions come from two places:

- `centit-utils` `EmbedFunc` built-ins.
- Locode backend `DataSetOptUtil.extendFuncs` extensions.

Expression locations include `variable.value`, `template` `=expr`, `${expr}`, dynamic keys, loop
keys, branch conditions, and check rule params.

## Value and Condition

| Function     | Syntax                                 | Notes                                               |
| ------------ | -------------------------------------- | --------------------------------------------------- |
| `getat`      | `getat(index, value1, value2, ...)`    | Returns the indexed argument                        |
| `attr`       | `attr(object, attrName)`               | Reads object/map field                              |
| `setAttr`    | `setAttr(object, attrName, value)`     | Mutates the passed object; use carefully            |
| `if`         | `if(condition, trueValue, falseValue)` | Use instead of JavaScript ternary                   |
| `nvl`        | `nvl(value, fallback)`                 | Null/empty fallback                                 |
| `case`       | `case(...)`                            | Multi-branch expression; test complex cases         |
| `match`      | `match(...)`                           | Pattern matching; check exact parameters before use |
| `isempty`    | `isempty(value...)`                    | Empty test                                          |
| `isnotempty` | `isnotempty(value...)`                 | Non-empty test                                      |

Tested examples:

```text
getat(1, "A", "B", "C") -> "B"
attr(user, "name")      -> "Alice"
nvl(missingValue, "fallback") -> "fallback"
if(score > 80, "pass", "fail") -> "pass"
```

## Math and Aggregate

| Function                       | Syntax                          | Notes                                           |
| ------------------------------ | ------------------------------- | ----------------------------------------------- |
| `max` / `min`                  | `max(a,b,...)`                  | Maximum/minimum                                 |
| `sum` / `ave`                  | `sum(...)`, `ave(...)`          | Sum/average                                     |
| `count`                        | `count(value...)`               | Counts passed values and collection-like inputs |
| `countnotnull`                 | `countnotnull(...)`             | Non-null count                                  |
| `countnull`                    | `countnull(...)`                | Null count                                      |
| `stddev`                       | `stddev(...)`                   | Standard deviation                              |
| `distinct`                     | `distinct(...)`                 | Distinct values                                 |
| `round`                        | `round(number, scale)`          | Rounding                                        |
| `floor` / `ceil`               | `floor(number)`, `ceil(number)` | Integer floor/ceil                              |
| `sqrt`                         | `sqrt(number)`                  | Square root                                     |
| `log` / `ln`                   | `log(number)`, `ln(number)`     | Logarithms                                      |
| `sin` / `cos` / `tan` / `ctan` | Trigonometry                    | Numeric inputs                                  |
| `exp`                          | `exp(x)`, `exp(a, b)`           | One argument returns e^x; two return a^b        |
| `int` / `integer`              | `int(value)`, `integer(value)`  | Integer conversion                              |
| `frac`                         | `frac(number)`                  | Fractional part                                 |
| `byte`                         | `byte(value, position)`         | Byte extraction                                 |

Do not rely on exact Java numeric wrapper type (`Integer` vs `Long`). Treat numeric results as
`Number`.

## Strings and Regex

| Function             | Syntax                                    | Notes                                           |
| -------------------- | ----------------------------------------- | ----------------------------------------------- |
| `strlen`             | `strlen(string)`                          | String length                                   |
| `concat` / `strcat`  | `concat(a,b,...)`                         | Concatenate                                     |
| `capital`            | `capital(string)`                         | Backend test: `capital("ord0001") -> "ORD0001"` |
| `upcase` / `lowcase` | `upcase(s)`, `lowcase(s)`                 | Case conversion                                 |
| `substr`             | `substr(s, start, length)`                | Substring                                       |
| `lpad` / `rpad`      | `lpad(s,len,pad)`, `rpad(...)`            | Padding                                         |
| `find`               | `find(s, part)`                           | Substring index                                 |
| `frequence`          | `frequence(...)`                          | Frequency; test before use                      |
| `split`              | `split(s, separator)`                     | Returns `String[]`, not `List`                  |
| `replace`            | `replace(s, search, replacement)`         | Replacement                                     |
| `getpy`              | `getpy(text, mode?)`                      | Pinyin helper                                   |
| `regexmatch`         | `regexmatch(pattern, value)`              | Boolean regex                                   |
| `regexmatchvalue`    | `regexmatchvalue(pattern, value, group?)` | Extract match group                             |
| `regexmatchgroups`   | `regexmatchgroups(pattern, value)`        | Extract groups                                  |

When writing regex in JSON, escape backslashes for JSON first.

## Date and Time

| Function                             | Syntax                        | Notes                    |
| ------------------------------------ | ----------------------------- | ------------------------ |
| `today`                              | `today()`                     | Returns `java.util.Date` |
| `currentDate`                        | `currentDate()`               | Current date             |
| `currentDatetime`                    | `currentDatetime()`           | Current datetime         |
| `currentTimestamp`                   | `currentTimestamp()`          | Timestamp                |
| `toDate`                             | `toDate(value, pattern?)`     | Convert to date          |
| `formatdate`                         | `formatdate(date, pattern)`   | Date formatting          |
| `day` / `month` / `year`             | `day(date)` etc.              | Date parts               |
| `week` / `weekday`                   | `week(date)`, `weekday(date)` | Week values              |
| `dateinfo`                           | `dateinfo(field, date)`       | Date field info          |
| `dayspan` / `timespan`               | `dayspan(a,b)` etc.           | Time span                |
| `addtime`                            | `addtime(date, span)`         | Add time span            |
| `adddays` / `addmonths` / `addyears` | `adddays(date,n)` etc.        | Add date units           |
| `truncdate`                          | `truncdate(date, field?)`     | Truncate date            |
| `lastofmonth`                        | `lastofmonth(date)`           | Month end                |

Tested examples:

```text
formatdate(toDate("2026-06-23"), "yyyy-MM-dd") -> "2026-06-23"
formatdate(adddays(toDate("2026-06-23"), 1), "yyyy-MM-dd") -> "2026-06-24"
```

## Type, Encoding, and Utility

| Function       | Syntax                                                | Notes                              |
| -------------- | ----------------------------------------------------- | ---------------------------------- |
| `toString`     | `toString(value)`                                     | String conversion                  |
| `toJsonString` | `toJsonString(value)`                                 | JSON string                        |
| `toUrlString`  | `toUrlString(value)`                                  | URL parameter string               |
| `toObject`     | `toObject(jsonString)`                                | JSON string to object/map          |
| `toNumber`     | `toNumber(value)`                                     | Numeric conversion                 |
| `toByteArray`  | `toByteArray(value)`                                  | Byte array                         |
| `hash`         | `hash(data, algorithm, encodingOrSecret?, encoding?)` | Hash/HMAC                          |
| `encode`       | `encode(data, encoding)`                              | Encoding                           |
| `decode`       | `decode(data, encoding)`                              | Often returns `byte[]`, not string |
| `random`       | `random()` / `random(max)` / `random(type,param)`     | Non-deterministic                  |
| `eval`         | `eval(expression)`                                    | Evaluate a string expression       |
| `nextValue`    | `nextValue(value)`                                    | Next number/date/code              |
| `prevValue`    | `prevValue(value)`                                    | Previous number/date/code          |

Tested examples:

```text
toObject("{\"a\":1}") -> Map/JSONObject
toJsonString(toObject("{\"a\":1}")) -> "{\"a\":1}"
encode("abc", "HEX") -> "616263"
decode("616263", "HEX") -> byte[]{97,98,99}
eval("column1 + column2") -> 12
```

## `nextValue` / `prevValue`

| Input type                   | `nextValue`            | `prevValue`            |
| ---------------------------- | ---------------------- | ---------------------- |
| Integer/number               | Add 1                  | Subtract 1             |
| Floating number              | Add 1                  | Subtract 1             |
| Date/LocalDateTime/LocalDate | Add one day            | Subtract one day       |
| Other string                 | Backend code increment | Backend code decrement |
| null                         | null                   | null                   |

Use `toDate(...)` before date arithmetic. A string date is still a string.

## Locode Extension Functions

| Function     | Syntax                                      | Notes                                                                                                                                     |
| ------------ | ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `uuid`       | `uuid()`                                    | 32-character UUID string; do not use for API document ids                                                                                 |
| `sha256`     | `sha256(value)`                             | Stable lowercase SHA-256 hex; null/no argument returns null; non-strings use key-sorted JSON and preserve array order                     |
| `dict`       | `dict(catalog, value[, field[, keepNull]])` | First two arguments are required; tenant/language come from authenticated runtime context; catalogs may include `userCode` and `unitCode` |
| `dictTrans`  | `dictTrans(catalog, expression)`            | Depends on dictionary repository                                                                                                          |
| `size`       | `size(value)`                               | Collection/map/array length, scalar 1, null 0                                                                                             |
| `fileToText` | `fileToText(file)`                          | Depends on file input and Tika extraction                                                                                                 |
| `loadFile`   | `loadFile(fileId)`                          | Runtime flow extension, depends on file service                                                                                           |

Do not generate dictionary or file extraction functions unless the API runtime definitely has the
required dictionary/file data.

The normal translation call is binary: `dict("orderStatus", status)`. It accepts comma-separated
code values and returns comma-separated display values. The optional `field` selects dictionary
attributes such as `dataValue`, `dataCode`, `dataDesc`, `extraCode`, `parentCode`, `dataOrder`, or
`dataStatus`; `keepNull` controls whether unresolved codes are preserved. Do not pass `topUnit`
from a client request—the expression obtains tenant and language from the authenticated runtime.

## Known Tested Edge Behavior

- `split("a,b", ",")` returns `String[]`.
- `decode("616263", "HEX")` returns a byte array for `abc`.
- `capital("ord0001")` returns `ORD0001`.
- `exp(2, 3)` returns `8`; use one argument for the natural exponential e^x.
- `sha256("abc")` returns `ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad`; array order remains significant.
- `random`, current date/time, UUID, dictionary, and file extraction should not be asserted with
  fixed output values.
