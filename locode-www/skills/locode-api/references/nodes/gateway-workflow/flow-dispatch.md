# 流程分发

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.FlowDispatch`
- kind: `flow-dispatch`
- nodeType: `flow-dispatch`
- category: `gateway-workflow`
- description: 流程分发

## Config Props

- `optType`: enum; enum=rollbackNode | reclaimNode | resetNode | addPreNode; setter=enum - rollbackNode | reclaimNode | resetNode | addPreNode
- `flowInstId`: string; setter=typedValue, valueKinds=template|constant; dependsOn={"field":"optType","value":"addPreNode"} - 流程实例ID（addPreNode必填）
- `nodeInstId`: string; required; setter=typedValue, valueKinds=template|constant - 节点实例ID（rollbackNode/reclaimNode/resetNode/addPreNode必填）
- `closeNodeType`: enum; default=A; enum=A | N | O; setter=enum; dependsOn={"field":"optType","value":"resetNode"} - 关闭节点类型（resetNode可选，默认A）
- `nodeCode`: string; dependsOn={"field":"optType","value":"addPreNode"} - 加签节点代码（addPreNode必填）
- `userCode`: string; setter=typedValue, valueKinds=template|constant; dependsOn={"field":"optType","op":"in","values":["resetNode","addPreNode"]} - 用户代码（resetNode指定操作人员 / addPreNode节点处理人必填）
- `unitCode`: string; setter=typedValue, valueKinds=template|constant; dependsOn={"field":"optType","value":"addPreNode"} - 加签节点处理机构（addPreNode可选）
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
