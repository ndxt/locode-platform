# 结束循环

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.LoopEnd`
- kind: `loop-end`
- nodeType: `finish-cycle`
- category: `gateway-flow`
- description: 标记循环体边界；循环完成后沿出口继续，不创建数据集或自动汇总

Before generating with this contract, read [Usage rules](skill://locode-api/references/usage/gateway-flow/loop-end.md).

## Config Props

- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `input`: 输入; any

### Outputs

- `output`: 输出; any
