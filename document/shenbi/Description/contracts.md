# 开发任务、验收与恢复契约

所属领域：shenbi。状态：当前合同。更新日期/代码核验：2026-10-14；基线 `b9177d40d`。真源：[共享 Runtime](../../../locode-www/vendor/claude-lib/packages/core/src/runtime/ClaudeCodeRuntime.ts)、[Mini](../../../locode-www/packages/agent-pi/README.md)、[批次测试](../../../locode-www/vendor/claude-lib/test)。

## 完整范围与需求来源

`TodoWrite.batch` 显式登记完整目标和阶段，`BatchProgress.scopes` 必填。阶段/成果身份唯一，各阶段目标都有对应成果，阶段目标并集覆盖全部成果，活跃阶段存在且描述一致。跨阶段引用同一成果允许，不能重复扩大分母。缺少 scopes 的旧记录明确拒绝，保留已有存储，不自动推断、迁移或清空。

`requirementSource` 绑定宿主可独立回读的权威来源。Locode 支持原 Markdown 内唯一 `task-requirements` JSON 围栏；其它宿主可以提供根 `requirements` 数组的 JSON。需求有稳定 ID、criterion、目标与 JSON Pointer 等值/包含谓词。来源谓词与目标检查共同执行；未分配要求、漏目标、读失败或删去曾观察需求均阻止完成。未知总数保持 null，换较短来源不能消除已观察分母。

常驻上下文只给计数和少量未决 ID，完整记录通过 `TodoWrite.inspect` 与 `list kind:requirements` 分页获取。来源内容摘要绑定证据；需求变化只重开关联成果，标题等非语义编辑不使所有成果重验。独立读回明确清单并不证明自然语言需求提取完整性，仍须对照用户原文。

## 证据与完成状态

prepare 冻结本次写入意图、原对象和期望合同，包括尚在等待上游的工作；verify 独立读回实际内容。父项完成需要全部必需目标、来源要求、身份/版本检查和明确的验收层级满足。

| 状态/层级 | 含义 |
| --- | --- |
| matched / mismatch / unknown | 独立结果与冻结意图吻合、不符、尚不可确认；unknown 不当成功或明确失败 |
| static / structural | 当前格式、图结构、引用或确定性谓词通过；不证明后台发布/运行业务 |
| runtime verification | 在声明对象、用户、环境和有限范围中核对实际结果 |
| acceptance | 有真实登记的 acceptancePlan 与 requirement/target ledger 映射；代表性核验不能补造计划 |
| stale / unverified | 依赖内容变更或尚无对应当前证据；历史通过保持原范围 |
| task_verified | 全部当前必要要求完成才可返回 |
| batch_checkpoint | 本次小批停止派发，完整范围、unknown 和未分配要求保持，globalComplete 不自动变真 |
| task_stalled / explicit blocker | 缺少进展或明确条件下保留未完成检查点，不能用提前回答掩盖 |

结构通过、工具成功、child 完成、父代理 `failure:null`、文件存在和 HTTP200 均不能单独证明业务交付。Java 响应还须核业务 code、实际对象/行/流程状态及相应反例。

## 稳定身份与版本

文件目录用于展示/检索，持久身份由真实 application/module/document/native object 决定。新 ID 分配只是标识分配，不证明对象存在。表设计文档 ID、ER 图节点 ID、草稿 tableId、物理表名、MetaTable ID 各有不同职责；SQL/API 的运行 tableId 来自独立原生 DB context，不能用 ER 节点代替。

跨域引用保存实际对象身份、版本/摘要和来源。上游变更、身份替换、缺席或读取失败仅失效相关后继，保留原证据及无关成果。读元数据摘要不能冒充完整正文或物理效果；null、字段缺省、false 与 0 的谓词区别必须保留。

## 未知写入与停止

提交前持久化 `workspaceCommitPending`，包括原 applicationId/operationId/transactionId。响应丢失、HTTP500、连接中断或重建后，再调用旧 commit 仅 GET 原 operation；只有三项身份吻合的 committed receipt 才收束。缺席/拒绝读回/错身份保持未知且零额外 POST；明确拒绝才清 pending。已完成 stage 返回原回执。

不能分配新 ID、新 stage 或重放业务来补未知回执；普通文件存在也不能关闭原事务。菜单、权限、发布各用本领域原生快照、fingerprint、generation、CAS 与 receipt，不把菜单成功当角色已授权。

`TodoWrite.checkpoint:{reason}` 是真实停止操作，同一模型响应的余下工具记录为未执行；文字 CHECKPOINT_READY 不替代 checkpoint。重建不自动 send，仅新的用户继续指令恢复。暂停立即取消 provider 等待；限流采用不早于服务端 Retry-After 的持久截止时间与既有有界退避，模型与工具等待分别归因。

## 配置与边界

Mini 不支持 `maxCompletedModelRequests/maxRunMs/stopOnOutputTokenLimit/maxConsecutiveUnchangedToolResults` 等每次 send 策略；定义值在模型、Skill preload、消息追加和 checkpoint 重置前返回 unsupported_execution_policy，不能忽略。具体引擎支持矩阵以包 README 为准。

未知业务回执、原终态记录和已产生真实流程禁止为了文档清理重放。恢复原样例前先按[遗留](../backlog.md)中的原身份/版本核对，历史操作的授权不由一篇文档自动转给新会话。
