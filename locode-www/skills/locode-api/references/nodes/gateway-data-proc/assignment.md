# 数据赋值

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.Assignment`
- kind: `assignment`
- nodeType: `assignment`
- category: `gateway-data-proc`
- description: 向指定目标赋值；生成时只使用已有的其他数据集或属性，不对当前节点自身赋值

Before generating with this contract, read [Usage rules](skill://locode-api/references/usage/gateway-data-proc/assignment.md).

## Config Props

- `targetData`: object; required; expression; default={"__type__":"leftValue","value":""}; setter=leftValue - 生成时指向此前已存在的其他数据集或其属性，禁止使用当前 assignment 节点自身 ID
- `assignType`: enum; default=assign; enum=assign | append | merge | property | delete; setter=enum - 赋值方式：assign | append | merge | property | delete，默认assign
- `property`: string; setter=text; dependsOn={"any":[{"field":"assignType","value":"append"},{"field":"assignType","value":"property"},{"field":"assignType","value":"delete"}]}
- `data`: any; required; setter=typedValue, valueKinds=constant|template|variable; dependsOn={"not":{"field":"assignType","value":"delete"}} - 要赋给已有目标的值；新数据集用 define-data 组装，不进行自赋值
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
