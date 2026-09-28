# 数据关联

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.Join`
- kind: `join`
- nodeType: `join`
- category: `gateway-data-proc`
- description: 类似数据库 JOIN 操作，对两个数据集进行左右连接

## Config Props

- `data`: object; default={"__type__":"variable","value":""}; setter=typedValue, valueKinds=variable|template - 数据集名.变量1
- `data2`: object; default={"__type__":"variable","value":""}; setter=typedValue, valueKinds=variable|template - 数据集名.变量2
- `joinType`: enum; default=inner; enum=inner | left | right | outer | append; setter=enum - 连接类型：inner|left|right|outer|append，默认inner
- `primaryKeyMap`: object; default={}; setter=mapTable, valueKinds=constant|template - 主键映射
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `left`: 主数据集; array
- `right`: 从数据集; array

### Outputs

- `output`: 输出; array
