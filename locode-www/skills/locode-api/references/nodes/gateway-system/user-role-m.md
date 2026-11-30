# 用户角色管理

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.UserRoleM`
- kind: `user-role-m`
- nodeType: `user-role-m`
- category: `gateway-system`
- description: 管理用户角色

## Config Props

- `optType`: enum; enum=create | delete; setter=enum - 操作类型：create(创建用户角色关系) | delete(删除用户角色关系)
- `userRole`: object; default={"__type__":"variable","value":""}; setter=typedValue, valueKinds=variable|template - 用户角色关系（userCode, roleCode）。人员须为应用所属租户的有效成员，角色须为当前执行应用的专属业务角色。create 可更新已有关系的 changeDesc 并保留原创建人和时间；delete 可重复撤销。
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `data`: 数据; object

### Outputs

- `result`: 结果; object
