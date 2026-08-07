# 开始循环

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.LoopStart`
- kind: `loop-start`
- nodeType: `loop-start`
- category: `gateway-flow`
- description: 开始遍历数组或集合，并把当前项送入循环体

## Config Props

- `cycleType`: enum; default=forEach; enum=forEach | range | traverseTree; setter=enum - 循环方式：forEach|range|traverseTree，默认forEach
- `loopObject`: string; expression; default=; setter=expression; dependsOn={"field":"cycleType","op":"in","values":["forEach","traverseTree"]} - forEach/traverseTree 的遍历对象，通常为数据集引用
- `source`: string; expression; default=; setter=expression; dependsOn={"field":"cycleType","op":"in","values":["forEach","traverseTree"]} - ⚠️ 已废弃（引擎只读 `loopObject`，`source` 不再生效），请用 `loopObject`
- `rangeBegin`: number; default=0; dependsOn={"field":"cycleType","value":"range"} - range 起始值，默认0
- `rangeEnd`: number; default=0; dependsOn={"field":"cycleType","value":"range"} - range 结束值（不包含），默认0
- `rangeStep`: number; default=1; dependsOn={"field":"cycleType","value":"range"} - range 步长，默认1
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

- `items`: 数据集; array

### Outputs

- `item`: 当前项; any
