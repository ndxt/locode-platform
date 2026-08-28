# 流程统计

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.FlowStats`
- kind: `flow-stats`
- nodeType: `flow-stats`
- category: `gateway-workflow`
- description: 按业务、时间、节点、状态、应用和部门统计当前租户的流程或节点数量

## Config Props

- `statsType`: enum; default=flow; enum=flow | node; setter=enum - 统计对象：流程实例或流程节点实例（待办）
- `queryParams`: object; default={}; setter=mapTable, valueKinds=constant|template|variable - 统计过滤条件；租户 topUnit 由运行上下文强制提供，条件语义与流程查询组件一致
- `groupBy`: array; default=[]; enum=flowCode | flowOptTag | applicationId | moduleId | unitCode | state | nodeCode | nodeName | createYear | createMonth | createDay; setter=enumList - 分组字段；可多选。留空时返回满足条件的总数，统计值字段为 total
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `params`: 统计条件; object

### Outputs

- `stats`: 统计结果; array
