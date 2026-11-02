# SQL 写入 — Usage

## Mapping direction and row formulas

`fieldMap` maps **target metadata field → formula evaluated against each current input row**.
Use the target field's actual `propertyName`; the corresponding physical `columnName` is also
recognized through metadata. SQL uses the metadata's physical column. Source formulas use the
actual input row keys; they do not rename snake_case to camelCase.

For example, metadata describes physical `updated_at` with `propertyName: updatedAt`, and the
input rows contain `{id, name, updatedAt}`:

```json
{
  "data": { "__type__": "variable", "value": "read" },
  "writeType": "merge",
  "fieldMap": {
    "id": "id",
    "name": "name",
    "updatedAt": "updatedAt"
  }
}
```

Normal `sql-query` JSON rows derive property names from SQL column labels: `updated_at` becomes
`updatedAt`. Verify the actual query output before mapping; a differently shaped input may have
different keys. Target `updated_at: "updatedAt"` is also recognized, but source `"updated_at"`
does not read a row's `updatedAt` property.

The scalar value `"id"` is a row formula. Do not prefix it with `=` or wrap it as
`{"__type__":"constant","value":"id"}`; the latter is not a supported constant wrapper.
Formula string constants need formula quotes, for example `"'fixed'"`. Typed `template` / `variable`
values are resolved against the whole BizModel **before** row mapping, so they do not create a
per-row field reference. With `list-as-map`, use each entry's `value: "updatedAt"` for a row formula;
its `template` field is evaluated before mapping too.

Missing or empty `fieldMap` is rejected. Same-name fields still require explicit entries. An empty
mapping value remains empty/null; it does not request same-name mapping.

## Batch & Transaction

- `batchSize`：整体提交（`saveAsWhole: true`）时按此大小调用 JDBC `addBatch/executeBatch`，默认
  1000，范围 1-10000；超出范围的值直接失败。
- `transactionMode` / `errorPolicy` 省略时由 `saveAsWhole` 推导，显式配置与 `saveAsWhole` 冲突时
  失败，不静默改变老流程：
  - `transactionMode: flow` = 整个流程同一事务；`batch` = 每批独立事务。
  - `errorPolicy: stop` = 任一批失败即停止；`continue` = 失败批回滚后继续后续批（已提交批不受
    影响）。`flow` 事务下不允许 `continue`。
- 输入同形输出：数组输入返回完整数组；根/子对象主键写入后回填。逐行错误消息经截断处理，
  不直接落原始 SQLException 文本。
