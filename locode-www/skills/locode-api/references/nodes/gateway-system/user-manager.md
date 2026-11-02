# 用户管理

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.UserManager`
- kind: `user-manager`
- nodeType: `user-manager`
- category: `gateway-system`
- description: 管理用户

## Config Props

- `optType`: enum; enum=create | update | delete | changeStatus | resetPassword | changePassword; setter=enum - 操作类型：create(创建用户) | update(更新用户) | delete(删除用户) | changeStatus(启用/禁用用户) | resetPassword(重置密码) | changePassword(修改密码)
- `userInfo`: object; default={"__type__":"variable","value":""}; setter=typedValue, valueKinds=variable|template - 用户信息JSON：各 optType 传入对应字段（userCode、userName、userStatus、userPin、oldUserPin 等）；普通更新只写入明确提供的非 null 属性，省略 userOrder 时保留原排序；密码仍使用专门动作
- `userUnit`: object; default={"__type__":"variable","value":""}; setter=typedValue, valueKinds=variable|template; dependsOn={"field":"optType","value":"create"} - 用户机构关系（unitCode, topUnit等）
- `force`: boolean; default=false; dependsOn={"field":"optType","value":"delete"} - true | false 删除类型：true 物理删除 | false 逻辑删除，默认false，仅 optType=delete 时有效
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `user`: 用户; object

### Outputs

- `result`: 结果; object
