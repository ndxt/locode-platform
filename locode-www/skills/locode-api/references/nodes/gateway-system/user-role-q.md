# 用户角色查询

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.UserRoleQ`
- kind: `user-role-q`
- nodeType: `user-role-q`
- category: `gateway-system`
- description: 查询用户角色

## Config Props

- `queryType`: enum; default=topUnit; enum=topUnit | application; setter=enum - 查询范围。application 仅返回应用所属租户有效成员在当前执行应用中获授的专属业务角色。
- `userCode`: string; required; setter=typedValue, valueKinds=template|constant - 用户代码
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

- `roles`: 角色列表; array
