# 开始循环

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.LoopStart`
- kind: `loop-start`
- nodeType: `loop-start`
- category: `gateway-flow`
- description: 开始循环，每轮当前值写入本节点 ID 的数据集；由引擎自动迭代

Before generating with this contract, read [Usage rules](skill://locode-api/references/usage/gateway-flow/loop-start.md).

## Config Props

- `cycleType`: enum; default=forEach; enum=forEach | range | traverseTree; setter=enum - 循环方式：forEach|range|traverseTree，默认forEach
- `loopObject`: string; expression; default=; setter=expression; dependsOn={"field":"cycleType","op":"in","values":["forEach","traverseTree"]} - forEach/traverseTree 的遍历对象；每轮当前值写入本循环节点 ID 的数据集
- `rangeBegin`: number; default=0; setter=typedValue, valueKinds=constant|template|variable; dependsOn={"field":"cycleType","value":"range"} - range 起始整数；支持常量、模板或变量，默认0
- `rangeEnd`: number; default=0; setter=typedValue, valueKinds=constant|template|variable; dependsOn={"field":"cycleType","value":"range"} - range 结束整数（不包含）；支持常量、模板或变量，默认0
- `rangeStep`: number; default=1; setter=typedValue, valueKinds=constant|template|variable; dependsOn={"field":"cycleType","value":"range"} - range 整数步长；支持常量、模板或变量，默认1
- `traverseType`: enum; default=depthFirst; enum=depthFirst | breadthFirst; setter=enum; dependsOn={"field":"cycleType","value":"traverseTree"} - traverseTree 遍历方式：depthFirst|breadthFirst，默认depthFirst
- `childrenField`: string; default=children; dependsOn={"field":"cycleType","value":"traverseTree"} - traverseTree 子节点字段名，默认children
- `maxLoopTimes`: number; default=10000 - 最大循环次数，默认10000
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `items`: 数据集; any

### Outputs

- `item`: 当前项; any
