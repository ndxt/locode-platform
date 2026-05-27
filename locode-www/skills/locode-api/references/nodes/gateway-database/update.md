# 元数据更新

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.Update`
- kind: `update`
- nodeType: `update`
- category: `gateway-database`
- description: 根据元数据中的表结构自动更新数据库，支持级联更新

## Config Props

- `tableId`: string; required; setter=commandEnum, command=locode.database.listMetadataTableOptions - 元数据表ID
- `updateType`: enum; default=update; enum=new | update | delete | merge | softDelete | updateWithVersion; setter=enum - 修改类别
- `data`: object; required; default={"**type**":"variable","value":""}; setter=typedValue, valueKinds=variable|template - 待更新的数据集。元数据更新数据使用 lowerCamelCase 运行时字段名，例如 `userName`、`loginName`、`userCodeAbc`，不要把物理列名 `USER_NAME` / `user_name` 放进请求体。
- `withChildrenDeep`: number; default=0 - 级联查询深度
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。

## Ports

### Inputs

- `data`: 数据; object

### Outputs

- `result`: 更新结果; object
