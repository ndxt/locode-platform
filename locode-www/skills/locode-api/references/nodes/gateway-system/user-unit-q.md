# 用户单位查询

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.UserUnitQ`
- kind: `user-unit-q`
- nodeType: `user-unit-q`
- category: `gateway-system`
- description: 查询用户单位

## Config Props

- `queryType`: enum; default=userUnit; enum=userUnit | unitUser; setter=enum - 查询方向
- `userCode`: string; setter=typedValue, valueKinds=template|constant; dependsOn={"field":"queryType","value":"userUnit"} - 用户代码，queryType = userUnit
- `unitCode`: string; setter=typedValue, valueKinds=template|constant; dependsOn={"field":"queryType","value":"unitUser"} - 机构代码，queryType = unitUser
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

- `units`: 单位列表; array
