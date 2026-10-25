# SQL 查询 — Usage

For parameter-driven SQL syntax, read the [SQL query base](../../recipes/sql-query-base.md) and
the [compact conditional fragments](../../recipes/sql-query-compact-fragment.md), including
the same-name `[:name | ... :name]` form.

## Query Params From POST/PUT Body

`sql-query.queryParams` 的编辑器契约是 `constant|template`。如果 POST/PUT 接口需要用
request body 做查询参数，不要写 `variable`，也不要直接写 `=__request_body.applyId` 或
`{__request_body.applyId}`（旧写法 `${__request_body.applyId}`）；这些写法在 SQL 查询参数 Map 中容易解析为空或在编辑器中显示为错误类型。

先用原生 `define-data` 从 `__request_body` 组装 `node_body`（本例提取 `applyId`），
结构与连线规则见[原生数据组装 recipe](../../recipes/data-shaping-define-assignment.md)。

然后 `sql-query` 使用模板参数：

```json
{
  "querySql": "SELECT APPLY_ID FROM BLANK_CERT_APPLICATION WHERE APPLY_ID = :applyId",
  "queryParams": {
    "applyId": { "__type__": "template", "value": "=node_body.applyId" }
  }
}
```

按该 recipe 的源节点规则串联：`node_body(define-data) -> sql-query -> ...`。

## Edge Handles

- Incoming query/request data uses `targetHandle: "params"`.
- Outgoing edges from `sql-query` must use `sourceHandle: "rows"`. Do not use
  `sourceHandle: "result"` for `sql-query`; `result` is a different node contract's output port.
- A common `sql-query -> end` edge is:

```json
{
  "source": "node_sql",
  "sourceHandle": "rows",
  "target": "node_end",
  "targetHandle": "result"
}
```

## Return Shape

- Default output is an array: use `node_sql.size > 0` and `${node_sql[0].fieldName}` in branch
  expressions.
- `firstRowAsObject: true` outputs one object: `node_sql.fieldName` is valid.
- `isPaging: true` with `isReturnPageInfo: true` outputs `{ objList, pageDesc }`: use
  `node_sql.objList.size > 0` and `${node_sql.objList[0].fieldName}`.
- Returned column names are camelCase after backend conversion, so access `stockId`, not
  `stock_id`.
- A script reading a `sql-query` row gets a Java/Fastjson object with converted keys, so use
  `stock.get("stockNum")`, not `stock.get("stock_num")`.
- When `offlineFile: true`, the node stores a file dataset instead of rows. For Excel downloads set
  `offlineFileFormat: "excel"` and return the node through `end.resultType: "file"`.

The `rows` port is `any` because these are different native shapes. It identifies an execution
edge; it does not add a `node_sql.rows` wrapper or copy query output into downstream parameters.
Bind the actual dataset through the downstream node's config. A count object may precede a range
loop whose bounds read the count result; a page array may be written as one batch without a row loop.

## Read Limits

`fetchSize` / `limit` / `timeoutSeconds` are optional read controls (ignored for `firstRowAsObject`
and, for `fetchSize`, for `offlineFile`):

- `fetchSize` is passed straight to the JDBC driver `Statement.setFetchSize` for cursor-style reads of
  large result sets. Invalid values (< -1 or over the platform cap) fail the node.
- `limit` caps the rows a single node invocation reads; `limit == 0` is invalid. When `limit > 0` and
  smaller than `pageSize`, the current page may be truncated, so `totalRows` is marked unknown rather
  than misreported as the last page.
- `timeoutSeconds` is combined with the API `deadline` (the smaller wins) and applied as the JDBC
  query timeout.
