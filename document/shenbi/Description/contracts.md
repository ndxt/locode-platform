# 开发任务、验收与恢复契约

所属领域：shenbi。状态：当前合同。更新日期/代码核验：2026-10-20；历史基线 `b9177d40d`；本期计划实现核对同日工作区。真源：[共享 Runtime](../../../locode-www/vendor/claude-lib/packages/core/src/runtime/ClaudeCodeRuntime.ts)、[Mini](../../../locode-www/packages/agent-pi/README.md)、[批次测试](../../../locode-www/vendor/claude-lib/test)。

## 当前任务与真实目标

`TodoWrite.batch` 显式登记完整目标和阶段，`BatchProgress.scopes` 必填。阶段/成果身份唯一，各阶段目标都有对应成果，阶段目标并集覆盖全部成果，活跃阶段存在且描述一致。跨阶段引用同一成果允许，不能重复扩大分母。缺少 scopes 的旧记录明确拒绝，保留已有存储，不自动推断、迁移或清空。

工作来源与完成条件取自开发者指令及实际需求/设计材料。普通计划使用人读的章节或清单，任务/核对编号可选，不要求解析为机器验收清单或把计划自身登记为目标。通用账本继续核真实工件、依赖和实际检查；历史已登记要求、冻结范围及未决项保留，不能用更短摘要消除义务，正文“完成”也不产生通过证据。

需求与计划使用普通文字、清单和证据引用，不再解析或分配机器需求行。真实工件 checks、dependencies、权限、版本/CAS 和原生验收保留；历史记录只作为相关工作的事实，不无条件控制新请求。

常驻上下文只给当前任务相关计数和少量未决信息；需要时以既有 `TodoWrite.inspect/list` 读取相关目标，分页不是继续工作的全量扫描前置。真实需求变化核受影响成果与依赖；普通计划标题或进度文字不触发整会话状态校准。独立读回或清单计数不证明自然语言需求提取完整，仍对照用户要求和实际结果。

## 证据与完成状态

prepare 冻结本次写入意图、原对象和期望合同，包括尚在等待上游的工作；verify 独立读回实际内容。目标完成需要实际内容、已登记目标检查、身份/版本和明确的验收层级满足；整体交付仍对照当前委托及真实业务结果。

| 状态/层级                       | 含义                                                                             |
| ------------------------------- | -------------------------------------------------------------------------------- |
| matched / mismatch / unknown    | 独立结果与冻结意图吻合、不符、尚不可确认；unknown 不当成功或明确失败             |
| static / structural             | 当前格式、图结构、引用或确定性谓词通过；不证明后台发布/运行业务                  |
| runtime verification            | 在声明对象、用户、环境和有限范围中核对实际结果                                   |
| acceptance                      | 当前目标检查与相应原生结果在声明范围中成立；代表性核验、正文进展不能补造业务通过 |
| stale / unverified              | 依赖内容变更或尚无对应当前证据；历史通过保持原范围                               |
| task_verified                   | 当前 send 明确登记的目标检查通过；不代表未登记工作、历史任务或全部业务完成       |
| task_stalled / explicit blocker | 缺少进展或明确条件下保留未完成检查点，不能用提前回答掩盖                         |

结构通过、工具成功、child 完成、父代理 `failure:null`、文件存在和 HTTP200 均不能单独证明业务交付。Java 响应还须核业务 code、实际对象/行/流程状态及相应反例。

## 稳定身份与版本

文件目录用于展示/检索，持久身份由真实 application/module/document/native object 决定。新 ID 分配只是标识分配，不证明对象存在。表设计文档 ID、ER 图节点 ID、草稿 tableId、物理表名、MetaTable ID 各有不同职责；SQL/API 的运行 tableId 来自独立原生 DB context，不能用 ER 节点代替。

跨域引用保存实际对象身份、版本/摘要和来源。上游变更、身份替换、缺席或读取失败仅失效相关后继，保留原证据及无关成果。读元数据摘要不能冒充完整正文或物理效果；null、字段缺省、false 与 0 的谓词区别必须保留。

数据库目标由原会话分别保存 resourceId 与设计 docId，按原 owner、应用与引擎隔离。计划可提供候选信息，实际选择经会话目标确认及写前校验，不要求绑定计划。唯一候选可自动解析，多候选缺少明确选择必须澄清；显式失效或冲突不回退，活动文档不能覆盖保存选择。零数据库先完成资源绑定；零设计文档经原生 stage/commit 创建空文档并读回，不将其视为建表或发布。选择确认与后续业务写许可分开，刷新和“重试”均不能替用户批准。详见[资源合同](../../resource/Description/contracts.md)。

## 未知写入与停止

提交前持久化 `workspaceCommitPending`，包括原 applicationId/operationId/transactionId。响应丢失、HTTP500、连接中断或重建后，再调用旧 commit 仅 GET 原 operation；只有三项身份吻合的 committed receipt 才收束。缺席/拒绝读回/错身份保持未知且零额外 POST；明确拒绝才清 pending。已完成 stage 返回原回执。

不能分配新 ID、新 stage 或重放业务来补未知回执；普通文件存在也不能关闭原事务。菜单、权限、发布各用本领域原生快照、fingerprint、generation、CAS 与 receipt，不把菜单成功当角色已授权。

普通进度记账与技术存储 checkpoint 不停止运行，也不提供模型可调用的停止入口。持续完成当前明确委托的就绪工作，正常进度不按固定批数或诊断次数停轮；实际用户停止、许可等待和引擎限制仍有效。重建不自动 send，用户明确继续后才运行。暂停立即取消 provider 等待；限流遵守真实 Retry-After 与既有退避，模型与工具等待分别归因。

## 配置与边界

Agent界面工作模式为“助手 / 计划”（Assistant / Plan）；仅显示名称改变，内部 `assistant / design` 值、工具权限与历史配置保持。专用计划轮复用已有 `UserInput.metadata.chatMode=design`，Max/Mini的成功ExitPlanMode先保存工具结果和消息，再以既有end_turn正常结束；同一模型回复尚未派发的后续调用记录为未执行，不进入实施。拒绝或失败继续计划，普通助手/CLI既有批准后继续行为保持。界面完整消费运行流，在保存与终态收尾完成前仍由既有running限制模式切换；不通过关闭流实现计划完成，不自动重放历史缺失结果或增加恢复状态。

Mini 不支持 `maxCompletedModelRequests/maxRunMs/stopOnOutputTokenLimit/maxConsecutiveUnchangedToolResults` 等每次 send 策略；定义值在模型、Skill preload 和消息追加前返回 unsupported_execution_policy，不能忽略。具体引擎支持矩阵以包 README 为准。

未知业务回执、原终态记录和已产生真实流程禁止为了文档清理重放。恢复原样例前先按[遗留](../backlog.md)中的原身份/版本核对，历史操作的授权不由一篇文档自动转给新会话。

## 普通 MD 计划指导与持续开发

当前合同见 [SOP](../../sop/Description/contracts.md)。普通 plan 文档记录目标、工作安排、研发/审核/测试、进度与问题，开发者可以自行执行或明确委托 ShenBi。章节和编号可选，多份计划及正文 ID/链接关联保持；没有绑定、任务摘要校准、自动 MD 进度投影或自动双保存门槛。

Browser 新建计划保留 `mcp__locode_plan_host__create_plan`，提供项目相对 path、普通 MD source、expectedAbsent:true，沿原生许可新增 docType=plan。同路径拒绝覆盖或改型；普通 Write 默认新 MD 为 requirement，不能靠命名改型。只有后台独立读回确认才 saved=true；已 created 但保存待确认时保留原 documentId/操作，不重复创建。已有计划使用普通 Read/Edit/VFS 保存与原生 file_read 读回；外部客户端使用当前 Markdown 工件传输。

仅规划不开始实施。明确委托后沿原 session 及现有 Max/Mini 工具循环持续研发、审核和测试，正常批持久化不是停止命令。进度更新是约定节点的普通文档任务，失败不重做成果或阻止其它授权工作；没有额外阶段政策本身不构成阻塞，实际人工审核约定和原生权限仍遵守。

原会话所有权、执行记录、权限、真实验证、版本/CAS 与未知原操作保护保留。刷新或中断由用户明确继续原身份/应用/引擎/session，只核下一任务相关材料及实际依赖，不要求全计划/完整账本扫描。结果未知只读原 receipt，不清历史、不换 ID 重放。关闭页面后续跑永久不在需求中；历史恢复覆盖限制与业务未验收项继续按 [backlog](../backlog.md) 的原范围记录，不把它们变成生成计划的条件。

## 无效循环与请求取消

Max/Mini 使用同一工具循环保护：新增实质资料、工件内容/校验/保存/依赖证据变化算进展；时间戳、请求/事务标识变化、Todo 文案和重复成功结果本身不算。连续12次无实质进展的工具结果或退避后提示一次诊断与改道；再12次仍无进展返回 `task_stalled`，明确未完成。新的用户补充、有效进展或仍在工作的子代理保留继续机会；不按工件数停止，也不增加模型可调用的停止工具。

UI 停止覆盖发送前附件检查、迁移/计划路径准备；每次异步准备后及 `session.send` 前检查原提交作用域。已取消作用域不能被新的 run controller 重置后继续发送。准备读取默认120秒、结束视图刷新15秒超时；清理和迟到读取不能重新启动任务。

普通工具、Page/API 专用代理、本体/DB/文档成果核验均将当前执行 signal 传到原生 fetch。原生请求默认120秒，范围包括响应正文；Word/PDF/网页抓取透传取消。请求作用域独立，已评审项目/共享资源基线、冲突失效和原 stage/回执共享，挂起 Promise 不跨作用域共享。文件 Write/Edit/Delete/Move/CreateDirectory 在异步检查、许可和 writer lease 后、实际写派发前再次检查取消。

已派发写入保持原结果、CAS 与 ownership，不通过抢先返回来宣称写入已撤销；未知结果继续核查原 operation，不分配新身份或重放。任意自定义 VFS adapter 若不响应取消且 Promise 永不结束，仍需宿主处理；本平台原生 HTTP 有超时，迟到的写前读取会被取消门禁阻止继续派发。
