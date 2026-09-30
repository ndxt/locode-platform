# Expression Functions For Gateway APIs

Use this for common Gateway branch expressions, typed `template` values, field mappings, check rule
params, and small computed values. For the full backend function catalog and edge behavior, read
`../expression-function-catalog.md`.

Function behavior follows Java backend `VariableFormula` with Locode extension functions. Function
names should be generated in lower case.

## Boolean Conditions

Branch `conditions[].expression` must evaluate to a real boolean:

```text
node_query_stock.size > 0
node_query_stock.size == 0
${node_query_stock[0].stockNum} >= __request_body.quantity
isempty(${node_query_stock[0].stockId})
isnotempty(${node_query_stock[0].stockId})
regexmatch("^[A-Z0-9]+$", __request_body.goodsCode)
```

Do not use a raw non-boolean value as a branch condition unless the field is already a boolean.

## SQL Query Result Access

- Default `sql-query` output is an array: use `node_sql.size > 0` and
  `${node_sql[0].fieldName}`.
- `firstRowAsObject: true` output is one object: use `node_sql.fieldName`.
- Paging output with page info is `{ objList, pageDesc }`: use
  `node_sql.objList.size > 0` and `${node_sql.objList[0].fieldName}`.
- Returned SQL labels are normally converted from `snake_case` to camelCase, so read `stockId`,
  not `stock_id`, after `sql-query`.

## Common Functions

| Function                                  | Use                                                             |
| ----------------------------------------- | --------------------------------------------------------------- |
| `if(cond, a, b)`                          | Conditional value; use instead of JavaScript ternary            |
| `nvl(value, fallback)`                    | Null fallback                                                   |
| `isempty(value...)`                       | True when values are empty                                      |
| `isnotempty(value...)`                    | True when at least one value is non-empty                       |
| `count(value...)`                         | Count values/collections in expression conditions               |
| `toNumber(value)`                         | Convert request string to number                                |
| `toString(value)`                         | Convert value to string                                         |
| `toDate(value, pattern?)`                 | Convert value to date                                           |
| `formatdate(date, pattern)`               | Format date                                                     |
| `regexmatch(pattern, value)`              | Regex boolean check                                             |
| `regexmatchvalue(pattern, value, group?)` | Extract regex group                                             |
| `nextValue(value)`                        | Next number/date/code value                                     |
| `prevValue(value)`                        | Previous number/date/code value                                 |
| `size(value)`                             | Locode extension; collection/map/array length, scalar 1, null 0 |

Examples:

```text
if(isempty(__request_params.pageNo), 1, toNumber(__request_params.pageNo))
nvl(__request_params.sort, "addTime")
formatdate(toDate(__request_params.startDate), "yyyy-MM-dd")
nextValue("ORD0001")
size(__request_body.userCodes) > 0
```

## Typed Value Return Types

Use the right typed value wrapper for the expected return type:

```json
{ "__type__": "template", "value": "=if(isempty(__request_params.pageNo), 1, toNumber(__request_params.pageNo))" }
{ "__type__": "template", "value": "订单-${nextValue(__request_params.orderNo)}" }
{ "__type__": "variable", "value": "__request_body.userCodes" }
```

- `=...` preserves number/boolean/object/array types.
- `${...}` always participates in string output.
- `variable` returns the whole expression result and is preferred for whole objects/arrays.

## `nextValue` and `prevValue`

Backend tests confirm:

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

Rules:

- Numbers add/subtract 1.
- Date values add/subtract one day.
- Other strings use backend code increment/decrement.
- String dates do not become dates automatically; use `toDate(...)` first.
- For numeric-looking codes with leading zeroes, include a non-numeric prefix if width must be
  preserved.
- In save APIs, pair `nextValue(...)` with an `assignment` node instead of a `script` node: query
  the current max value, then set the target property with a `template` `=nextValue(...)` value.

## Locode Extension Functions

- `size(value)`: collection/map/array length; scalar returns 1; null returns 0.
- `sha256(value)`: stable lowercase SHA-256 hex; strings use UTF-8, while non-strings use JSON with
  sorted object keys; array order remains significant; null or no argument returns null.
- `uuid()`: returns a 32-character id string; prefer built-in id generation for API document ids.
- `dict(catalogCode, value)`: the two-argument baseline resolves one or comma-separated codes to
  display text using the authenticated tenant and request language. `catalogCode` may be an
  ordinary dictionary, `userCode`, or `unitCode`. Optional third/fourth arguments select a field
  and null handling, but never omit the first two arguments.
- `dictTrans(catalogCode, expression)`: translates a dictionary expression; use the simpler binary
  `dict` for one field whenever possible.
- `fileToText(file)`: depends on file input and Tika extraction.
- `loadFile(fileId)`: runtime flow extension; depends on file service.

Do not generate external-dependency functions (`dict`, `dictTrans`, `fileToText`, `loadFile`)
unless the API's runtime environment and inputs are known.

For a map/append derived label, the row expression sees row fields directly:

```json
{
  "statusDesc": {
    "__type__": "template",
    "value": "=dict(\"orderStatus\", status)"
  }
}
```
