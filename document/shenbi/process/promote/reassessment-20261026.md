# ShenBi Agent 原需求再复核与后续建议

日期：2026-10-26。状态：**用户批准的 N01、N02、N04 已实施并完成定向验证；N03 已先验证确认回执缺口，再修复通过。** 实际结果与覆盖边界见[实施进度](progress.md#原需求再复核后的实施2026-10-26)。下文保留基线复核与方案依据；N05–N08 保留候选，尚未批准。

复核依据：[最初需求](../../confirmation.md)、[原改进方案](README.md)、[必要验收方案](acceptance-plan.md)、[实施进度](progress.md)、[问题结论](acceptance-issues.md)及当时源码。复核基线为 `master` / `e470dafd9a1107b15b68b0a3b172782ef9214641`。形成方案时仅阅读实现、Skills、测试源码和既有记录，并检索 Harness 原始资料，没有执行测试/模型/业务或修改实现。下文保留实施前的发现、取舍与验收设计；后续修复和新验证结果统一记录在进度中，既有“通过”不表示重新认证全部原始现场日志。

## 1. 结论

**原始要求已有较完整的实现，当前最值得补的是知识准确性、委派交接和诊断可读性，而不是再次重构整套引擎。** 第一批 R01、R12、R02、R06、R04、R03、R05 已按 A01–A07 必要目标收口，后续 R10 小范围恢复和 R11 共用审批宏也已完成。本轮发现的新问题应独立处理，不把已完成任务重新整体判为失败。

本轮确认了两处会影响生成的知识错误：流程提交的 `userCode` 被写成“创建人员”；SQL 分页指引仍要求重复配置。另有现行架构/维护说明漂移。运行层确认的是信息投影差异与可读性不足，尚未据此证明新的业务执行失败。索引/外键治理模板的部分扫描路径有静态风险，须先验证其业务含义；复杂任务自主交付和同质量效率收益仍属未充分验证。

后续继续遵循：**简洁、职责清晰优先；代价和改动量用于排期，不能成为保留重复实现的理由。** 应在真实责任层纠错，复用现有合同和机制，删除被替代入口；不通过增加通用门禁、硬编码业务或无变化重试来追求通过率。

## 2. 原需求与当前能力对应

| 最初关注点 | 当前实现和既有证据 | 本轮判断、剩余边界 |
| --- | --- | --- |
| Max/Mini 架构、共用与特有代码 | `agent-runtime` 为中立入口；vendor Core 提供协议、权限、工具、Guard、输入队列及协调器；Max 的 QueryEngine 与 Mini 的 Pi 循环各自处理模型执行；Bridge/MCP/Java 提供宿主与领域能力 | 分层已成立，无证据支持再引入 Harness 框架。架构文档的旧子代理总量限制须纠正，见 N02 |
| governance 诊断、血缘、质量与集成进入技能 | 已有按需 recipes、算子引用和原生组合用例；必要 A06 已验证相应原生方法与关键失败分支 | 不是缺整套 Skill。索引/FK 部分扫描输出仍需窄范围核对，见 N03；完整复杂产品自主生成未证明 |
| 待办同步最佳实践 | R01 已区分全量/增量；真实 DAO+DDE 反例及 create/submit/结束复用同一同步图已有证据 | 不重做、不要求所有业务都另建待办表；有投影需求才使用同步子模块 |
| BJ、XZ/GW、模块上下文与 RT/ST | 配置、发现、预览/确认及真实组织办理已实现；必要 A03 已验证实际候选、绑定及办理 | `submit-flow` 字段说明仍有误导，见 N01；不改变现行岗位动态认领政策，不自动代设业务人员 |
| 审批宏 | Schema 单处构造，UI/Agent 共用；共享产物原生 agree 与 reject:route 结果已验，真实 Agent 经一次 ID 纠正完成保存/读回 | R11 已完成。辅助完成不等于无干预完整交付；通用核验工具的 route 支持另见 N08 |
| 精简 API、典型场景知识 | Skills 已明确复用平台权限、参数处理和组件能力；双引擎 CRUD 反馈复验及非空真实结果已有证据 | 分页重复配置要求应删除，见 N01；继续把业务必要规则与平台重复校验区分 |
| 分析、实现、核验三类子代理 | 单处角色定义、双引擎准入、写范围及父级独立核验均已接入；有真实父子小修闭环 | 搜索仍是分析方法，审查/测试分析归核验，不需要重新分类。预算和结果交接仍可改善，见 N04 |
| 打开文件取得问题列表 | 原生只读工具、scoped 身份、同版本分页、working/saved 来源和角色接线均已有实现 | 是诊断入口；零问题不证明原生保存、发布或业务正确。无需新建问题服务或保存门禁 |
| 避免无效空跑 | 两引擎共用循环保护、失败/重复读取退避、目标/依赖关联及累计诊断 | 机制已经存在；开发者理解这些证据仍费力，见 N05。未匹配已登记目标不等于语义无关 |
| 长任务可持续、可人工停止 | R07 保留带间隔、可取消的持续重连；R10 已完成停止→刷新→明确继续及限定互斥检查 | 不增加累计断网上限，不要求关闭页面后后台执行；长时压力不是已验证结论 |

完整结构继续以[架构](../../Description/architecture.md)、[契约](../../Description/contracts.md)和[上下文](../../Description/context.md)为入口。本方案不复制第二套工具、审批或页面格式。

## 3. 综合排序与原计划映射

N 编号仅用于本次评审讨论，不替换 R 编号，也不建立第二份 backlog。批准后才进入既有[实施进度](progress.md)；长期未交付事项仍统一归[唯一遗留工作](../../backlog.md)。排序综合实际必要性、预期收益及职责整理成本；“小/中”是范围估计，不是限制改动量。

| 顺序 | 建议 | 性质与必要性 | 预期收益 | 代价/实施条件 | 对应原计划 |
| --- | --- | --- | --- | --- | --- |
| 1 | **N01 修正流程办理人与 SQL 分页知识** | 已确认知识缺陷；高 | 避免错误办理人映射与重复配置，直接改善生成输入 | 小；改 canonical 描述、必要注释与生成引用，不改后端运行规则 | R02、R03、R04 |
| 2 | **N02 校准当前架构与维护入口** | 已确认文档漂移；高 | 避免按不存在的限制设计，避免已知错误验证命令和旧状态误导后续工作 | 小；只整理当前说明与历史引用，不改历史分母 | 原架构目标、R02、R05、R10 |
| 3 | **N03 核实治理模板的部分扫描语义** | 静态组合风险；中高，先验证 | 防止把合法部分采集误认为完整目录刷新 | 小范围原生反例；只有证实缺口才修两个示例及相关说明 | R03、R05 |
| 4 | **N04 透明化子代理预算并统一必要结果投影** | 已确认信息不对称；中高 | 父级更合理分工，遇不完整结果能接续已有成果，减少猜测和重复委派 | 中；复用定义、有效配置、SubagentResult 和现有 formatter | R12、R06 |
| 5 | **N05 展示已有运行诊断的简明解释** | 展示增强；中 | 开发者能理解为何停止、反复读取或没有成果，较快决定下一步 | 小至中；消费现有事件，优先结束/失败解释，不新建判断机制 | R06、R05 |
| 6 | **N06 在下一真实任务中补一次自主小交付证据** | 覆盖缺口；有真实任务时高 | 判断“知识和工具能否转化为实际交付”，产生可归因的新反例 | 一次有明确产出的任务；不另造完整治理产品或双引擎全矩阵 | R05，按场景涉及 R03/R11/R12 |
| 7 | **N07 对当前发现/上下文开销先测量** | 未确认性能问题；条件型 | 用实际请求、字节与耗时决定是否值得优化 | 低成本随正常任务记录；无瓶颈证据即停止，不先加缓存 | R09；R08 收益研究前置证据 |
| 8 | **N08 按实际需要扩展 route 审批核验** | 已知能力边界；当前低 | 使用统一核验入口核实际拒绝分支，减少人工拼接只读证据 | 仅下一应用需要时；中，不扩为所有退回策略状态机 | R11 后续、R05 |

**建议优先批准 N01、N02，以及 N03 的定向验证；随后做 N04。** N03 若证明当前就是合法部分采集器且调用者没有误用，明确输出含义即可，不预设必须修改引擎。N05 可在既有观测字段含义确认后安排。N06 随下一件真实开发任务开展；N07/N08 暂不单独启动。

### N01：纠正会直接影响生成的知识

**办理人。** [submit-flow 合同](../../../../locode-www/packages/schema/contracts/gateway/nodes/submit-flow.ts)与[生成引用](../../../../locode-www/skills/locode-api/references/nodes/gateway-workflow/submit-flow.md)把 `userCode` 写为“创建人员”；[SubmitFlowOperation](../../../../locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/workflow/SubmitFlowOperation.java)将其传入 `SubmitOptOptions.user`，[FlowExecutionServiceImpl](../../../../locode-platform-core/src/main/java/net/locode/platform/workflow/service/impl/FlowExecutionServiceImpl.java)用于本次办理权限检查/办理人记录。申请人与审批人不同的流程可能被此描述误导；本轮未证明历史某次失败由它造成。

建议明确为本次实际提交/办理人员，取自合法办理上下文，区别于创建流程时的人员；同时说明与授权用户、当前登录用户的职责关系，沿后端现有语义，不自动替用户选人。修 canonical 描述、Java 注释并生成引用，不增加权限规则或默认管理员。

**分页。** [sql-query 合同](../../../../locode-www/packages/schema/contracts/gateway/nodes/sql-query.ts)、[列表配方](../../../../locode-www/skills/locode-api/references/recipes/sql-query-list.md)和[API patterns](../../../../locode-www/skills/locode-api/references/api-patterns.md)仍要求 `queryParams.pageNo/pageSize`；但 [QuerySqlOperation](../../../../locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/data/QuerySqlOperation.java)已经将顶层明确配置写入最终参数 Map，覆盖同名 `queryParams`。只使用 `queryParams` 且省略顶层配置也是有效合同。

建议删除“必须同时配置”，说明实际来源和覆盖关系，默认只配置一处；不改 Java、不增加校验、别名或兼容分支，也不要求迁移已有有效图。

验收：现有合同生成/漂移检查，复用 [QuerySqlPaginationTotalTest](../../../../locode-platform-core/src/test/java/net/locode/platform/dde/engine/bizopt/data/QuerySqlPaginationTotalTest.java)与 [SubmitOptIntegrationTest](../../../../locode-background-apis/src/test/java/net/locode/platform/workflow/integration/SubmitOptIntegrationTest.java)的相关证据。仅在优先级行为缺真实断言时补一个用例；不为文案纠正增加真实模型轮次或镜像文字测试。

### N02：当前文档说当前事实

三处已确认漂移：

- [架构](../../Description/architecture.md)仍写“单根最多 12 个子代理”。[协调器](../../../../locode-www/vendor/claude-lib/packages/core/src/runtime/SubagentCoordinator.ts)没有根累计 12 的拒绝门；[宿主](../../../../locode-www/vendor/claude-lib/packages/locode-bridge/src/runtimeHost.ts)实际配置并发 3、队列 8、执行预算 10 分钟，协调器限制单层。许可等待不计该执行预算。删除失效说明，不恢复旧限制。宿主说明也应覆盖当前主编辑器 `apps/locode-shell`，不能只列 `apps/preview`。
- [vendor AGENTS](../../../../locode-www/vendor/claude-lib/AGENTS.md)仍要求 `pnpm -r check` 和 `example:basic -- --help`。当期[进度](progress.md)已记录嵌套并发构建缺导出，以及 pnpm 11 透传额外 `--` 的失败；串行 check、直接 CLI 调用已通过。应对齐现有 README/有效命令，依赖构建与测试按顺序运行，不为此新建验证框架。
- [问题摘要](acceptance-issues.md)仍有“5000 条导出超时待后续”的旧表述，而后文已记录当前 fixture 的完整导出通过；[backlog](../../backlog.md)的 10/20 暂缓段又混有后续已完成的单表上下文优化，以及用户已决定不做的断网上限。当前摘要应指向最新结论；有日期的失败记录和未知原因保留，不据后来成功补绿历史。

顺带核对外部分发条目中已退役的“新骨架”措辞，只保留当前真实发行能力。正式发布本身不在本方案中自动启动。

验收：当前说明能追到有效配置、实际命令和最后结论；历史日期/分母保留；索引可达。纯文档整理不重跑 1902 项测试或业务矩阵。

### N03：部分扫描不等于完整目录

[metadata-sync-index](../../../../locode-platform-core/src/test/resources/dde/governance/flows/metadata-sync-index.json)与[metadata-sync-relation](../../../../locode-platform-core/src/test/resources/dde/governance/flows/metadata-sync-relation.json)在 `schemaInspect` 后直接循环 merge、以普通 state 结束。[SchemaInspectOperation](../../../../locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/hub/SchemaInspectOperation.java)明确支持合法的明细截断/不可见结果；同目录[列模板](../../../../locode-platform-core/src/test/resources/dde/governance/flows/metadata-sync-column.json)已区分 PARTIAL，并跳过完整发布。[治理配方](../../../../locode-www/skills/locode-api/references/recipes/metadata-governance.md)也已有正确原则。

这确认了模板差异，**尚未证明真实现场误删或引擎错误**。两模板本身不做退役删除，内部日志也仍可能保留截断信息。风险是调用者将普通成功误当成完整采集。

先核两个模板的职责：

- 若是可部分追加的采集器，保留有用部分结果，但返回实际范围、部分状态及原因。
- 若是完整目录刷新示例，复用现有完整性判断；未完整时不以当前结果发布完整目录。

验收：在已有 [Stage34CompositionIntegrationTest](../../../../locode-platform-core/src/test/java/net/locode/platform/dde/engine/bizopt/data/Stage34CompositionIntegrationTest.java)与 fixture 中，针对索引/外键用很小的明细预算形成必要反例，检查外部可见状态和已有目录含义；正常完整路径、稳定身份与重跑证据复用。先取得结果再决定修改，不新建八表治理产品或平台通用保存门禁。

### N04：三类职责不变，完善委派信息

当前角色本身合理：[builtInAgents](../../../../locode-www/vendor/claude-lib/packages/core/src/providers/builtInAgents.ts)中的分析默认 8 轮、实现 16 轮、核验 12 轮。分析做事实与依赖发现；实现按 scope 修改；核验独立读取、诊断及分析测试证据；会改变业务状态的实际执行仍由父级按授权承担。无需新增搜索、审查、测试角色，也不强制每次三类齐出。

当前有两处信息不对称：

1. [AgentDefinitionView](../../../../locode-www/vendor/claude-lib/packages/core/src/protocol/agents.ts)未包含预算，父级目录难以得知角色默认轮数与实际期限。建议从定义和协调器配置推导默认/有效预算，放入现有目录或启动回执；不在提示词手抄另一套数值，不加新额度或盲目提高预算。
2. 完整 [SubagentResult](../../../../locode-www/vendor/claude-lib/packages/core/src/protocol/subagents.ts)已保存，后台通知有 `filesChanged/evidence/tests/stopReason` 等字段；[Agent 工具](../../../../locode-www/vendor/claude-lib/packages/core/src/tools/agent/createAgentTool.ts)前台回执主要是摘要、runId、status，List/普通 Wait 也不是完整结构结果，Wait 分页只读摘要。不同路径给父级的信息不同。这是投影差异，不能称结果丢失或完全无法核验。

建议复用已有结果模型和有界 formatter，统一必要状态、真实原因、变更文件身份、阻塞项及后续读取提示。长内容可省略但须明确，不要求各角色生成固定长 JSON；`filesChanged` 不推定原生保存，预算结束不冒充完成。父级沿既有回执和目标原生读回接续工作，不重新委派同一修改来找回信息。

验收：固定的正常/不完整结果经前台、后台、List/Wait 投影后关键事实一致；自定义预算与显式覆盖显示实际值；大报告有明确续读边界。分别覆盖双引擎接线，共享投影只验一次，不新增存储/恢复状态机、业务 I/O 或权限。

### N05：让已有诊断能直接帮助开发者

[ToolLoopGuard](../../../../locode-www/vendor/claude-lib/packages/core/src/runtime/toolLoopGuard.ts)已累计活动、证据、目标/依赖关联及失败类别，Max/Mini 已发送 `tool.observations`。现有[终态卡](../../../../locode-www/vendor/claude-lib/packages/web-ui/src/chat/TimelineStatusCards.tsx)主要展示运行状态、错误与 Trace；开发者仍需翻原始事件解释一次没有交付的运行。

建议先在现有结束/失败卡或 Trace 详情展示简短观测说明与原错误码，复用同一 run 的统计，不增加实时轮询、模型总结或第二份计数。至少区分读取、写尝试、未执行、参数拒绝、重复证据及无法判断；需要目标关系时显示其来源和局限。失败类别只按现有结构码/执行阶段解释，不等于已确认根因；无法判定时保留 unknown、原错误和 Trace，不能把读工具报错一概归因为底层 I/O。

验收：用现有固定事件验证 Max/Mini 同口径；新资料不能误称无关，纯版本变化不能冒充新正文，未匹配目标/无法比较不能冒充已判无效，写尝试不能冒充已保存，pending 不能一概称未知写。页面继续说明运行终止与业务验收是不同事实。此次不改 Guard 阈值或重连策略。

### N06–N08：有实际需求再启动

**N06 自主小交付。** 选择下一件实际需要的 API 修改或一个审批环节，输入真实资源与业务预期，默认选一个引擎；既有表/角色等合理前置可复用，但不得提供答案图后宣称自主生成。要求实际保存与独立的非空内容/业务终态核对，完整记录人工纠正和父子成本。一次小交付只证明该任务，不证明任意复杂应用自主完成，也不强求正向成本收益。

**N07 先测当前开销。** R09 原“选定单表仍取全库关系”的放大已修。1/17/103 表场景的固定请求数不是实际字节和时延证明。沿下一正常任务区分目标读取、无 selector 的发现、正文/目录分页及重复发现，记录实际数据范围与耗时；只有出现明确瓶颈才讨论删减、复用或缓存。没有证据则不启动优化。

**N08 route 核验。** [approvalReadbackService](../../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/approvalReadbackService.ts)对拒绝分支显式只支持 `reject:end`，[Skill](../../../../locode-www/skills/locode-flow/references/semantic-acceptance.md)已如实说明。共享宏的 route 生成与原生执行已有证据；只是这个统一核验入口尚不支持，可沿实例/业务只读路径核对。实际应用需要时，复用真实转移、持久结果及业务记录扩展 route，区分正常结束与强制终止；不把 end 限制简单删除，也不顺带覆盖所有退回模式。

## 4. Harness Engineering 的借鉴边界与计划对应

ShenBi 已具有模型循环、工具、上下文、权限、持久状态、委派、观测和反馈等 Harness 组成。以下是对原始资料与当前源码的比较判断，不表示某篇文章要求 ShenBi 采用特定框架。

| 可借鉴原则 | ShenBi 已有基础 | 本轮具体落点 | 原计划对应与边界 |
| --- | --- | --- | --- |
| 短入口指向可维护的权威知识；从真实错误修正文档 | 分域 Description、Skills 按需 references、Schema 生成引用 | N01 知识纠错、N02 当前说明一致 | R02/R03；不扩大全局提示词，不复制第二套合同 |
| 在责任边界约束关键不变量，内部保留实现自由 | 权限/CAS/取消、原生业务语义、共享 Guard | N03 在治理组合内明确完整/部分语义 | R01/R03/R06；不把业务完整性变成所有 Agent 写入的门禁 |
| 长任务靠可理解的成果和交接继续 | 持久结果、普通 MD、R10 会话恢复、三类协调 | N04 把已有预算与结果讲清；N05 展示现成诊断 | R12/R06/R10；不恢复强制计划绑定、自动机器进度投影、账本结束门禁或强制续轮，不新建后台 worker |
| 评估实际环境结果，并区分能力探索与回归 | 必要原生验收、真实父子小修、分层测试 | N03 小反例、N06 下一真实小交付、N07 按需计量 | R05/R09；不以模型自述、零问题或单测数替代业务，不重新跑旧 20 格 |

OpenAI 的 [Harness engineering](https://openai.com/index/harness-engineering/)（2026-02-11）强调可检索的仓库知识、可机械维护的边界与持续清理。对当前 ShenBi，最直接的收益是纠正知识真源和维护入口，而非继续堆叠说明与规则。

Anthropic 的 [Effective harnesses for long-running agents](https://www.anthropic.com/research/effective-harnesses-for-long-running-agents)（2025-11-26）讨论跨上下文工作的交接和增量成果。这里借鉴可理解的进展与恢复信息，沿用已有普通 MD/结果/恢复机制，不照搬其特定角色和文件布局。

Anthropic 的 [Demystifying evals for AI agents](https://www.anthropic.com/research/demystifying-evals-for-ai-agents)（2026-01-09）区分运行记录、真实结果与不同评估方式，也提醒僵硬评分会误导。对应本方案：真实失败驱动必要反例、允许多种正确实现、如实记录辅助与自主完成，避免用固定步骤数量评价开发质量。

## 5. 哪些能力仍没有充分验证

“覆盖不足”不自动等于“缺陷”或“必须补齐”。历史 20 格、必要 A01–A07、R10/R11 和源码测试分别回答不同问题，不能相加为通过率，也不能互相补绿。

| 未充分验证的内容 | 当前已有证据边界 | 何时值得补 |
| --- | --- | --- |
| 复杂治理/流程应用从零自主交付 | 原生机制、有限 CRUD/父子小修和辅助宏保存成立；不是完整复杂应用首次自主成功 | N06 下一实际开发单元；一次做小且有用的交付 |
| 三类代理在复杂工作中的协作收益 | 角色/权限/接线和有限真实交付成立；没有同质量、同输入的全面成本比较 | 先满足真实质量，再利用自然可比样本分析，不为测收益扩大并发/模型试验 |
| 文件问题工具覆盖所有类型的真实修复 | 版本分页与宿主机制有证据；未证明每种文件均经模型完整修复 | 实际任务涉及该类型时用当前报告辅助；另核保存/运行，不做全类型乘法矩阵 |
| 治理部分明细、完整质量任务链 | 原语、正常组合和分层失败保护已验；不等于所有组合均现场贯通 | N03 是明确窄风险；质量 JobRun 到下游的整链仅实际应用需要时补 |
| 审批所有模式、人员策略、退回组合 | 共享构造及有限原生终态已验；真实 Agent 宏保存为辅助结果 | 只补实际使用的分支；N08 不是重新验宏构造或重开 R11 |
| 长时断网、长期压力、多设备恢复 | R10 短链和限定互斥已验；未覆盖全部网络组合 | 发生对应需求/自然失败才扩；不设断网累计上限 |
| 旧 Trace pending/500 根因、真实浏览器容量 | 5000 条 fixture 导出与服务端/镜像定向回归已通过；旧失败原因未知 | 自然再现时保留原请求/会话，先只读定位；不制造写入或重放业务来补证 |
| 当前优化的总成本收益、正式外部发行 | 固定调用数、本地构建和源码可用性不等于真实时延收益或外部包可用 | N07 随任务测量；正式发行时才验证指定包版本/目标客户端 |

另外，Guard 对过大/非 JSON 结果可能无法形成可靠重复身份，当前保守记为不可比较。这只是代码可见的观测限制，未确认真实工具连续触发导致空跑；先借 N05 如实显示未知，拿到自然样例后再考虑复用该工具的版本/hash，不先加语义分类器、摘要模型或新硬上限。

## 6. 若批准后的推进与验收方法

1. **知识与当前说明：N01、N02。** 整理唯一来源和生成链，删除错误要求；静态/生成检查及相关已有行为证据足够，不运行模型。
2. **窄风险与交接：N03 定向验证、N04。** N03 先得到明确合同和原生反例，N04 用固定结果/实际配置覆盖两套接线；有因果证据再改对应责任层。两项可独立推进。
3. **可用性与自然任务：按需 N05、N06。** 展示已有诊断，再用下一件实际需求核是否帮助交付。N07/N08 由证据或业务需求触发，不随批次自动扩范围。

每项开始前写清要证明的行为、输入和业务结果。实现允许不同正确形态，复用已通过的前置与共享证据；相同机制不在每个引擎/角色/业务上重复验证。改代码才选择相关回归；构建、导出检查和测试不得并行清理同一产物。无需为可逆文案变更新建测试。

实际交付仍核真实保存身份/正文与非空结果或明确终态；合法空结果、对象内 null、合理的预建环境可接受，但不能用它们替代任务要求的结果。问题列表只作辅助诊断；必要的版本分页合同继续保留。

模型验收只安排一次有明确目的的初始尝试；失败先按平台、知识、生成工件、缺失业务上下文、环境或验收设计分类。**没有代码/输入/环境变化或新原因，不原样重试。** 明确通用缺陷先做确定性反例，修正后再定向复验；根因未知就保留原始记录并列出待讨论决定。需要观察预算时按任务约定并由 UI 正常停止，不把评测预算写成产品强制次数或断网限额。

N03 优先使用已有隔离测试资源。实施期间用户另明确授权 `http://localhost:5173/?id=TestOnt01` 为可任意修改、包括破坏性测试的项目；需要现场验证时使用该项目，授权不要求扩大验收范围。历史 unknown 操作先核原回执，不通过无目的重放创建/提交补证。

本轮不安排：重新跑旧 20 格、恢复测试中心/强制计划绑定/自动机器进度投影/账本结束门禁、全局加校验、统一替换 Max/Mini、仅因文件大而拆代码、提高并发、扩展 writer pilot、添加累计断网截止或后台 worker。现有可选 TodoWrite 与持久任务记录保留。根 null 原生政策有对象容器表达方式，不作为新引擎改造任务；应用内 Bubble 与历史业务样例继续归各自范围。

本方案的实施范围以用户后续选择为准：已批准 N01/N02/N04，N03 先验证再按已确认问题修复；N05–N08 不自动进入本批。
