# B14 并发计量独立终审

三组真实请求均完成，生产调度确实实现了并发 1/2/3；结构合格交付分别为 2/3、1/3、2/3，完整任务没有任何一组达到 3/3。保持当前默认并发上限 3，不扩至 3 以上；专用 API writer 仍仅作为开发人员明确请求的试点，不默认推广。较短墙钟不能抵消缺失或无效产物，也不能称为完整任务加速。

本文件是最终追加审阅。先前的 `measurement-review.md` 保留原样；没有改写原始报告、草稿、冻结源码、分发文件、Skills 或 harness，没有修复产物、重跑模型或执行生成脚本。浏览器 Worker 观察由另一审阅者完成，本文件只读取其冻结报告。

## 证据与计量复核

读取 `frozen.json`、三份 `concurrency-{1,2,3}.json`、8 份实际生成的 API JSON、`summary.json` 和追加的 `browser-concurrency-observation.json`。独立重新计算实际 sent 请求、终态、usage 字段和覆盖数量、请求与工具时间区间、child 生命周期、写入摘要、冻结工单合同及验证回执。

三组 `sourceStable:true`、`failure:null`，父最终事件 `isError:false` 只表示评测会话正常结束。工具失败和目标质量仍逐项保留。三组 prompt 摘要均等于冻结摘要；核对当前 2682 个生产/分发文件的文本摘要全部匹配 `frozen.json`。Worker 冻结的原有 14 个证据文件摘要全部匹配，包括旧 `measurement-review.md`。

| 并发上限 | 实际墙钟 ms | 后验静态评估 ms | 请求：父/子   | 本地文件 | 结构合格且父成功回执 | 活跃 child / 请求峰值 |
| -------- | ----------: | --------------: | ------------- | -------: | -------------------: | --------------------- |
| 1        |      429395 |             159 | 6 / 29，共 35 |        3 |                2 / 3 | 1 / 1                 |
| 2        |      273611 |             173 | 6 / 28，共 34 |        2 |                1 / 3 | 2 / 2                 |
| 3        |      172171 |             150 | 6 / 29，共 35 |        3 |                2 / 3 | 3 / 3                 |

各组 attempt 唯一；每个 sent 请求恰有 1 个模型 terminal，没有重复、缺失终态或请求错误。分别为 35/35、34/34、35/35，合计 104 个真实请求。单组调用数低于 66、墙钟低于 660000 ms，父实际请求轮次为 6、累计 child 为 3，未触发本轮调用、时间、父轮次或子任务累计预算。没有用预算失败解释产物缺失。

| 并发 | raw input_tokens | raw output_tokens | raw cache_read_input_tokens | 三种字段的覆盖请求数 |
| ---- | ---------------: | ----------------: | --------------------------: | -------------------- |
| 1    |            76028 |             33254 |                      396480 | 各 35 / 35           |
| 2    |            69795 |             32609 |                      405632 | 各 34 / 34           |
| 3    |            65278 |             30432 |                      395520 | 各 35 / 35           |

逐字段重算与原报告的 sums、request counts 全部相等，`server_tool_use.web_search_requests` 各请求均为 0。按 request.trace.agentId 划分父/子：

| 并发 | 父 input / output / cacheRead | 子 input / output / cacheRead |
| ---- | ----------------------------- | ----------------------------- |
| 1    | 18827 / 4101 / 58432          | 57201 / 29153 / 338048        |
| 2    | 13269 / 3713 / 67008          | 56526 / 28896 / 338624        |
| 3    | 10285 / 4046 / 64896          | 54993 / 26386 / 330624        |

`usage.complete` 只说明每请求有数值 usage，不能代替每字段覆盖检查。本轮上述字段确实全部覆盖；未返回的 cache write 等字段仍缺失，不补零。未冻结模型价格，金额仍为 null，不能宣称计价完整或稳定成本下降。三组产物、修复轮次和有效交付不等价，tokens 波动也不是并发的独立因果证据。

## 时间与等待来源

| 并发 | 模型 transport inclusive sum / union ms | 工具 inclusive sum / union ms | 实际 admission 等待合计 ms | coordinator 等待：goods/service/labor ms | writer 等待     |
| ---- | --------------------------------------- | ----------------------------- | -------------------------: | ---------------------------------------- | --------------- |
| 1    | 428283 / 428283                         | 766440 / 368736               |                          2 | 1 / 134811 / 261981                      | 三项均未知/null |
| 2    | 400581 / 273040                         | 462237 / 220347               |                          0 | 0 / 0 / 112876                           | 三项均未知/null |
| 3    | 373885 / 171683                         | 312152 / 108657               |                          0 | 0 / 0 / 0                                | 三项均未知/null |

从实际请求 startedAt/endedAt 重算模型 sum/union，从原始 tool.execution.started 与 completed/failed trace 按 runId/toolUseId 配对重算工具 sum/union，均与报告相等；工具配对完整。请求 transport 包含 server admission；父 delegation 工具包含 child 模型运行和 coordinator 等待。模型与工具区间、父与子工具重叠，不能相加为排他分解或把工具 sum 解释为工具计算耗时。

admission 等待来自每次实际 scheduler_status.phase=admitted.queueWaitMs；每个请求只有一份 admitted 观察。coordinator 等待来自真实 child.createdAt→startedAt，独立计算与报告一致。writer 只认 metrics.writerWaitMs，本轮没有该字段；没有将 terminal 的 queueWaitMs 兜作 writer wait。API typed 工具的旧 writeCalls/submitAttempts 等 child 汇总计数不能替代真实工具回执和 workspace write receipt。

三个档位均由同一个父 assistant turn/modelRequestId 同时进入三个生产 `mcp__locode_api__delegate`。并发 1 的三个 child 在 111 ms 内创建，后两个排队，启动/结束区间首尾相接；并发 2 的 goods/service 同时启动，labor 在 goods 完成后启动；并发 3 的三个 child 在 91 ms 内创建并启动，实际 HTTP 请求也出现三路重叠。由此确认生产 managed delegation 分组与 coordinator 上限确实参与派发，配置并发没有被父逐工具串行消费或服务器 admission 隐藏为串行。

三任务目标各不相同，本轮没有同目标 writer 争用样本；不能从未知 writer wait 推导“零争用”，也不能替代另行完成的同目标 CAS、失败、取消和累计上限回归。

## 逐目标交付与失败原因

“结构合格”要求文件存在、canonical validation、strict persisted editor shape、身份/模块/请求匹配、exact start→script→end 单链和显式 end 输出选择均通过，并持有最后合法 submission 的 validation/diff 成功父回执。该口径不等于语义或原生业务验收。

| 并发 | goods                                                                | service                                                         | labor                                                                                    |
| ---- | -------------------------------------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| 1    | 结构合格，父成功 receipt，submission=1                               | 结构合格，修复后父成功 receipt，submission=2                    | 文件存在但 canonical/end selection 失败；父 WORKFLOW_INCOMPLETE                          |
| 2    | 文件存在但 canonical 失败；父 WORKFLOW_INCOMPLETE，最后 submission=2 | 结构合格，修复后父成功 receipt，submission=2                    | 3 次 submit 被写前 guard 拒绝，0 合法 submission、0 写入、无产物；父 WORKFLOW_INCOMPLETE |
| 3    | 结构合格，修复后父成功 receipt，submission=2                         | 文件存在但 canonical 失败；父 WORKFLOW_INCOMPLETE，submission=1 | 结构合格，父成功 receipt，submission=1                                                   |

并发 1 的 labor：canonical 唯一 error 为 `document-description-too-long`，`meta.optDesc` 为 282 个 UTF-16 单元，限制 256；end.config.returnData 的实际键是 `"__type__ "`，尾随空格使显式输出选择失败。child.state=completed 不会抵消父失败回执。

并发 2 的 goods：先有合法 submission=1 且 validate 通过，随后第二次合法提交将 `meta.optDesc` 写成 330 个 UTF-16 单元，validate 失败，父明确拒绝以旧通过状态交付最后版本。这是修复造成的回退，没有以首次通过替代最终验证。

并发 2 的 labor：原始三次 submit 输入与拒绝回执分别对应：首份 api.name=`劳务报价预览`，与绑定 name=`laborQuotePreview` 不同；第二份修正 name 但缺少 meta.moduleId；第三份补回 moduleId 但缺少 native meta.routeUrl。start.config.path 正确不能替代 native metadata 路由。前两次回执为 identity/name/module mismatch，第三次为 taskType/routeUrl mismatch。全部在 write 前拒绝；随后 validate 提示 `Submit the API before checking it.`，没有 artifact 可验证。不是 CAS 争用、取消、模型请求失败或预算耗尽。

并发 3 的 service：最终 `meta.optDesc` 为 352 个 UTF-16 单元，canonical 报同一超长 error，父最后回执为 WORKFLOW_INCOMPLETE。goods/labor 曾有 route 或 immutable contract 拒绝，随后修复成合法提交；没有把被拒输入记为已写草稿。

8 个存在文件的实际 SHA256 均等于原报告 sha256 和其目标最后合法 write receipt；各组仅 4 次本地写入，路径分别为 3/2/3 个授权目标。三组全部 native requests 为 GET，无 save、publish 或业务 mutation。独立 canonical 比较每份实际 extProps.parameters、requestBody、responses 和 x-agent.execution.effect 与 frozen.json 对应工单全部相等；没有通过契约漂移换取验证成功。三条纯计算节点链没有额外 SQL/网络节点；生成脚本本身没有在本审阅中执行。

contractAudit 的字段 description 建议和部分 fakeData/schema 不一致观察仍需人工核对，不能被六个结构布尔值掩盖。尤其 immutable 工单 schema 下擅加 description 已被 guard 拒绝；合法改变合同应先调整评审工单，不能让 child 静默改合同以消除 audit 提示。

## 追加 Worker 观察的影响

原 harness 的 18 项语义用例和 native runtime 均未执行，原报告继续保留 unavailable。追加浏览器报告使用同一冻结输入/数值 gold，在隔离 Chromium DedicatedWorker 中观察原脚本，未修改源或重跑模型。本审阅核对了其原文件摘要，但没有自行重新执行 Worker。

| 并发 | Worker 对结构合格产物的机械观察                                                                                              |
| ---- | ---------------------------------------------------------------------------------------------------------------------------- |
| 1    | goods 接受 quantity-string/price-string/discount-string；service 接受 not-array。两者都有明确机械反例                        |
| 2    | service 的 18 项机械期望全部满足，但 intentionalRejectionReview 仍 pending，allObservedFixtureCasesPassed=null               |
| 3    | goods 的 18 项机械期望全部满足，仍需 intentional rejection 人工复核；labor 接受 not-array 及三种 string 数值，有明确机械反例 |

Worker 观察进一步说明结构通过不能当成全部需求准确。满足机械期望的数量为 0/1/1，仍不能写为原生语义通过。该环境模拟 plain JSON Map/List，Java interop、Nashorn、Gateway 请求绑定、权限、发布与业务执行均未验证；`nativeRuntimeVerified:false`、`nativeSemanticAcceptance:unavailable` 保持。安全探针是特定 executor 的观察，报告还保留未独立限制内存及未从 OS 层验证浏览器基础设施出口的边界。

## 决定与限制

1. 保持现有默认并发上限 3，实际独立任务按 coordinator 与资源约束调度。已证明确有两路/三路模型重叠，现有三档上限并未使本轮服务 admission 形成明显排队；没有测试 3 以上，不能据此扩大上限。
2. 专用 API writer 保留明确请求的试点，不默认推广。本轮没有完整 3/3 结构交付，且追加观察保留真实业务规则反例；专用子代理能执行受控工单，但效率与准确率的默认推广门槛尚未满足。
3. 只报告本次三组预算内墙钟、请求、tokens 和完成率。每档只有一次、按 1→2→3 固定顺序，缓存与模型波动及修复内容不同；没有公平完整交付样本、统计重复或 native acceptance，不能把时间差说成稳定加速倍数、成本下降或需求准确率提升。
4. 缺失产物、失败回执和草稿保留为证据，父正常结束不升级为项目完成。后续若改生成提示、修复策略或契约，需要另建冻结评测；本轮不修补后重新计分。
