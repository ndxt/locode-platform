# 作业上下文

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.JobContext`
- kind: `job-context`
- nodeType: `job-context`
- category: `gateway-data-hub`
- description: 读写作业运行上下文（businessDate/runId/watermark/progress/variables）；仅在作业运行中可用

Before generating with this contract, read [Usage rules](skill://locode-api/references/usage/gateway-data-hub/job-context.md).

## Config Props

- `action`: enum; default=get; enum=get | set; setter=enum - 操作类型：get 读取 / set 写入，默认 get
- `key`: string; required; setter=text - 上下文键：businessDate | runId | watermark | progress | variables.<name>，必填
- `value`: string; setter=text - 写入值（表达式），仅 set 时必填
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `params`: 参数; object

### Outputs

- `value`: 读取值; any
