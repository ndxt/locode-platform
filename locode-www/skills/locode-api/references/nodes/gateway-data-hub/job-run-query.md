# 查询作业运行

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.JobRunQuery`
- kind: `job-run-query`
- nodeType: `job-run-query`
- category: `gateway-data-hub`
- description: 只读查询当前租户隔离的 JobRun，支持白名单过滤、精确查询和分页

Before generating with this contract, read [Usage rules](skill://locode-api/references/usage/gateway-data-hub/job-run-query.md).

## Config Props

- `runId`: string - 精确 JobRun ID；指定后优先精确查询
- `optApiId`: string - 作业 API ID 过滤
- `businessDate`: string - 单日业务日期过滤，按共享时区归一
- `jobState`: string - 状态白名单 CSV：PENDING,RUNNING,SUCCESS,FAILED,CANCELLED
- `triggerType`: string - 触发类型白名单 CSV：CRON,MANUAL,UPSTREAM,BACKFILL,RETRY
- `pageNo`: number; default=1 - 页码，从 1 开始；默认 1
- `pageSize`: number; default=20 - 每页条数，默认 20，硬上限 200
- `includeProgress`: boolean; default=false - 是否显式返回 progress；默认隐藏且单条最多 8KiB
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `params`: 查询参数; object

### Outputs

- `runs`: 运行实例列表; array
