# SQL 写入

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.SqlWrite`
- kind: `sql-write`
- nodeType: `sql-write`
- category: `gateway-database`
- description: 将指定的数据写入到关系型数据库的特定表中

Before generating with this contract, read [Usage rules](skill://locode-api/references/usage/gateway-database/sql-write.md).

## Config Props

- `tableId`: string; required; default=; setter=commandEnum, command=locode.database.listMetadataTableOptions - 元数据表ID
- `data`: object; default={"__type__":"variable","value":""}; setter=typedValue, valueKinds=variable|template|variable-template - 数据集
- `fieldMap`: object; required; setter=mapTable, valueKinds=constant|template - 必填非空映射：目标元数据字段 → 当前输入行公式；同名也须显式映射，公式不加=前缀
- `batchSize`: number - 整体提交时的 JDBC batch 大小，默认 1000，范围 1-10000
- `transactionMode`: enum; enum=flow | batch; setter=enum - 可选事务边界；省略时由 saveAsWhole 推导
- `errorPolicy`: enum; enum=stop | continue; setter=enum - 可选批次错误策略；flow 事务不允许 continue
- `writeType`: enum; default=insert; enum=insert | merge | update | insertIgnore; setter=enum - insert | merge | update
- `saveAsWhole`: boolean; default=false - true | false , 整体提交，还是逐条提交
- `resultTag`: string; default=__rmdb_writer_result; dependsOn={"field":"saveAsWhole","op":"falsy"} - 写入结果标记项， saveAsWhole = false 有效
- `resultMsgTag`: string; default=__rmdb_writer_result_msg; dependsOn={"field":"saveAsWhole","op":"falsy"} - 写入结果信息标记项，一般错误时会添加， saveAsWhole = false 有效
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

- `result`: 写入结果; object
