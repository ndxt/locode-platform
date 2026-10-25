# 流程查看

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.FlowView`
- kind: `view-flow`
- nodeType: `view-flow`
- category: `gateway-workflow`
- description: 按当前租户查看流程实例的节点时序列表或流程状态图

Before generating with this contract, read [Usage rules](skill://locode-api/references/usage/gateway-workflow/view-flow.md).

## Config Props

- `flowInstId`: string; setter=typedValue, valueKinds=constant|template|variable - 流程实例 ID（必填，租户由运行上下文校验）
- `viewType`: enum; default=nodeList; enum=nodeList | flowGraph | lastUpdateNode; setter=enum - 查看类型：节点时序列表、流程状态图或最近变动节点
- `timeSpan`: string; setter=typedValue, valueKinds=constant|template; dependsOn={"field":"viewType","value":"lastUpdateNode"} - 时间段（lastUpdateNode 可选，如 30m / 1h / 2d12h，默认 30m）
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `input`: 执行输入; any - 确定执行先后；flowInstId 和 viewType 从 config 读取

### Outputs

- `view`: 流程视图（数组或对象）; any - nodeList 和 lastUpdateNode 返回节点记录数组，flowGraph 返回流程图对象；数据集直接为该结果，端口不增加包装字段
