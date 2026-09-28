# 作业依赖

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.JobDependency`
- kind: `job-dependency`
- nodeType: `job-dependency`
- category: `gateway-data-hub`
- description: 检查或有界等待同租户、同业务日期的上游 JobRun；不重复声明 DAG 配置

Before generating with this contract, read [Usage rules](skill://locode-api/references/usage/gateway-data-hub/job-dependency.md).

## Config Props

- `upstreamJobIds`: string; required; setter=text - 上游作业 API ID，CSV 或数组，最多 50 个；这里只做运行时 sensor，不声明 DAG
- `businessDate`: string; setter=text - 依赖业务日期；省略时读取当前 JobRun businessDate
- `mode`: enum; default=check; enum=check | wait; setter=enum - 检查模式；check 只查一次，wait 有界等待
- `requireAll`: boolean; default=true - 是否要求全部上游 SUCCESS；默认是
- `timeoutSeconds`: number; default=30 - wait 最大等待秒数，必须 1~300；不能无限等待
- `pollIntervalMillis`: number; default=1000 - wait 轮询间隔毫秒，必须 200~10000；默认 1000
- `failOnUpstreamError`: boolean; default=true - 上游 FAILED/CANCELLED 时是否返回错误；默认是
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `params`: 依赖参数; object

### Outputs

- `dependency`: 依赖状态; object
