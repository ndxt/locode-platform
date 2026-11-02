# 作业上下文 — Usage

## key 语义

| key                | get                                      | set                                    |
| ------------------ | ---------------------------------------- | -------------------------------------- |
| `businessDate`     | 从作业上下文读（业务日期）               | 只读，忽略                             |
| `runId`            | 从作业上下文读（当前作业运行实例ID）     | 只读，忽略                             |
| `watermark`        | 从 `JobRun.progress_json` 读（增量水位） | 写入 `progress_json`（持久）           |
| `progress`         | 从 `progress_json` 读（批次进度/断点）   | 写入 `progress_json`（持久）           |
| `variables.<name>` | 从 `progress_json.variables` 读          | 写入 `progress_json.variables`（持久） |

## 说明

- 仅在作业运行中可用（`callApiForJob` 注入了 `__job_run_id`）；普通 API 调用（HTTP 触发）返回错误。
- 数据中台作业内部步骤与作业执行器交互的桥梁：例如使用通用查询、循环与写入节点组成的增量同步子流程，先用 `job-context get watermark` 读取水位，仅在对应批次全部成功后用 `job-context set watermark` 推进水位；批处理用 `jobContext set progress` 记录断点，失败重试时 `jobContext get progress` 跳过已完成批次。
- `set` 的 watermark/progress/variables 持久化到 `f_dde_job_run.progress_json`，作业重启/重试后可读。
