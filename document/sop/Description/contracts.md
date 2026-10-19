# Markdown 研发计划与连续开发契约

所属领域：sop。状态：第一期实现，待集成验收。更新/代码核验：2026-10-15。真源：[计划服务](../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/businessProgressService.ts)、[Markdown 解析](../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/planMarkdown.ts)、[本地绑定](../../../locode-www/vendor/claude-lib/packages/locode-bridge/src/locodeBusinessProgressStore.ts)。范围与状态见 [backlog](../backlog.md)。

SOP过程和计划以提示为主、约束为辅。格式诊断、进度未同步或局部步骤失败不阻断会话、正常记账及无关工作；计划建议可由用户调整、跳过。真实未完成项继续如实报告。必要限制作用于未获授权的具体操作、结果未知的原操作及实际依赖，复用原生权限、身份、版本与回执，不建设SOP全局门禁。

## 1. 计划身份与用户入口

应用文件树中的普通 Markdown 文档是唯一入口，`docType=plan`；现有计划类型过滤、编辑、保存、改名和移动保持。原生文档 ID、应用/租户归属、generation、node/content revision 是真实身份和保存基线，名称/目录不是身份。

应用可以有多份总体或局部计划，不要求唯一总体计划。可在正文写“总体计划：实际文档 ID 或文档链接”表示关系；本期没有新增 `parentPlanDocId`、`primaryPlanDocId` 或应用默认计划设置。实际 `moduleId` 若存在继续按领域合同使用，不把目录当业务模块。

已移除独立进度工作台/命令和正文 `locode-progress` JSON 的活跃读写合同。计划不要求 `task-requirements` JSON；执行谓词和验收映射仍保存在本地结构化账本。

## 2. 普通 MD 与可裁剪指导

总体计划记录目标、约束和里程碑；局部计划可详细记录选定模块。稳定的小标题帮助续接，缺少完整章节不会禁止阅读或编辑。新建模板见 [Skill 模板](../../../locode-www/skills/locode/assets/plan-template.md)和文件树的 `createDefaultMarkdownContent(plan)`。

执行任务采用普通三级标题和清单，例如：

    ### T01 调整采购审批
    - 完成条件：金额分支采用确认的审批规则。
    - 核对：T01-A01 正常和边界金额选择预期审批人；T01-A02 越权请求被拒绝。
    - 依赖：无
    - 状态：待开始
    - 工件与证据：实际对象、版本和结果引用。

任务 ID 在本计划内唯一；核对条目使用稳定 ID，例如 T01-A01。重复任务/核对 ID、未解析的验收编号、缺失/自引用依赖及损坏的执行进展标记提供诊断。没有规范任务的自由 MD 仍能完整读写，但不能据此猜测执行范围或生成已完成账本。跨计划引用用实际文档 ID 和任务 ID。

ShenBi 依据意向、规模、行业、熟悉度、具体风险、需求确定程度裁剪步骤。行业用于发现待确认规则；风险影响核对范围；未知规则优先有界澄清，未来工作保持粗粒度。开发者可修改、合并、重排、暂缓、跳过建议或关闭提醒，条件未变不重复拒绝的建议。建议跳过不代表验收通过，也不扩大写入/发布权限。

### 生成计划时裁剪阶段与人工确认关口

规划对话先与开发者明确适用阶段及其过渡政策，再写入选定计划。默认参考四阶段：需求分析（需求、业务规则和验收条件）、设计（选用的本体模型、ER/表结构设计）、开发（本次需要的页面、接口、流程及集成）、验收（测试、验证、问题及交付依据）。按项目实际裁剪，不据此强制生成无关工件、使用本体或切换 Agent 模式。

每个适用的阶段过渡明确“需要人工确认”或“无需额外人工确认”。很小的项目可在规划时明确免去额外阶段确认，复杂项目通常需审核确认后再进入下一阶段；不能单凭模型对规模的判断自动免审。已有明确回答直接复用，不重复询问。需要确认时，计划列出成果/版本、确认人及实际依据；执行到该关口等待开发者对当前成果的决定，模型自报完成不产生人工确认。缺失、冲突或审核范围变化时先澄清。

这是 SOP 裁剪和执行指导，不新增阶段状态机、typed 元数据、另一份审批账本或全局模式开关。阶段确认、ER 设计审核和原生写入/发布许可分别遵循其范围；明确覆盖相关对象及版本的一次审核可合并满足多个约定，不因“阶段免确认”自动跳过其它许可。

### 数据结构设计与物理建表顺序

涉及物理建表或结构变更时，计划需明确 ER 设计是否需要开发者审核及适用范围。先将对应表设计保存到指定的原生 ER 文档并独立回读，再进入物理 DDL；必要时可先创建不执行 DDL 的原生共享草稿以取得真实表 ID/指纹。计划要求审核时，以已保存的 ER 身份、版本和结构取得开发者决定；计划明确免审时，继续走原 SQL 预览、发布许可和指纹检查。计划未说明或与 ER 说明冲突时先询问开发者，不默认免审。无计划的独立任务在当前会话取得明确决定，不为此强制创建新计划。

决定及对应版本保留在现有计划的普通正文中，设计变化后重新核对策略；不新增审批账本、伪造审核状态或跳过原权限/CAS/未知回执保护。已有物理表但 ER 缺成员时补原身份的关联和布局，不删除重建。ER 保存、审核、表草稿、物理发布与运行验收分别记录。本段是 SOP/生成技能行为合同，不宣称已新增服务端的设计审核强制门禁。

## 3. 新建计划与 read / stage

ShenBi 收到应用/模块的研发框架、研发方案或研发计划请求时，先使用 locode 与 SOP 计划指导；即使同时选择本体增强后续生成，也不跳过这条规划路由。仅要求规划不授权实际实施、本体确认或发布。已选择的本体继续作为输入，已评审草稿按真实 review/hash/revisions 合同使用；不设“必须先发布本体才能开展任何生成”的通用门禁。

新计划使用浏览器专用 `mcp__locode_plan_host__create_plan`，必填 `path`（项目相对 .md 路径）、完整普通 Markdown `source` 和 `expectedAbsent:true`。仅根会话通过现有许可后新增 `docType=plan`。普通 Write 新建 MD 默认是 requirement，标题/文件名/正文不会改变存储类型。已有路径（包括 requirement）拒绝，不覆盖或改型；既有 plan 继续使用 read/stage。

创建返回实际 documentId/path/docType，只有独立后台读回已确认才返回 saved=true。若 created=true 但保存/读回待完成，保留原ID及pending，核原文档/Outbox同步，不再create或换ID。之后用实际ID进行plan read取得全文/native基线。创建不自动绑定任务或开始持续开发；该浏览器工具不公布为外部stdio工具，外部客户端使用其已有显式docType的Markdown工件传输。

| 工具                      | 当前行为                                                                                                                                                                                                                |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mcp__locode_plan__read`  | 参数 planDocId 可选；不传 ID 分页列真实计划候选，offset/limit；传 ID 返回完整 source、native identity、digest、解析任务/背景/诊断。只观察保存文档，不产生当前通过证据。                                                 |
| `mcp__locode_plan__stage` | 输入 planDocId、expectedGeneration、expectedNodeRevision、expectedContentRevision、expectedDigest 与合并后的完整 source；核对原读基线并返回普通 artifact stage，persisted=false。随后评审、提交原 stageId，再独立读回。 |

stage 接收完整正文，但调用者须基于最新 source 只合并授权的段落修改，不盲覆盖人工内容。native CAS 拒绝陈旧基线；冲突重读并评审。自动执行摘要只替换一对 `<!-- locode-plan-progress -->` / `<!-- /locode-plan-progress -->` 包围的可读 Markdown 区域；注释定位不构成 JSON 运行格式，人工意图正文继续保留。

## 4. 根会话绑定与本地执行范围

浏览器单一工具 `mcp__locode_plan_host__bind_plan` 支持 `action=bind/status/detach`。bind 必须提供真实 planDocId、显式 selectedTaskIds 及与 read 一致的四项 expected 基线。只有根会话可绑定，执行许可仍遵循现有通道；status 只观察，detach 不删计划/执行账本，并拒绝丢弃尚未同步的 pending。

有解析任务时显式选择真实任务 ID；空计划可以建立文档绑定，但不被声明为已登记执行范围。绑定和任务范围登记分别处理：`BatchProgress.scopes` 使用对应 task ID 与实际目标，status 的 taskScopeRegistered/unmappedTaskIds 报告映射情况，MD 不还原 batch。

验收来源通过 `TodoWrite.batch.requirementSource` 指向已登记、可独立读取的计划路径；`requirementIds` 可选地限定选定范围的真实验收 ID。`requirementAllocations=[{id,checks}]` 将真实 target/JSON Pointer 谓词存在本地，不写入 MD。源和目标独立 verify；未分配、缺目标、过期或未知保持未验收，计划勾选不变成 passed。

绑定保留 owner(applicationId/topUnit/userCode)、engineId、sessionId、任务意图/背景摘要及原生基线。同计划已绑定其它原 session 时提示继续原会话，不能创建第二个根执行者；查看其它文件不切换工作。任务意图/背景变更保留 conflict 诊断并提示重读审阅，不阻断聊天或无关工作；原 batch 的冻结意图、验收分母、历史操作和 pending 不自动删除。用户的新指令决定后续范围，计划变化本身不自动授权或否决所有业务操作。

## 5. 两次保存与 pendingPlanSync

执行过程在关键工具/批边界保存原会话、transcript 和完整 BatchProgress；副作用写入沿现有工具持久化原 operation/stage 的 pending 身份。计划同步依次：

1. 领域工具保存工件，核原回执，独立读回真实正文/身份/版本，并 verify 实际约束。
2. 本地先保存实际 batch；绑定保存待同步投影摘要，计划尚未同步不改变真实工件结果。
3. 读取最新计划、核选定任务/背景意图，生成可读进展区，暂存计划。提交前保存 stageId/intendedDigest 等 pendingPlanSync，再提交。
4. committed 回执成立后，独立读取计划全文、确认预期摘要与原生修订；仅此后清 pendingPlanSync。

工件与计划非原子。计划失败只做剩余计划同步，不重新创建/保存已确认工件。状态 ready/synchronized/pending/conflict/unknown 及 pendingStageId、lastOperation 通过 status 可观察。pending/conflict 通过既有状态和工具提示说明计划进度待同步，不作为 send、TodoWrite 或无关工件写入的前置条件。结果未知的原计划目标仍保留局部写入保护；原stage的回执读取不受此保护阻止。

已派发计划 operation 结果未知只读原 receipt；unknown、错误身份或拒绝读取不授权另一 POST。明确未派发/明确拒绝是不同结果，可在保留历史后用最新基线重做计划暂存。回执证明 committed 仍须读回计划，读回不符保留待同步。计划同步不关闭独立未知工件操作。

## 6. 持续推进、停止与本地恢复

IDE 运行且授权/依赖有效时持续“小批 → 实际保存/读回/verify → 下一批”，MD进度在现有边界尽力同步，不逐批请求继续，不把普通账本 persist 当 `TodoWrite.checkpoint`。显式 checkpoint 真实停止，剩余范围保持；用户暂停/取消、决策或授权缺口、依赖阻碍、预算/限流/无进展按引擎真实规则处理。

刷新、中断、关闭后的新派发不自动恢复。用户继续时核身份、引擎和原 session，恢复完整 IndexedDB 账本，根据用户指令继续沟通和独立工作；原 pending、最新MD与待同步状态作为提示。只有再次涉及结果未知的原目标或真实依赖时，先核原操作，不重放它。保留用户暂停；普通重新连接不解除暂停。Max/Mini 支持矩阵以原协议为准，不能给 Mini 悄悄传不支持的 send 策略。

本地恢复限定同浏览器存储域、站点、应用/租户/用户与原引擎。Web Locks 在同 origin、同 owner 内保护 plan/session 的 send；不能获取时拒绝重复运行，浏览器缺 Web Locks 时明确拒绝而不伪称跨标签互斥。非浏览器测试的进程锁不代表跨设备所有权。

多个计划并不提供工件隔离；重合工件继续使用原生版本/CAS/授权，不承诺全局工件锁。清本地存储、换站点/账户/引擎/设备不承诺自动恢复；可以据真实材料重新核工作，但不能从 MD 摘要伪造未知回执或冻结账本。关闭页面后的后台续跑永久不在需求中。

## 7. 实现与验收边界

本期代码、调用方、Skills、模板与特殊入口替换已实施。稳定本地身份、完整账本和原 pending 继续保留；无历史双格式、别名或备用工作台。分发/服务部署、浏览器集成、真实模型长期运行和两个迭代净收益分别记录，不能用编译或静态检查替代。[测试矩阵](testing.md)与 [backlog](../backlog.md)保留尚未证明的范围。
