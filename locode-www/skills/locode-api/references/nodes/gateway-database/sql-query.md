# SQL 查询

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.SqlQuery`
- kind: `sql-query`
- nodeType: `sql-query`
- category: `gateway-database`
- description: 执行 SQL 查询语句

## Config Props

- `databaseId`: string; required; setter=commandEnum, command=locode.database.listBoundResourceOptions - 数据库ID, 必填
- `querySql`: string; required; setter=textarea - 查询 SQL 文本。支持参数驱动 SQL 条件片段，SQL 内只引用参数 Map 名称和 `:命名参数`，不要直接写 `__request_params` / `__request_body`。SqlQuery 会把结果列名从 `snake_case` 自动转成驼峰；普通物理列不要写 `AS camelCase`，表达式或重名列需要别名时使用稳定的 `snake_case` 别名。
- `isAppendRequestParams`: boolean; default=false - 是否将 HTTP 请求参数整体追加到 SQL 参数 Map，默认false；建议显式配置 queryParams
- `queryParams`: object; default={}; setter=mapTable, valueKinds=constant|template - SQL 查询参数 Map。key 是 SQL 参数名，例如 `userName` / `pageNo` / `pageSize`；value/template 可从 `__request_params` 映射。分页 SQL 当前需显式提供 `pageNo` / `pageSize`。
- `extraFilters`: object; default={}; setter=mapTable, valueKinds=constant|template - 额外过滤条件 MAP，仅用于替换 SQL 中的 `{condition}`；不同于参数驱动 SQL 的权限锚点 `{table alias}`。
- `firstRowAsObject`: boolean; default=false - 是否将第一行作为对象返回，默认false
- `offlineFile`: boolean; default=false; dependsOn={"field":"firstRowAsObject","op":"falsy"} - 是否输出离线文件，默认false
- `offlineFileFormat`: enum; default=csv; enum=csv | json | excel; setter=enum; dependsOn={"field":"offlineFile","value":true} - 离线文件格式：csv|json|excel，默认csv
- `isPaging`: boolean; default=false; dependsOn={"all":[{"field":"firstRowAsObject","op":"falsy"},{"field":"offlineFile","op":"falsy"}]} - 是否按分页查询，默认false
- `pageNo`: number; default=1; setter=typedValue, valueKinds=constant|template; dependsOn={"all":[{"field":"firstRowAsObject","op":"falsy"},{"field":"offlineFile","op":"falsy"},{"field":"isPaging","value":true}]} - 页码，默认1；当前 SQL query 后台分页读取最终参数 Map，生成配置时也要写 `queryParams.pageNo`
- `pageSize`: number; default=20; setter=typedValue, valueKinds=constant|template|variable; dependsOn={"all":[{"field":"firstRowAsObject","op":"falsy"},{"field":"offlineFile","op":"falsy"},{"field":"isPaging","value":true}]} - 每页数量，默认20；当前 SQL query 后台分页读取最终参数 Map，生成配置时也要写 `queryParams.pageSize`
- `isReturnPageInfo`: boolean; default=false; dependsOn={"all":[{"field":"firstRowAsObject","op":"falsy"},{"field":"offlineFile","op":"falsy"},{"field":"isPaging","value":true}]} - 是否返回分页数据，仅分页查询时有效，默认false
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。

## Ports

### Inputs

- `params`: 查询参数; object

### Outputs

- `rows`: 结果集; array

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

- Default output is an array: use `node_sql.size > 0` and `node_sql[0].fieldName` in branch
  expressions.
- `firstRowAsObject: true` outputs one object: `node_sql.fieldName` is valid.
- `isPaging: true` with `isReturnPageInfo: true` outputs `{ objList, pageDesc }`: use
  `node_sql.objList.size > 0` and `node_sql.objList[0].fieldName`.
- Returned column names are camelCase after backend conversion, so access `stockId`, not
  `stock_id`.
- A script reading a `sql-query` row gets a Java/Fastjson object with converted keys, so use
  `stock.get("stockNum")`, not `stock.get("stock_num")`.
- When `offlineFile: true`, the node stores a file dataset instead of rows. For Excel downloads set
  `offlineFileFormat: "excel"` and return the node through `end.resultType: "file"`.
