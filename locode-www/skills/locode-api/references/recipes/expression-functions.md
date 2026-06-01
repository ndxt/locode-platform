# Expression Functions

Use this for Gateway branch expressions, typed `template` values, field mappings, and check rule
parameters that are evaluated by backend `VariableFormula`.

## Boolean Conditions

- Branch `conditions[].expression` must evaluate to boolean `true` or `false`.
- Prefer explicit comparisons or boolean functions. Do not use a raw value as the condition unless
  the value is already a real boolean field.
- Function names are lower-case in generated expressions.

Common boolean patterns:

```text
node_query_stock.size > 0
node_query_stock.size == 0
node_query_stock[0].stockNum >= __request_body.quantity
isempty(node_query_stock[0].stockId)
isnotempty(node_query_stock[0].stockId)
regexmatch("^[A-Z0-9]+$", __request_body.goodsCode)
```

## SQL Query Result Access

- Default `sql-query` output is an array. Check existence with `node_sql.size > 0` or
  `count(node_sql) > 0`.
- To read a field from the first row, use `node_sql[0].fieldName` and guard with
  `node_sql.size > 0`.
- If `firstRowAsObject: true`, the output is one object, so `node_sql.fieldName` is valid.
- If `isPaging: true` and `isReturnPageInfo: true`, the output is `{ objList, pageDesc }`; use
  `node_sql.objList.size > 0` and `node_sql.objList[0].fieldName`.
- Returned SQL column labels are already converted from `snake_case` to camelCase, so access
  `stockId`, not `stock_id`.

## Useful Functions

- `isempty(vals...)`: true when all arguments are empty.
- `isnotempty(vals...)`: true when at least one argument is not empty.
- `if(cond, trueVal, falseVal)`: conditional value.
- `nvl(val, default)`: null fallback.
- `case(cond, c1, v1, ..., default)`: multi-branch value selection.
- `count(vals...)`: counts values and expands arrays/collections.
- `toNumber(val, default)`, `toString(vals...)`, `toDate(val, pattern)`: type conversion.
- `strlen(s)`, `substr(s, start, length)`, `concat(...)`, `split(s, delim)`: string helpers.
- `match(pattern, s, type)` and `regexmatch(pattern, s)`: pattern matching.
- DDE extension functions: `dict(...)`, `dictTrans(...)`, `uuid()`, `fileToText(file)`,
  `loadFile(fileId)`. `size(value)` exists, but generated branch conditions should prefer dataset
  `.size` or `count(value)`.
