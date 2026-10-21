# 字段映射

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.Map`
- kind: `map`
- nodeType: `map`
- category: `gateway-data-proc`
- description: 以一个主输入数据集逐行映射新的节点结果；表达式可用 __. 引用其他数据集

Before generating with this contract, read [Usage rules](skill://locode-api/references/usage/gateway-data-proc/map.md).

## Config Props

- `data`: object; default={"__type__":"variable","value":""}; setter=typedValue, valueKinds=variable|template - 数据集名.变量名
- `fieldMap`: object; default={}; setter=mapTable, valueKinds=constant|template - 字段映射关系，key为字段名，value为计算表达式
- `normalize`: object; default={}; setter=mapTable, valueKinds=constant|template - 可选标准化规则：trim、lower、upper、collapseWhitespace、nullIfBlank、string、number、coalesce:默认值；仅允许受限函数
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `input`: 输入; any

### Outputs

- `output`: 输出; any
