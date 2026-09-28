# 提交作业

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.JobSubmit`
- kind: `job-submit`
- nodeType: `job-submit`
- category: `gateway-data-hub`
- description: 只创建平台 JobRun 的 PENDING 实例并立即返回 runId，由 agent 异步执行

Before generating with this contract, read [Usage rules](skill://locode-api/references/usage/gateway-data-hub/job-submit.md).

## Config Props

- `optApiId`: string; required - 目标作业 API ID，必须是当前租户可运行的 API
- `businessDate`: string; setter=text - 业务日期，可填 yyyy-MM-dd；省略时按目标作业配置和共享时区解析
- `triggerType`: enum; default=MANUAL; enum=MANUAL | UPSTREAM; setter=enum - 触发类型；DDE 节点只允许手动或上游触发
- `variables`: object; default={}; setter=typedValue, valueKinds=constant|template|variable|json-string|json-string-template - 初始作业变量对象；最多 50 个键、总大小 8KiB，不放凭据
- `requestKey`: string; setter=text - 显式幂等请求键；与租户/API组合后参与 dedupe，最长 128 字符
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `params`: 提交参数; object

### Outputs

- `run`: 作业运行实例; object
