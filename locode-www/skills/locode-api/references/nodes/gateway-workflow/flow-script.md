# 流程脚本

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.FlowScript`
- kind: `flow-script`
- nodeType: `flow-script`
- category: `gateway-workflow`
- description: 流程脚本运行，支持在流程中执行自定义脚本

## Config Props

- `script`: string; setter=code - 流程脚本内容（工作流专用 DSL，非 JavaScript，语法高亮按 JavaScript 近似处理），支持 setValue/saveValue/saveGlobalValue/saveSuperValue/saveParentValue/setNextOptUser/closeNodes/closeAllIsolatedNodes/closeAllOtherNodes/deleteFlowWorkTeam/assignFlowWorkTeam/deleteFlowOrganize/assignFlowOrganize/runIf/event/parentEvent/sendMessage
- `flowInstId`: string; setter=typedValue, valueKinds=template|constant - 流程实例ID（必填）
- `nodeInstId`: string; setter=typedValue, valueKinds=template|constant - 节点实例ID（必填）
- `userCode`: string; setter=typedValue, valueKinds=template|constant - 操作用户代码（必填）
- `unitCode`: string; setter=typedValue, valueKinds=template|constant - 操作用户机构（可选）
- `variables`: object; default={}; setter=mapTable, valueKinds=constant|template - 流程变量
- `globalVariables`: object; default={}; setter=mapTable, valueKinds=constant|template - 流程全局变量
- `workTeam`: object; default={}; setter=mapTable, valueKinds=constant|template - 办件角色
- `flowOrganize`: object; default={}; setter=mapTable, valueKinds=constant|template - 流程机构角色
- `optParams`: object; default={}; setter=mapTable, valueKinds=constant|template - 其他运行参数
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `input`: 输入; object

### Outputs

- `output`: 输出; object
