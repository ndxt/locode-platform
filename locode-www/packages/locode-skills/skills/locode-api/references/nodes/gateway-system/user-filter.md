# 用户筛选

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.UserFilter`
- kind: `user-filter`
- nodeType: `user-filter`
- category: `gateway-system`
- description: 按用户筛选

## Config Props

- `filterType`: enum; enum=express | properties | roleFormula; setter=enum - 查询方式
- `userFilter`: string; dependsOn={"field":"filterType","value":"express"} - 用户过滤表达式，支持模板变量
- `propertyFilter`: object; default={}; setter=mapTable, valueKinds=constant|template; dependsOn={"field":"filterType","value":"properties"} - 用户属性过滤
- `formulaCode`: string; default=; dependsOn={"field":"filterType","value":"roleFormula"} - 角色公式ID
- `calcParams`: object; default={}; setter=mapTable, valueKinds=constant|template; dependsOn={"field":"filterType","op":"in","values":["roleFormula","express"]} - 参数列表，支持模板变量
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `params`: 参数; object

### Outputs

- `users`: 用户列表; array
