# SQL 执行

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.SqlRun`
- kind: `sql-run`
- nodeType: `sql-run`
- category: `gateway-database`
- description: 执行 update、insert、delete 或存储过程调用

## Config Props

- `databaseId`: string; required; setter=commandEnum, command=locode.database.listBoundResourceOptions - 数据库ID
- `runSql`: string; required; default=; setter=textarea - 执行 SQL 或存储过程调用
- `isBatch`: boolean; default=false - 是否批量执行
- `isAppendRequestParams`: boolean; default=false; dependsOn={"field":"isBatch","op":"falsy"} - 是否添加请求参数，isBatch = false时有效
- `runParams`: object; default=`{"__type__":"variable","value":""}`; setter=typedValue, valueKinds=variable|template - SQL 参数，可以是数组(isBatch=true)或对象(isBatch=false)
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。

## Ports

### Inputs

- `params`: 参数; object

### Outputs

- `result`: 执行结果; object

## Hard Rules

- `runSql` uses named SQL parameters such as `:userCode`; never put Gateway context roots such as
  `__request_params.userCode` or `__request_body.status` inside SQL text.
- Map request/body data into `runParams`. For POST/PUT object APIs use `__request_body`, and for
  GET/DELETE APIs use `__request_params`.
- Default `isAppendRequestParams` to `false`; use it only for legacy/manual APIs where accepting all
  request params into the SQL parameter map is intentional.
- `isBatch: true` means `runParams` is an array and each object executes the SQL once. For
  `where id in (:ids)`, keep `isBatch: false` and pass an array as the `ids` parameter.
