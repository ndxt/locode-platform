# 数据合并

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.Union`
- kind: `union`
- nodeType: `union`
- category: `gateway-data-proc`
- description: 把两个数据集合并成一个新的数据集

## Config Props

- `data`: object; default={"**type**":"variable","value":""}; setter=typedValue, valueKinds=variable|template - 数据集名.变量名
- `data2`: object; default={"**type**":"variable","value":""}; setter=typedValue, valueKinds=variable|template - 数据集名.变量名
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `left`: 数据集 A; array
- `right`: 数据集 B; array

### Outputs

- `output`: 输出; array
