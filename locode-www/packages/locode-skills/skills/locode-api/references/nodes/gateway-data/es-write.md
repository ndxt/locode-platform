# ES 写入

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.EsWrite`
- kind: `es-write`
- nodeType: `es-write`
- category: `gateway-data`
- description: 写入数据到 Elasticsearch

## Config Props

- `databaseId`: string; required; setter=commandEnum, command=locode.database.listBoundResourceOptions - ES 数据库资源ID
- `index`: string; required; setter=typedValue, valueKinds=constant|template - 索引名
- `optType`: enum; enum=insert | update | delete | merge; setter=enum - 操作方式 insert | update | delete | merge
- `documentId`: string; required; setter=typedValue, valueKinds=constant|template - 主键字段名，所有操作类型都需要：insert/update/merge时为数据中的主键字段名，delete时为要删除的文档ID
- `data`: object; default={"**type**":"variable","value":""}; setter=typedValue, valueKinds=variable|template|variable-template; dependsOn={"field":"optType","op":"ne","value":"delete"} - 写入的数据
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `data`: 数据; object

### Outputs

- `result`: 写入结果; object
