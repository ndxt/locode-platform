# 提交作业 — Usage

## 说明

- 算子不调用 `/dde/job` HTTP，不注入 agent `JobExecutor`，不等待目标 API 完成。
- 当前 DDE 作业 runId 会作为 `UPSTREAM` 的 parentRunId；无当前 JobRun 时拒绝 UPSTREAM。
- 重复 dedupe 返回原实例并将 `deduplicated=true`，不制造第二个逻辑实例。
