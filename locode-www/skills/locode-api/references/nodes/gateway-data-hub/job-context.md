# 作业上下文

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.JobContext`
- kind: `job-context`
- nodeType: `job-context`
- category: `gateway-data-hub`
- description: 读写作业运行上下文（businessDate/runId/watermark/progress/variables）；仅在作业运行中可用（callApiForJob 注入 `__job_run_id`）

## Config Props

- `action`: enum(get/set); default=get - 操作类型：get 读取 / set 写入，默认 get
- `key`: string; required - 上下文键：`businessDate` | `runId` | `watermark` | `progress` | `variables.<name>`
- `value`: string - 写入值（表达式），仅 set 时必填；get 时忽略
- `name`/`description`/`exceptionAsError`/`logLevel`/`retryCount`/`retryInterval`/`retryBackoff`: 节点公共属性

## Ports

### Inputs

- `params`: 参数; object

### Outputs

- `value`: 读取值（get 时返回对应键的值；set 返回 true）; any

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
- 数据中台作业内部步骤与作业执行器交互的桥梁：例如 `dataSync` 用 `jobContext get watermark` 取增量水位，同步完成后 `jobContext set watermark` 推进水位；批处理用 `jobContext set progress` 记录断点，失败重试时 `jobContext get progress` 跳过已完成批次。
- `set` 的 watermark/progress/variables 持久化到 `f_dde_job_run.progress_json`，作业重启/重试后可读。
