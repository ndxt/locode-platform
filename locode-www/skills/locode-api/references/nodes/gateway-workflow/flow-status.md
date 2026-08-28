# 流程状态

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.FlowStatus`
- kind: `flow-status`
- nodeType: `flow-status`
- category: `gateway-workflow`
- description: 管理流程实例状态（停止/暂停/激活/删除）与节点状态（暂停/激活/强制修改）

## Config Props

- `optType`: enum; enum=stopFlow | suspendFlow | activateFlow | deleteFlow | suspendNode | activateNode | updateNodeState; setter=enum - stopFlow | suspendFlow | activateFlow | deleteFlow | suspendNode | activateNode | updateNodeState
- `flowInstId`: string; dependsOn={"field":"optType","op":"in","values":["stopFlow","suspendFlow","activateFlow","deleteFlow"]} - 流程实例ID（stopFlow/suspendFlow/activateFlow/deleteFlow必填）
- `nodeInstId`: string; dependsOn={"field":"optType","op":"in","values":["suspendNode","activateNode","updateNodeState"]} - 节点实例ID（suspendNode/activateNode/updateNodeState必填）
- `newState`: enum; default=N; enum=N | B | C | F | W | P | S | T; setter=enum; dependsOn={"field":"optType","value":"updateNodeState"} - 节点状态 N-正常运行中 B-已回退 C-已完成 F-被强制结束 W-等待子流程返回 P-暂停 S-等待前置节点 T-等待消息触发
- `adminDesc`: string; setter=typedValue, valueKinds=template|constant - 管理原因说明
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

- `status`: 状态; object
