# 跨行计算

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.InterLine`
- kind: `inter-line`
- nodeType: `inter-line`
- category: `gateway-data-proc`
- description: 类似 Oracle lag/lead 函数，在同一分组中按排序进行跨行操作

## Config Props

- `data`: object; default={"**type**":"variable","value":""}; setter=typedValue, valueKinds=variable|template - 数据集名.变量名
- `groupBy`: array; default=[]; setter=stringList - fieldName，fieldName2，fieldName3
- `sortBy`: array; default=[]; setter=stringList - fieldName，fieldName2，fieldName3
- `calcFields`: array; default=[]; setter=objectList - calcFields 列表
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

- `output`: 输出; array
