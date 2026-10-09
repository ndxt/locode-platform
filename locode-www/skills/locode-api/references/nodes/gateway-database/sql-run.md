# SQL 执行

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.SqlRun`
- kind: `sql-run`
- nodeType: `sql-run`
- category: `gateway-database`
- description: 执行 SQL，返回 {affectedRows, sql, parameters}；sql 为实际 JDBC SQL，parameters 为按占位符顺序绑定的参数数组。批量执行时 affectedRows 为合计，sql 和 parameters 为逐次执行的对应数组。错误走平台异常通道。

Before generating with this contract, read [Usage rules](skill://locode-api/references/usage/gateway-database/sql-run.md).

## Config Props

- `databaseId`: string; required; setter=commandEnum, command=locode.database.listBoundResourceOptions - 数据库ID
- `runSql`: string; required; default=; setter=code - 执行单条 SQL 或一次存储过程调用；多条 SQL 请拆分为多个 sql-run 节点
- `isBatch`: boolean; default=false - 是否批量执行
- `isAppendRequestParams`: boolean; default=false; dependsOn={"field":"isBatch","op":"falsy"} - 是否添加请求参数，isBatch = false时有效
- `runParamTypes`: object; default={}; setter=code - 静态 SQL 命名参数类型，仅支持 CLOB 类型，例如 {formJson: "CLOB"}；值须为字符串或 null，空字符串按 NULL 绑定。类型不能来自变量或表达式；参数须在实际 SQL 中出现。重复参数分别绑定，未声明参数保持默认行为。
- `runParams`: object; default={}; setter=mapTable, valueKinds=variable|template|constant - SQL 执行参数 Map；非批量模式下 key 是 SQL 参数名，value 可绑定请求体或请求参数表达式。批量数组执行仍可手写 JSON，但不是默认编辑形态。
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

- `result`: 执行结果（affectedRows / sql / parameters）; object
