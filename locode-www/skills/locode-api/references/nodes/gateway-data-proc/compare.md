# 数据比较

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.Compare`
- kind: `compare`
- nodeType: `compare`
- category: `gateway-data-proc`
- description: 比较两个数据集之间的变化

Before generating with this contract, read [Usage rules](skill://locode-api/references/usage/gateway-data-proc/compare.md).

## Config Props

- `data`: string; expression; default=; setter=expression - 第一个对象,变量表达式
- `data2`: string; expression; default=; setter=expression - 第二个对象,变量表达式
- `keyFields`: array; default=[]; setter=stringList - 集合比较时用于对齐记录的主键字段；单对象模式不配置
- `compareFields`: array; default=[]; setter=stringList - 集合比较时需要比较的字段，未配置时比较非主键字段
- `tolerance`: number; default=0 - 集合数值比较容差，默认0
- `maxDetails`: number; default=1000 - 集合比较明细上限，默认1000
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `old`: 旧数据集; array
- `new`: 新数据集; array

### Outputs

- `output`: 比较结果; object
