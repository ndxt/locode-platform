# SQLite 输入

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.SqliteIn`
- kind: `sqlite-in`
- nodeType: `sqlite-in`
- category: `gateway-file`
- description: 从 SQLite 读取

## Config Props

- `file`: object; required; default={"__type__":"filePath","value":""}; setter=file, valueKinds=filePath|fileId|variable - SQLite 数据库文件
- `readType`: enum; default=allTables; enum=singleTable | sql | multiTables | allTables; setter=enum - 读取类型: singleTable(单表)、sql(SQL查询)、multiTables(多表)、allTables(所有表,默认)
- `tableName`: string; setter=typedValue, valueKinds=constant|template; dependsOn={"field":"readType","value":"singleTable"} - 表名，readType=singleTable 时使用
- `querySQL`: string; setter=code; dependsOn={"field":"readType","value":"sql"} - 查询SQL，readType=sql 时使用
- `tableNames`: array; default=[]; setter=stringList; dependsOn={"field":"readType","value":"multiTables"} - 表名列表(逗号分隔)，readType=multiTables 时使用
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `params`: 参数; object

### Outputs

- `data`: 数据; array
