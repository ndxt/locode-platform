# ES 查询

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.EsQuery`
- kind: `es-query`
- nodeType: `es-query`
- category: `gateway-data`
- description: 执行 Elasticsearch 查询

## Config Props

- `databaseId`: string; required; setter=commandEnum, command=locode.database.listBoundResourceOptions - ES 数据库资源ID
- `index`: string; required; setter=typedValue, valueKinds=constant|template - 查询的索引名
- `queryWord`: string; required; setter=typedValue, valueKinds=constant|template - 查询关键字
- `minimumShouldMath`: number; default=0.7 - 最小匹配度
- `highlightColor`: string; default=#FFFF00; setter=color - 高亮颜色
- `filterMap`: object; default={}; setter=mapTable, valueKinds=constant|template - 这个是过滤条件； key为带查询语义后缀的字段名，value或者template为对应的过滤参数
- `queryFields`: object; default={}; setter=mapTable, valueKinds=constant|template - 查询返回的字段列表； key为返回的字段名，value为true|false 是否高亮显示
- `sortFields`: object; default={}; setter=mapTable, valueKinds=constant|template - 排序字段； key为排序的字段名，value为ASC|DESC 排序方式
- `pageNo`: number; default=1; setter=typedValue, valueKinds=constant|template - 1 页码
- `pageSize`: string; default=20; setter=typedValue, valueKinds=constant|template - 20 每页数量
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

- `result`: 查询结果; array
