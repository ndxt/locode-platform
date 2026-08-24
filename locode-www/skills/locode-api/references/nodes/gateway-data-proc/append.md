# 添加字段

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.Append`
- kind: `append`
- nodeType: `append`
- category: `gateway-data-proc`
- description: 在指定的数据集中添加新的属性或修改属性

## Config Props

- `targetData`: object; required; expression; default={"**type**":"leftValue","value":""}; setter=leftValue - 目标数据集，指向需要添加派生字段的数据集
- `fieldMap`: object; default={}; setter=mapTable, valueKinds=constant|template - 派生字段映射关系，key 为字段名，value 为计算表达式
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

数据字典派生字段可写为 `dict("<catalogCode>", <codeField>)`；例如把 `status` 转成
`statusDesc`，或用系统目录 `userCode` / `unitCode` 转为姓名/机构名。目标数据保留原 code，
派生显示字段不应进入 metadata update 请求。
