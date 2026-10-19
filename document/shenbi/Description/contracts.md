# 开发任务、验收与恢复契约

所属领域：shenbi。状态：当前合同。更新日期/代码核验：2026-10-15；历史基线 `b9177d40d`；本期计划实现核对同日工作区。真源：[共享 Runtime](../../../locode-www/vendor/claude-lib/packages/core/src/runtime/ClaudeCodeRuntime.ts)、[Mini](../../../locode-www/packages/agent-pi/README.md)、[批次测试](../../../locode-www/vendor/claude-lib/test)。

## 完整范围与需求来源

`TodoWrite.batch` 显式登记完整目标和阶段，`BatchProgress.scopes` 必填。阶段/成果身份唯一，各阶段目标都有对应成果，阶段目标并集覆盖全部成果，活跃阶段存在且描述一致。跨阶段引用同一成果允许，不能重复扩大分母。缺少 scopes 的旧记录明确拒绝，保留已有存储，不自动推断、迁移或清空。

`requirementSource` 绑定已登记、宿主可独立回读的权威路径。Locode 普通MD以 `### T01 标题`、完成条件和 `核对：T01-A01 条款`表达任务/验收，不要求正文JSON。`batch.requirementIds`可限定选定范围的真实ID，`batch.requirementAllocations=[{id,checks}]`把实际目标及JSON Pointer等值/包含/equalsFrom谓词放在本地结构化账本。没有显式核对ID时用任务ID和具体完成条件；其它对象来源仍可提供根requirements数组。源和目标分别verify，未分配、漏目标、读失败或曾观察要求被省略均不能当通过。未知总数保持null，换较短来源不能消除已登记分母。

常驻上下文只给计数和少量未决 ID，完整记录通过 `TodoWrite.inspect` 与 `list kind:requirements` 分页获取。来源内容摘要绑定证据；需求变化只重开关联成果，标题等非语义编辑不使所有成果重验。独立读回明确清单并不证明自然语言需求提取完整性，仍须对照用户原文。

## 证据与完成状态

prepare 冻结本次写入意图、原对象和期望合同，包括尚在等待上游的工作；verify 独立读回实际内容。父项完成需要全部必需目标、来源要求、身份/版本检查和明确的验收层级满足。

| 状态/层级                       | 含义                                                                                                         |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| matched / mismatch / unknown    | 独立结果与冻结意图吻合、不符、尚不可确认；unknown 不当成功或明确失败                                         |
| static / structural             | 当前格式、图结构、引用或确定性谓词通过；不证明后台发布/运行业务                                              |
| runtime verification            | 在声明对象、用户、环境和有限范围中核对实际结果                                                               |
| acceptance                      | 当前真实 requirement/target 映射与相应原生结果在声明范围中成立；代表性核验、正文进展或旧计划参数不能补造通过 |
| stale / unverified              | 依赖内容变更或尚无对应当前证据；历史通过保持原范围                                                           |
| task_verified                   | 全部当前必要要求完成才可返回                                                                                 |
| batch_checkpoint                | 本次小批停止派发，完整范围、unknown 和未分配要求保持，globalComplete 不自动变真                              |
| task_stalled / explicit blocker | 缺少进展或明确条件下保留未完成检查点，不能用提前回答掩盖                                                     |

结构通过、工具成功、child 完成、父代理 `failure:null`、文件存在和 HTTP200 均不能单独证明业务交付。Java 响应还须核业务 code、实际对象/行/流程状态及相应反例。

## 稳定身份与版本

文件目录用于展示/检索，持久身份由真实 application/module/document/native object 决定。新 ID 分配只是标识分配，不证明对象存在。表设计文档 ID、ER 图节点 ID、草稿 tableId、物理表名、MetaTable ID 各有不同职责；SQL/API 的运行 tableId 来自独立原生 DB context，不能用 ER 节点代替。

跨域引用保存实际对象身份、版本/摘要和来源。上游变更、身份替换、缺席或读取失败仅失效相关后继，保留原证据及无关成果。读元数据摘要不能冒充完整正文或物理效果；null、字段缺省、false 与 0 的谓词区别必须保留。

数据库目标由原会话分别保存 resourceId 与设计 docId 及明确来源，按原 owner、应用与引擎隔离；计划来源须核当前绑定及新鲜原生正文。唯一候选可自动解析，多候选缺少明确选择必须澄清；显式失效或冲突不回退，活动文档不能覆盖保存选择。零数据库先绑定；零设计文档经原生 stage/commit 创建空文档并读回，不将其视为建表或发布。选择确认与后续业务写许可分开，刷新和“重试”均不能替用户批准。详见[资源合同](../../resource/Description/contracts.md)。

## 未知写入与停止

提交前持久化 `workspaceCommitPending`，包括原 applicationId/operationId/transactionId。响应丢失、HTTP500、连接中断或重建后，再调用旧 commit 仅 GET 原 operation；只有三项身份吻合的 committed receipt 才收束。缺席/拒绝读回/错身份保持未知且零额外 POST；明确拒绝才清 pending。已完成 stage 返回原回执。

不能分配新 ID、新 stage 或重放业务来补未知回执；普通文件存在也不能关闭原事务。菜单、权限、发布各用本领域原生快照、fingerprint、generation、CAS 与 receipt，不把菜单成功当角色已授权。

`TodoWrite.checkpoint:{reason}` 是真实停止操作，同一模型响应的余下工具记录为未执行；文字 CHECKPOINT_READY 不替代 checkpoint。重建不自动 send，仅新的用户继续指令恢复。暂停立即取消 provider 等待；限流采用不早于服务端 Retry-After 的持久截止时间与既有有界退避，模型与工具等待分别归因。

## 配置与边界

Mini 不支持 `maxCompletedModelRequests/maxRunMs/stopOnOutputTokenLimit/maxConsecutiveUnchangedToolResults` 等每次 send 策略；定义值在模型、Skill preload、消息追加和 checkpoint 重置前返回 unsupported_execution_policy，不能忽略。具体引擎支持矩阵以包 README 为准。

未知业务回执、原终态记录和已产生真实流程禁止为了文档清理重放。恢复原样例前先按[遗留](../backlog.md)中的原身份/版本核对，历史操作的授权不由一篇文档自动转给新会话。

## 普通 MD 计划绑定、同步与恢复

SOP和计划以提示为主、约束为辅，派生MD同步不能成为全会话或通用工具前置门槛。

第一期实现已接线，集成与真实模型覆盖待核定。当前真源为 [SOP计划契约](../../sop/Description/contracts.md)和[维护入口](../../sop/Description/development.md)。文件树普通Markdown `plan`为唯一用户入口，独立进度工作台/命令、正文 `locode-progress` JSON及旧活跃工具合同已移除；BatchProgress仍结构化。总体关联可在正文写实际文档ID/链接，没有新typed父字段或强制默认计划。

`mcp__locode_plan__read`分页列候选或按planDocId读完整source/native基线/digest/任务诊断；`mcp__locode_plan__stage`以planDocId、expectedGeneration/expectedNodeRevision/expectedContentRevision/expectedDigest及合并后的source返回未保存artifact stage，评审提交原stage后独立读回。客户端不得用正文注入机器结果。

Browser新增计划使用 `mcp__locode_plan_host__create_plan`，必填项目相对path、普通MD source、expectedAbsent:true；root沿现有许可新增docType=plan。已有任何同路径文档均拒绝，不覆盖或改型。普通Write默认新MD为requirement，不能靠命名声明为plan。只有后台独立读回确认才saved=true；已created但pending时保留documentId/Outbox，不能再次create或换ID。新建计划不产生任务绑定或实施授权，既有plan继续read/stage；外部stdio不提供浏览器host工具。

浏览器根会话单一 `mcp__locode_plan_host__bind_plan`支持action bind/status/detach；bind使用真实planDocId、selectedTaskIds及read返回的exact baseline，保存owner、原engine/session和task/context意图摘要。绑定不会从MD生成batch或passed；实际scopes/验收映射分别登记，status报告taskScopeRegistered及未映射ID。dirty人工内容仍按宿主保护，任务意图/背景变化保留conflict诊断并提示重读审阅，不以此阻断整个会话或无关工作，不自动清空原账本。detach保留计划/账本，有pending时拒绝丢弃。

存储代理先持久真实batch到IndexedDB，再登记pendingPlanSync，以原生CAS只更新标记Markdown执行进展区；提交前存原stage恢复身份，committed后独立readback确认正文/修订，才清pending。工件成功计划失败只补计划；已派发unknown只读原operation，明确未派发/拒绝才可按最新基线重新暂存。计划同步不能关闭独立未知工件操作。

绑定计划/会话send以Web Locks保护同origin与owner，拒绝重复派发；浏览器缺Web Locks时不承诺跨标签互斥而明确拒绝。索引核应用/租户/用户与原引擎，提示继续原session，不跨设备共享所有权。不同计划重合工件仍原生CAS保护，没有全局工件锁。

刷新/中断保留用户暂停，由新用户继续恢复原session/完整本地ledger，计划pending或冲突作为提示，不拦住聊天、记账和无关工作；仅涉及未知原目标或真实依赖时核原pending，不能用摘要重建unknown。关键持久化和正常批完成不停止运行，继续依赖就绪的小批；真正checkpoint、运行限制和Mini不支持策略仍按上节。关闭页面后台续跑现在及以后均不是需求。SOP裁剪以帮助提醒提供，允许修改/跳过；新格式和接线不关闭[A09真实恢复](../backlog.md)或历史业务验收。
