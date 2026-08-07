# 提交作业

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.JobSubmit`
- kind: `job-submit`
- nodeType: `job-submit`
- category: `gateway-data-hub`
- description: 只在平台主库创建 PENDING JobRun，立即返回 runId；由单 agent 的 JobRunPoller 异步消费。

## Config Props

- `optApiId`: string; required - 目标作业 API ID，必须属于当前租户且可运行
- `businessDate`: string - `yyyy-MM-dd`；省略时按目标 `extProps.job.businessDateExpr` 和共享时区解析
- `triggerType`: enum(MANUAL/UPSTREAM); default=MANUAL - DDE 节点不产生 CRON/BACKFILL/RETRY
- `variables`: object - 初始 `progress_json.variables`，最多 50 个键、8KiB，不得放凭据
- `requestKey`: string - 可选显式幂等键，和租户/API组合后参与 dedupe，最长 128 字符

## Ports

### Inputs

- `params`: 提交参数; object

### Outputs

- `run`: PENDING 运行实例（含 runId、业务日期、触发类型）; object

## 说明

- 算子不调用 `/dde/job` HTTP，不注入 agent `JobExecutor`，不等待目标 API 完成。
- 当前 DDE 作业 runId 会作为 `UPSTREAM` 的 parentRunId；无当前 JobRun 时拒绝 UPSTREAM。
- 重复 dedupe 返回原实例并将 `deduplicated=true`，不制造第二个逻辑实例。
