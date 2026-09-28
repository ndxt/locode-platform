# 控制作业运行

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.JobRunControl`
- kind: `job-run-control`
- nodeType: `job-run-control`
- category: `gateway-data-hub`
- description: 取消活动 JobRun 或重跑终态 JobRun；pause/resume 当前不支持

Before generating with this contract, read [Usage rules](skill://locode-api/references/usage/gateway-data-hub/job-run-control.md).

## Config Props

- `runId`: string; required - 目标 JobRun ID，必填
- `action`: enum; required; enum=cancel | rerun; setter=enum - 控制动作；当前只支持取消和重跑
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `params`: 控制参数; object

### Outputs

- `result`: 控制结果; object
