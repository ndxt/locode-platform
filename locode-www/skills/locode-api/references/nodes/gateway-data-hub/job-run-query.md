# 查询作业运行

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.JobRunQuery`
- kind: `job-run-query`
- nodeType: `job-run-query`
- category: `gateway-data-hub`
- description: 只读查询平台 JobRun，强制当前租户（可选应用）隔离。

## Config Props

- `runId`: string - 精确查询；跨租户或不存在按 NOT_FOUND 处理
- `optApiId`: string - 作业 API 过滤
- `businessDate`: string - 单日业务日期过滤
- `jobState`: string - 白名单 CSV：PENDING/RUNNING/SUCCESS/FAILED/CANCELLED
- `triggerType`: string - 白名单 CSV：CRON/MANUAL/UPSTREAM/BACKFILL/RETRY
- `pageNo`: number; default=1 - 从 1 开始
- `pageSize`: number; default=20 - 硬上限 200
- `includeProgress`: boolean; default=false - 显式开启才返回 progress，单条最多 8KiB

## Ports

### Inputs

- `params`: 查询参数; object

### Outputs

- `runs`: 运行实例列表和分页信息（runs/count/pageNo/pageSize/hasMore）; array

## 说明

- 所有过滤字段由代码白名单和参数绑定构建，节点参数不会直接拼接 SQL。
- 默认隐藏 progress，避免把变量/水位泄露给普通查询；输出还受 DDE 行数/字节限制。
