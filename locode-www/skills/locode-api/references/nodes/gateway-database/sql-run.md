# SQL 执行

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.SqlRun`
- kind: `sql-run`
- nodeType: `sql-run`
- category: `gateway-database`
- description: 执行 SQL，返回包含 affectedRows、sql、parameters 的对象；错误走平台异常通道。

## Config Props

- `databaseId`: string; required; setter=commandEnum, command=locode.database.listBoundResourceOptions - 数据库ID
- `runSql`: string; required; default=; setter=code - 执行单条 SQL 或一次存储过程调用；多条 SQL 请拆分为多个 sql-run 节点
- `isBatch`: boolean; default=false - 是否批量执行
- `isAppendRequestParams`: boolean; default=false; dependsOn={"field":"isBatch","op":"falsy"} - 是否添加请求参数，isBatch = false时有效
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

## Result Contract (sql-run-v2)

The node dataset is always an object; no output-mode option is needed.

- `affectedRows`: total rows affected, including zero when a conditional update did not match.
- `sql`: actual JDBC SQL with positional placeholders. In batch mode, an array of SQL strings in execution order.
- `parameters`: the positional parameter array corresponding to `sql`. In batch mode, an array of parameter arrays matching each SQL entry; expanded collection parameters are included.

For a conditional claim, branch on `claimRequest.affectedRows == 1`. SQL execution failure still throws through the existing DDE error/transaction handling, never returns a success object containing `error`. Do not infer cross-resource atomicity from one successful node.

Migration: the former single-row output was a QueryAndNamedParams object, and the batch output was a SQL string. Consumers of those outputs must adopt this object contract; `parameters` now describes actual positional bindings, not a named parameter map.

## Hard Rules

- A `sql-run` node represents exactly one SQL statement or one stored procedure/function call.
  Split multiple DML statements into multiple connected `sql-run` nodes.
- `runSql` uses named SQL parameters such as `:userCode`; never put Gateway context roots such as
  `__request_params.userCode` or `__request_body.status` inside SQL text.
- Map request/body data into explicit `runParams.<paramName>` keys. For POST/PUT object APIs use
  `__request_body.<field>`, and for GET/DELETE APIs use `__request_params.<field>`.
- Direct request/body field mappings should use `variable`, for example
  `{ "__type__": "variable", "value": "__request_body.userCode" }`. Use `template` only for
  computed/default values such as `=if(...)`.
- Keep `isAppendRequestParams` `false` in generated APIs. It appends `__request_params`, not
  POST/PUT JSON body fields.
- Do not set `runParams` to a whole-object variable such as `__request_body`; bind each SQL
  parameter separately.
- `isBatch: false`: `runParams` must be an object; backend translates parameter-driven SQL once.
  Use this for optional fragments and array `IN` expansion with `(CREEPFORIN)paramName`.
- `isBatch: true`: `runParams` must resolve to an array of row objects; backend executes the same
  plain named SQL once per row object. Do not use it for `where id in (:ids)`.
- For `where id in (:ids)`, keep `isBatch: false`, pass an array as the `ids` parameter, and use
  `(CREEPFORIN)ids` in the parameter-driver SQL fragment.
