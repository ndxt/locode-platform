# 数据赋值

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.Assignment`
- kind: `assignment`
- nodeType: `assignment`
- category: `gateway-data-proc`
- description: 给一个已存在的数据集进行赋值

## Config Props

- `targetData`: object; required; expression; default={"__type__":"leftValue","value":""}; setter=leftValue - 目标数据集，指向需要添加派生字段的数据集
- `assignType`: enum; default=assign; enum=assign | append | merge | property | delete; setter=enum - 赋值方式：assign | append | merge | property | delete，默认assign
- `property`: string; setter=text; dependsOn={"any":[{"field":"assignType","value":"append"},{"field":"assignType","value":"property"},{"field":"assignType","value":"delete"}]}
- `data`: any; required; setter=typedValue, valueKinds=constant|template|variable; dependsOn={"not":{"field":"assignType","value":"delete"}} - 根据描述语言生成新的数据集
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。

## Ports

### Inputs

- `input`: 输入; any

### Outputs

- `output`: 输出; any

