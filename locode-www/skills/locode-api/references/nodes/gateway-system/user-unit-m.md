# 用户单位管理

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.UserUnitM`
- kind: `user-unit-m`
- nodeType: `user-unit-m`
- category: `gateway-system`
- description: 管理用户单位

## Config Props

- `optType`: enum; enum=create | update | delete; setter=enum - 操作类型：create(创建用户机构关系) | update(更新用户机构关系) | delete(删除用户机构关系)
- `userUnit`: object; default={"__type__":"variable","value":""}; setter=typedValue, valueKinds=variable|template -  创建用户机构关系时必须包含： - userUnit: 用户机构关系信息（userCode, unitCode, userStation, userRank等）  更新用户机构关系时必须包含： - userUnit.userUnitId: 用户机构关系ID - userUnit中其他要更新的字段 删除用户机构关系时必须包含： - userUnit.userUnitId: 用户机构关系ID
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
