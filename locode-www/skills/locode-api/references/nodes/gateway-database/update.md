# 元数据更新

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.Update`
- kind: `update`
- nodeType: `update`
- category: `gateway-database`
- description: 根据元数据表结构更新数据库，支持级联；输出数据集为输入数据（可回填生成值），不是影响行数或状态对象

Before generating with this contract, read [Usage rules](skill://locode-api/references/usage/gateway-database/update.md).

## Config Props

- `tableId`: string; required; setter=commandEnum, command=locode.database.listMetadataTableOptions - 元数据表ID
- `updateType`: enum; default=update; enum=new | update | delete | merge | softDelete | updateWithVersion; setter=enum - 修改类别
- `data`: object; required; default={"__type__":"variable","value":""}; setter=typedValue, valueKinds=variable|template|variable-template - 待更新的数据集。new/update/merge/updateWithVersion 使用对象字段，delete/softDelete 使用主键 Map；都必须使用原始元数据 propertyName，例如 userCode、userName；只有元数据字段名就是 id 时才用 id。不要使用过滤后缀 id_eq / userCode_eq，也不要使用物理列名。删除主键字段应和请求参数同名，例如 userCode -> __request_params.userCode，不要改成 id。
- `withChildrenDeep`: number; default=1 - 级联更新深度，0 不按深度级联
- `relations`: array; default=[]; setter=stringList - 按精确关系路径级联更新，例如 items、items.details；仅与显式非零的 withChildrenDeep 互斥，withChildrenDeep=0 可并存；空数组仅更新根对象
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

- `result`: 更新结果; object
