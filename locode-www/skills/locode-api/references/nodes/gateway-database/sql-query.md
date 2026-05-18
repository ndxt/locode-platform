# SQL 查询

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.SqlQuery`
- kind: `sql-query`
- nodeType: `sql-query`
- category: `gateway-database`
- description: 执行 SQL 查询语句

## Config Props

- `databaseId`: string; required; setter=commandEnum, command=locode.database.listBoundResourceOptions - 数据库ID, 必填
- `querySql`: string; required; setter=textarea - 查询 SQL 文本
- `isAppendRequestParams`: boolean; default=false - 是否将 HTTP 请求参数追加到查询条件，默认false
- `queryParams`: object; default={}; setter=mapTable, valueKinds=constant|template - 查询参数MAP
- `extraFilters`: object; default={}; setter=mapTable, valueKinds=constant|template - 额外过滤条件 MAP
- `firstRowAsObject`: boolean; default=false - 是否将第一行作为对象返回，默认false
- `offlineFile`: boolean; default=false; dependsOn={"field":"firstRowAsObject","op":"falsy"} - 是否输出离线文件，默认false
- `offlineFileFormat`: enum; default=csv; enum=csv | json | excel; setter=enum; dependsOn={"field":"offlineFile","value":true} - 离线文件格式：csv|json|excel，默认csv
- `isPaging`: boolean; default=false; dependsOn={"all":[{"field":"firstRowAsObject","op":"falsy"},{"field":"offlineFile","op":"falsy"}]} - 是否按分页查询，默认false
- `pageNo`: number; default=1; setter=typedValue, valueKinds=constant|template; dependsOn={"all":[{"field":"firstRowAsObject","op":"falsy"},{"field":"offlineFile","op":"falsy"},{"field":"isPaging","value":true}]} - 页码，默认1
- `pageSize`: number; default=20; setter=typedValue, valueKinds=constant|template|variable; dependsOn={"all":[{"field":"firstRowAsObject","op":"falsy"},{"field":"offlineFile","op":"falsy"},{"field":"isPaging","value":true}]} - 每页数量，默认20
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

