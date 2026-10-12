# B14 并发计量独立审阅

状态：真实评测运行中，已独立核对 1 档完整报告；2/3 档尚待完整报告。本文件不修改原始报告、冻结源码、分发文件或 harness；尚未形成三档比较结论。

| 并发上限 | 原始报告 | 独立核对状态 |
| --- | --- | --- |
| 1 | `concurrency-1.json` | 已重算计量并核对产物/父回执；3 文件中 2 份通过本轮全部结构质量检查 |
| 2 | `concurrency-2.json` | 等待完整报告 |
| 3 | `concurrency-3.json` | 等待完整报告 |

## 冻结合同

冻结模型为 zhipu / glm-5.3、medium thinking、Claude runtime。每组固定 goods/service/labor 三个互不依赖的纯计算任务；目标 fileId、文件路径和请求 route 不同，应用、模块、请求/响应合同及计算复杂度相同。各组仅调整 `maxConcurrent` 为 1/2/3；累计子任务仍为 3、深度 1，每组最多 66 次模型请求、18 个父轮次、660 秒。实际 prompt digest 为 `5d6436a0b21fbc65f40ba1f6596fb2f43cc94007c1f6cd06c5a9ceab64a75a43`。

模型请求真实发送至现有本地 model stream 服务；原生应用、模块和 Workspace 读基线由同一隔离 fixture 提供。目标写入限于三个本地草稿，工具池没有 save、publish 或真实业务调用。生产 typed API profile、coordinator 和调度标记参与派发；不是评测专用隐藏批入口。

## 独立核对口径

1. 请求按实际 `sent` 与唯一 attempt 核对；每个请求持有独立记录，终态计数必须恰为 1。按实际 trace 的 agentId 区分父/子。重算每种 usage 数值字段的和与覆盖请求数；缺失、重复终态及缺失字段保留缺失。`usage.complete` 仅证明每请求至少存在一种数值 usage，不证明每种 tokens/cache 字段齐全；没有冻结价格，不能推导完整金额。
2. `rootElapsedMs` 是从 session 创建/执行到 runtime dispose 完成的实际墙钟时间；独立后验静态评估计入 `assessmentElapsedMs`。请求区间包含服务器 admission 等待。模型区间与工具区间存在重叠，父 delegation 工具还包裹子任务；inclusive sum、interval union 和 root elapsed 分别重算，不相加为排他分解。
3. 服务器队列等待仅认实际 `scheduler_status.phase=admitted` 的 queueWaitMs。coordinator 等待认 createdAt→startedAt。writer 等待只认实际 run.metrics.writerWaitMs；该字段缺席就是未知，不采用终态 trace 将队列等待兜作 writer 等待的值。
4. 从父 assistant 真实 tool-call 分组、coordinator 生命周期和子请求时间区间核对并行是否发生；同时检查服务器 admission 是否使真实模型调用排队。配置上限与活跃 child 重叠分别报告，不将配置值直接认作实际并行度。
5. 逐目标核对文件实际存在、最终摘要与合法写入、身份/模块/请求合同、strict persisted shape、canonical validation、三节点链和显式 end 输出选择。只读取生成正文，不执行生成脚本；单独指出 requestBody/response 合同或源代码要求未被现有静态 assessor 全覆盖的限制。
6. 缺少任一目标或静态质量不等价时，不用较短 elapsed 推导完整任务加速比。超时/失败不重跑、不扩大预算；可报告该预算下完成率与有效交付率。三个档位只有一轮样本，存在顺序、缓存及模型波动，不能估计稳定收益。

当前 harness 的 18 项语义用例状态为 unavailable，原生业务 runtime 也未执行；这次证据范围是实际模型请求、生产派发、本地草稿与结构检查，不能称为真实业务验收或完整需求准确率。

## 尚待实际报告

2/3 档请求/usage 重算、实际重叠、等待来源、逐目标合同检查和最终比较结论将在对应原始 JSON 完整写入后补充。不存在的档位不填推测数值。

## 并发 1：完整报告独立核对

实际墙钟 429395 ms，后验评估 159 ms，`failure:null`，`sourceStable:true`。35 个唯一 sent attempt 均只有 1 个模型 terminal、无请求错误：父 6、子 29。独立逐字段重算与原报告一致：input_tokens 76028、output_tokens 33254、cache_read_input_tokens 396480、web_search_requests 0，各字段覆盖 35/35 请求。没有 cache write 等未返回字段和价格，不能把它们补零或宣称金额完整。

父请求使用量为 input 18827 / output 4101 / cacheRead 58432；子请求为 input 57201 / output 29153 / cacheRead 338048。模型区间重算 sum=union=428283 ms；工具区间 sum=766440 ms、union=368736 ms，均与报告一致。工具 sum 包含三个同时进入、串行等待子任务的 delegate，不能称为排他工具计算耗时。35 次实际 admitted 事件均可见，队列等待合计 2 ms；三个 child 的 coordinator 等待分别 1、134811、261981 ms，writer metric 均未知/null。

三个 parent delegate 的 started trace 属于同一个父 turn、同一个 modelRequestId，时间均为 `2026-10-10T05:37:47.693Z`。三个 child 在约 111 ms 内全部创建，后两进入队列；started/completed 区间首尾相接，实际活跃 child 峰值为 1。这证明本组进入生产 managed delegation 分组，再由上限 1 串行消费。

三个最终 JSON 的文件 SHA256 均匹配报告和各目标最后一次合法 write receipt；仅 3 个授权目标，共 4 次本地写入（service 修复一次）。全部 native request 为 GET。独立比较实际 `extProps.requestBody`、`responses`、canonical parameters 和 `x-agent.execution.effect` 与冻结工单相同；未执行脚本，未见直接 Java interop 或网络调用文本，但文本观察不是沙箱或业务运行证明。

| 目标 | 结构质量与真实父回执 |
| --- | --- |
| goods | canonical/shape/identity/request/chain/end selection 通过；父 typed receipt completed，submission=1、validationPassed=true、diffCompleted=true |
| service | 同上；曾 validate failed，修复后父 typed receipt completed，submission=2 |
| labor | 文件存在、shape/identity/request/chain 通过，canonical=false、end selection=false；父 delegate 明确 `LOCODE_API_WORKFLOW_INCOMPLETE`，没有成功交付 receipt |

labor 原生 canonical 唯一 error 为 `document-description-too-long`：`meta.optDesc` 实际 282 个 UTF-16 单元，限制 256。它的 `end.config.returnData` 键实际写成 `"__type__ "`（尾随空格），不是 `"__type__"`，因此独立 end selection 失败。子会话 state=completed 不会抵消父 delegate 的失败回执；本组是 3 个草稿文件、2 个结构质量合格交付，不能称为 3/3 有效交付。原始文件保留，没有修复或重跑。
