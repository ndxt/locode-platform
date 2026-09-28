# 生成树形

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.ToTree`
- kind: `to-tree`
- nodeType: `to-tree`
- category: `gateway-data-proc`
- description: 将列表数据转换为树形结构的数据集

Before generating with this contract, read [Usage rules](skill://locode-api/references/usage/gateway-data-proc/to-tree.md).

## Config Props

- `data`: object; default={"__type__":"variable","value":""}; setter=typedValue, valueKinds=variable|template - 数据集名.变量名
- `parentExpress`: string - 数据记录中 从父记录中获取的值的 表达式，和下面的值相等表示父子关系成立
- `childExpress`: string - 数据记录中 从子记录中获取的值的 表达式，和上面的值相等表示子父关系成立
- `childrenFiled`: string; default=children - 子记录集的字段名，默认children，它是一个树形结构的数组
- `maxDepth`: number; default=-1 - 最大树深度，未配置时不额外限制
- `maxNodes`: number; default=-1 - 最大节点数，未配置时遵循执行上下文限制
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `input`: 输入; array

### Outputs

- `output`: 树形数据; array
