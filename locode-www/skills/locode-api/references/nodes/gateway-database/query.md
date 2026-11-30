# 元数据查询

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.Query`
- kind: `query`
- nodeType: `query`
- category: `gateway-database`
- description: 根据元数据对象查询，支持单个对象查询和列表查询

Before generating with this contract, read [Usage rules](skill://locode-api/references/usage/gateway-database/query.md).

## Config Props

- `tableId`: string; required; default=; setter=commandEnum, command=locode.database.listMetadataTableOptions - 元数据表ID, 必填
- `queryType`: enum; default=get; enum=get | list; setter=enum - 查询类别：get|list，默认get
- `withChildrenDeep`: number; default=1; dependsOn={"field":"queryType","value":"get"} - 级联查询深度，仅 queryType=get 时有效，默认1
- `relations`: array; default=[]; setter=stringList; dependsOn={"field":"queryType","value":"get"} - queryType=get 时按精确关系路径加载子表，例如 items、items.details；与 withChildrenDeep 互斥，空数组仅查询根对象
- `queryParams`: object; default={}; setter=mapTable, valueKinds=constant|template - queryType=list 时是元数据过滤参数，过滤 key 使用元数据 propertyName 加后台过滤后缀/预处理，例如 `(like)userName_lk`、`status_eq`；列表查询需要显式配置 queryParams，不要开启追加请求参数。queryType=get 时是原始主键映射，允许显式模板读取 __request_body、前序节点数据集或 __request_params；前序数据集必须先执行产生。get 不限制 HTTP 方法。标准详情 GET 的 URL 参数与主键同名时可省略 queryParams 并追加请求参数；使用真实主键 propertyName，例如 `userCode`，不要改成 `id` 或写 `userCode_eq`。排序使用独立 sort/order 配置，可信固定 SQL 片段可用 `orderBy`。分页使用独立 pageNo/pageSize 配置，不要放在 queryParams。value/template 使用后台变量模板语法，例如 `${__request_params.userName}`。不要使用 `_like` 或 `{{ ... }}`。
- `isAppendRequestParams`: boolean; default=false - 是否将 __request_params 追加到查询参数映射，不包含请求体或前序数据集。列表查询保持 false 并显式配置 queryParams；标准详情 GET 的 URL 参数与主键同名时可开启并省略 queryParams。请求体或前序数据集主键查询可保持 false 并显式映射
- `sort`: string; default=; setter=typedValue, valueKinds=constant|template|variable; dependsOn={"field":"queryType","value":"list"} - 列表排序字段，使用元数据 propertyName，例如 addTime、userName；除非明确固定排序，建议模板 `=if(__request_params.sort == null || __request_params.sort == '', 'addTime', __request_params.sort)`
- `order`: string; default=; setter=typedValue, valueKinds=constant|template|variable; dependsOn={"field":"queryType","value":"list"} - 列表排序方向，使用 asc 或 desc；除非明确固定排序，建议模板 `=if(__request_params.order == null || __request_params.order == '', 'desc', __request_params.order)`
- `pageNo`: number; default=1; setter=typedValue, valueKinds=constant|template|variable; dependsOn={"field":"queryType","value":"list"} - 列表分页页码，可绑定 `${__request_params.pageNo}`；为空时使用后台默认1
- `pageSize`: number; default=20; setter=typedValue, valueKinds=constant|template|variable; dependsOn={"field":"queryType","value":"list"} - 列表分页每页数量，可绑定 `${__request_params.pageSize}`；为空时使用后台默认20
- `isReturnPageInfo`: boolean; default=true; dependsOn={"field":"queryType","value":"list"} - 是否返回分页数据，仅 queryType=list 时有效，默认false
- `desensitize`: boolean; default=false - 结果是否脱敏处理，默认false
- `mapTableHorizontalExample`: object; default={}; setter=mapTable, valueKinds=constant|template - mapTable 水平布局示例，回写为 key/value 对象 MAP
- `mapTableTableExample`: object; default={}; setter=mapTable, valueKinds=constant|template - mapTable 表格布局示例，回写为 key/value 对象 MAP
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

- `result`: 查询结果; any
