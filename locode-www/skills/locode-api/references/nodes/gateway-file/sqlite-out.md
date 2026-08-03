# SQLite 输出

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.SqliteOut`
- kind: `sqlite-out`
- nodeType: `sqlite-out`
- category: `gateway-file`
- description: 输出到 SQLite

## Config Props

- `data`: object; default={"**type**":"variable","value":""}; setter=typedValue, valueKinds=variable|template|variable-template - 数据源，支持单表或多表数据
- `dataModel`: enum; default=single; enum=single | multiTables; setter=enum - 数据模型类型，single(默认) - 列表作为表, multiTables - 多表模式
- `tableName`: string; dependsOn={"field":"dataModel","value":"single"} - 表名，单表模式时必填
- `primaryKey`: string; default=id; dependsOn={"field":"dataModel","value":"single"} - 表主键，支持逗号分隔的复合主键，默认id，单表模式时有效
- `primaryKeyMap`: object; default={}; setter=mapTable, valueKinds=constant|template; dependsOn={"field":"dataModel","value":"multiTables"} - 主键字段名，多表模式
- `defaultPrimaryKey`: string; default=id; dependsOn={"field":"dataModel","value":"multiTables"} - 默认主键字段名，multiTables 模式下使用，默认为 'id'
- `fileName`: string; setter=typedValue, valueKinds=template|constant - 导出的数据库文件名，支持动态模板
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `data`: 数据; array

### Outputs

- `result`: 结果; object
