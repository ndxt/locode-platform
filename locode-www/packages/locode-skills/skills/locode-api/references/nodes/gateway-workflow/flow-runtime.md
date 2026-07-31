# 流程运行时

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.FlowRuntime`
- kind: `flow-runtime`
- nodeType: `flow-runtime`
- category: `gateway-workflow`
- description: 流程运行时操作

## Config Props

- `setType`: enum; enum=byFlow | byNode; setter=enum - byFlow | byNode
- `flowInstId`: string; dependsOn={"field":"setType","value":"byFlow"} - 流程实例ID（setType=byFlow必填）
- `nodeInstId`: string; dependsOn={"field":"setType","value":"byNode"} - 节点实例ID（setType=byNode必填）
- `flowVariable`: object; default={}; setter=mapTable, valueKinds=constant|template - 流程变量，value为空则删除对应变量
- `flowTeam`: object; default={}; setter=mapTable, valueKinds=constant|template - 流程角色人员，value为空则删除对应角色
- `flowOrganize`: object; default={}; setter=mapTable, valueKinds=constant|template - 流程机构角色，value为空则删除对应机构角色
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `flowId`: 流程 ID; string

### Outputs

- `result`: 结果; object
