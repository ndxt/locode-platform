# SQL 查询

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.SqlQuery`
- kind: `sql-query`
- nodeType: `sql-query`
- category: `gateway-database`
- description: 执行 SQL 查询；默认数组结果直接保存到当前节点 ID 的数据集，typed variable 的 value 使用节点 ID（如 node_sql），不要追加 .rows；rows 只是连线输出端口，不是结果属性。firstRowAsObject 为对象，分页信息模式为 {objList,pageDesc}，离线模式为文件数据

Before generating with this contract, read [Usage rules](skill://locode-api/references/usage/gateway-database/sql-query.md).

## Config Props

- `databaseId`: string; required; setter=commandEnum, command=locode.database.listBoundResourceOptions - 数据库ID, 必填
- `querySql`: string; required; setter=code - 查询 SQL 文本。条件表达式和片段源参数来自配置的 queryParams；默认不追加请求参数。预处理使用不同 SQL 别名，如 [userName:(like)userNameLike| ... :userNameLike]，保留源 key userName；已规范化的 LIKE 模式不要重复预处理。不要直接写 __request_params / __request_body。
- `isAppendRequestParams`: boolean; default=false - 是否将 HTTP 请求参数整体追加到 SQL 参数 Map，默认false；建议显式配置 queryParams
- `queryParams`: object; default={}; setter=mapTable, valueKinds=constant|template - SQL 查询参数 Map。key 包含条件/片段源参数和直接绑定参数，例如 userName/status/pageNo/pageSize；value/template 可从 __request_params 映射。预处理别名 userNameLike 由翻译生成，不再配置同名值，避免最终合并冲突。仅配置别名会使读取源 key 的条件失效。分页可在此提供 pageNo/pageSize，也可用同名顶层配置，无需重复；顶层非 null 值覆盖此 Map 的同名值。
- `extraFilters`: object; default={}; setter=mapTable, valueKinds=constant|template - 额外过滤条件 MAP，仅用于替换 SQL 中的 {condition}；不同于参数驱动 SQL 的权限锚点 {table alias}。
- `firstRowAsObject`: boolean; default=false - 是否将第一行作为对象返回，默认false
- `offlineFile`: boolean; default=false; dependsOn={"field":"firstRowAsObject","op":"falsy"} - 是否输出离线文件，默认false
- `offlineFileFormat`: enum; default=csv; enum=csv | json | excel; setter=enum; dependsOn={"field":"offlineFile","value":true} - 离线文件格式：csv|json|excel，默认csv
- `isPaging`: boolean; default=false; dependsOn={"all":[{"field":"firstRowAsObject","op":"falsy"},{"field":"offlineFile","op":"falsy"}]} - 是否按分页查询，默认false
- `pageNo`: number; default=1; setter=typedValue, valueKinds=constant|template; dependsOn={"all":[{"field":"firstRowAsObject","op":"falsy"},{"field":"offlineFile","op":"falsy"},{"field":"isPaging","value":true}]} - 页码，默认1；非 null 顶层配置会覆盖 queryParams.pageNo，无需两处重复配置
- `pageSize`: number; default=20; setter=typedValue, valueKinds=constant|template|variable; dependsOn={"all":[{"field":"firstRowAsObject","op":"falsy"},{"field":"offlineFile","op":"falsy"},{"field":"isPaging","value":true}]} - 每页数量，默认20；非 null 顶层配置会覆盖 queryParams.pageSize，无需两处重复配置
- `isReturnPageInfo`: boolean; default=false; dependsOn={"all":[{"field":"firstRowAsObject","op":"falsy"},{"field":"offlineFile","op":"falsy"},{"field":"isPaging","value":true}]} - 是否返回分页数据，仅分页查询时有效，默认false
- `fetchSize`: number; dependsOn={"all":[{"field":"firstRowAsObject","op":"falsy"},{"field":"offlineFile","op":"falsy"}]} - JDBC ResultSet fetch size，可选；不配置时使用驱动默认值
- `limit`: number; dependsOn={"field":"firstRowAsObject","op":"falsy"} - 单次节点允许读取的最大行数，可选；超过时按既有截断/限额语义处理
- `timeoutSeconds`: number - JDBC 查询超时时间（秒），可选；与 API deadline 取较小值
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `params`: 查询参数; object

### Outputs

- `rows`: 结果集; any
