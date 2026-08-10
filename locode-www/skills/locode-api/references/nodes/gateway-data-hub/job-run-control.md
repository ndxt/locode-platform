# 控制作业运行

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.JobRunControl`
- kind: `job-run-control`
- nodeType: `job-run-control`
- category: `gateway-data-hub`
- description: 对当前租户 JobRun 执行可靠 cancel/rerun；当前没有 PAUSED 状态。

## Config Props

- `runId`: string; required - 目标运行实例
- `action`: enum(cancel/rerun); required - cancel 取消活动实例，rerun 重跑终态实例

## Ports

### Inputs

- `params`: 控制参数; object

### Outputs

- `result`: action、runId、状态和 alreadyTerminal; object

## 说明

- `cancel` 对 PENDING/RUNNING 原子写 CANCELLED；agent scanner/token 在既有 DDE 检查点协作停止。终态重复取消是幂等 no-op。
- `rerun` 只接受 SUCCESS/FAILED/CANCELLED，活动实例会拒绝；新实例使用新 runId/dedupe，不复制旧 progress。
- `pause`/`resume` 明确不支持，不改状态、不在 contract 中提供选项，也没有假 UI。
