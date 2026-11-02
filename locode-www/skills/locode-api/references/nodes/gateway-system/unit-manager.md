# 单位管理

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.UnitManager`
- kind: `unit-manager`
- nodeType: `unit-manager`
- category: `gateway-system`
- description: 管理单位

## Config Props

- `optType`: enum; enum=create | update | delete; setter=enum - 操作类型：create(创建机构) | update(更新机构) | delete(删除机构)
- `unitInfo`: object; default={"__type__":"variable","value":""}; setter=typedValue, valueKinds=variable|template -  创建机构时必须包含： - unitInfo: 机构基本信息（unitName, parentUnit, unitType等）  更新机构时必须包含： - unitInfo.unitCode: 机构代码  unitInfo中其他要更新的字段；明确改变 parentUnit 时同步维护自身及后代路径，parentUnit=null 调整为顶层，省略时保持层级  删除机构时必须包含： - unitInfo.unitCode: 机构代码
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `unit`: 单位; object

### Outputs

- `result`: 结果; object
