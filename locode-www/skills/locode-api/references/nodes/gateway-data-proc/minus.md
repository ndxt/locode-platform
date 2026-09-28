# 数据差集

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.Minus`
- kind: `minus`
- nodeType: `minus`
- category: `gateway-data-proc`
- description: 求两个集合的差集数据，筛选主数据中主键不在从数据集中的记录

## Config Props

- `data`: object; default={"__type__":"variable","value":""}; setter=typedValue, valueKinds=variable|template - 数据集名.变量1
- `data2`: object; default={"__type__":"variable","value":""}; setter=typedValue, valueKinds=variable|template - 数据集名.变量2
- `primaryKeyMap`: object; default={}; setter=mapTable, valueKinds=constant|template - 主键映射，必填，用于比较两个数据集的主键
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `main`: 主数据集; array
- `sub`: 从数据集; array

### Outputs

- `output`: 差集; array
