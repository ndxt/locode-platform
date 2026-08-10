# 作业依赖 sensor

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.JobDependency`
- kind: `job-dependency`
- nodeType: `job-dependency`
- category: `gateway-data-hub`
- description: 查询/有界等待同租户、同业务日期的上游 JobRun；DAG 声明仍在 `OptApiInfo.extProps.job.upstreamDeps`。

## Config Props

- `upstreamJobIds`: string 或数组; required - 最多 50 个 API ID，CSV 也可
- `businessDate`: string - 省略时读取当前 JobRun businessDate，按日比较
- `mode`: enum(check/wait); default=check - check 只查一次，wait 有界等待
- `requireAll`: boolean; default=true - 是否要求所有上游 SUCCESS
- `timeoutSeconds`: number - wait 必须 1~300 秒，不能无限等待
- `pollIntervalMillis`: number; default=1000 - 必须 200~10000 毫秒
- `failOnUpstreamError`: boolean; default=true - FAILED/CANCELLED 是否返回错误

## Ports

### Inputs

- `params`: 依赖参数; object

### Outputs

- `dependency`: `{status, upstreams}`；status 为 READY/BLOCKED/FAILED/NOT_FOUND/TIMEOUT; object

## 说明

- `check` 未就绪返回普通成功和 BLOCKED 数据，便于后续 branch；不能把 BLOCKED 写成 READY。
- `wait` 每轮检查取消和 DDE deadline，只有 READY 成功；超时、失败、NOT_FOUND 或取消不会继续下游写入。
- 不使用业务库 `sqlQuery` 查询平台 JobRun，也不在此算子重复维护依赖声明。
