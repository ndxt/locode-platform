# 原生文件问题读取与四类子代理的增量复核

所属领域：shenbi。范围：新增文件问题读取对原方案的影响，四类通用子代理的职责及工具边界。
状态：分析与评审补充；尚未实施代码优化。日期：2026-10-24。
代码核验：`4667939f1` 工作区；新增能力来自 `80e3f858a`、`4667939f1`。原方案基线与历史验收范围不变。
相关方案：[改进建议](README.md)；领域合同：[AI 按路径读取文件问题](../../../frontend/Description/contracts.md#ai-按路径读取文件问题)。

## 结论

新增能力补强了“读取诊断 → 定向修改 → 重新读取”的反馈链路，现有方案不需要推倒重来。R02/R05/R06/R08/R09/R10 需要按新能力调整落地方式；R01 的待办同步正确性、R03 的业务组合配方、R04 的组织上下文/字典工具及 R11 的宏构造复用仍有独立价值。R07 保留可取消的持续网络重连，不新增累计上限。

四类角色可以继续保留。优先优化实际工具可达性、证据交付和父子协作，而非增加角色、扩大并发或默认让每个任务都经过四类代理。

## 1. 新增的能力究竟是什么

Bridge RuntimeTool `mcp__locode_file__problems` 按当前项目真实路径解析文件身份，读取编辑器原生报告。支持 page/mobile/api/flow/db/ontology 六个 fileType；页面、API、流程、表结构读 Console 报告，本体读原生“校验与发布”。

目标未打开时会打开普通固定标签，必要时激活；不要求展开控制台。它读取当前工作副本，包含尚未保存的相关修改，不是仅检查磁盘/后台已保存正文。它不保存、修改正文或发布，但有打开/切换标签的 UI 副作用。

报告有 ready/checking/incomplete/failed/stale 状态；分页必须沿同一个 reportVersion 读完 hasMore/nextOffset。ready 表示原生报告就绪，complete 表示本次响应到达末页；只有同一 reportVersion 的全部页均已消费，才算完整取得问题列表，仍要检查 issues。不能仅凭跳读末页得到 complete 判为完整；零问题也不证明保存、发布、审批或数据治理业务已经通过。reportVersion 是报告读取身份，不是 VFS/CAS 写令牌。

最新统一校验是 **advisory**：问题用于提醒，不阻断保存/发布。方案中的规则正确性、质量验收不能被改造成额外产品写入门禁，也不应恢复已删除的独立 API/Flow validator。

实现入口：[locodeFileProblemsTools.ts](../../../../locode-www/vendor/claude-lib/packages/locode-bridge/src/locodeFileProblemsTools.ts) 5、28–60、69–91；[file-problems.ts](../../../../locode-www/packages/editor-ui/src/diagnostics/file-problems.ts) 9–11、88–140、298；[useFileProblemsReader.ts](../../../../locode-www/packages/editor-ui/src/hooks/useFileProblemsReader.ts) 81–149；[报告协议](../../../../locode-www/packages/editor-plugins/api/src/file-problems.ts)。

这属于浏览器 Bridge 宿主能力。外部 stdio 没有同步注册该工具，不能推断外部 CLI 已能读取浏览器未保存工作副本。

## 2. 对原计划的对应影响

| 原计划  | 新能力带来的变化                                                      | 本轮建议                                                                   |
| ------- | --------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| R01     | 报告不能证明增量待办集合可用于全量缺席关闭                            | 保持原正确性修复与业务反例优先级                                           |
| R02     | 页面/API/流程已有统一规则和原生反馈通道                               | 在唯一规则源修错误、示例和文案；避免重复校验器，保留 advisory 合同         |
| R03/R04 | 能读文件问题不等于会组合治理作业，也不提供任职/模块/字典写能力        | 保留场景配方与原生工具闭环                                                 |
| R05     | 原生报告可作为结构/编辑器层证据                                       | 增加父/子代理、Max/Mini、分页/取消/工作副本场景；不替代真实业务终态        |
| R06     | 出现可复验的“仅报告技术版本变化被算成新观察”场景                      | 优先加入报告语义与无进展的联合正反例；保留有效分页、真实问题变化           |
| R07     | 没有替代或新增关系                                                    | 保留可取消的持续网络重连                                                   |
| R08     | 专用 API/Page writer 尚未自动得到新工具，且草稿可能还没集成到宿主文件 | 父代理集成后读原生报告，再按问题位置反馈；不要直接放开 writer 任意文件工具 |
| R09     | 可按目标直接读取问题，减少全量资料扫描                                | 提供最小目标/报告上下文，按需读完；不全量注入所有文件报告                  |
| R10     | 暴露了 scope 包装与工具策略的一致性缺口                               | 优先处理工具接线/合同回归；原大型编排文件拆分仍后置，不整项提前            |
| R11     | 原生诊断可指出部分图问题，不能保证正确构造全部宏                      | 保留共用宏构造能力；以最新统一报告合同实施                                 |

原方案的排序仍是评审候选。本表不批准实施；建议优先纳入 R10 的接线部分与 R05/R06 的针对性回归，不把整套代码拆分提前。

## 3. 四类通用子代理的实际区别

四类 UI 配置项是 explore/review/test/writer。它们共用引擎、协调器和领域工具体系，默认模型都继承父代理，也可按角色配置模型；不是四套独立引擎或自动选择四款模型。实际内置注册表还含 plan/general-purpose。

| UI 角色      | 当前职责                                 | 默认工具与硬权限                                             | 默认轮数配置 | 适当交付内容                                                |
| ------------ | ---------------------------------------- | ------------------------------------------------------------ | ------------ | ----------------------------------------------------------- |
| 搜索 explore | 找文件、定位实现/事实                    | 只读；Read/Glob/Grep                                         | 8            | 文件/身份、相关内容、证据位置与下一入口；不是默认互联网搜索 |
| 审查 review  | 检查委托范围内的缺陷/风险                | 只读；Read/Glob/Grep/LSP                                     | 8            | 按优先级列缺陷、位置和触发条件；区分确定问题与待确认项      |
| 测试 test    | 读测试配置、分析给定失败、给出可运行命令 | 只读；无固定白名单，仍受工具 effects/权限过滤                | 12           | 实际执行、仅分析和未执行分别报告；附工具回执或缺失条件      |
| 实现 writer  | 在委托范围内实施修改                     | 必须 write 和明确非空 write_scopes；仍受 CAS/权限/写冲突约束 | 16           | 改动文件、实际保存状态、诊断和验证证据、未完成项            |

轮数是默认配置，可被派发参数覆盖，不是完成保证。通用结果主要是摘要及文件/指标，不能仅凭“子代理完成”认定审查或测试成立。父代理负责集成和独立核验。

浏览器没有通用 shell/pnpm/JUnit/Playwright runner；测试角色仅在真实暴露的允许测试工具存在时才能执行。业务 Gateway 运行属于可能写外部数据的能力，被只读过滤，不能为让测试角色“能测”就直接放开。产品说明宜明确“测试分析”的现状，将真实测试执行工具和授权作为独立能力。

角色定义：[builtInAgents.ts](../../../../locode-www/vendor/claude-lib/packages/core/src/providers/builtInAgents.ts) 15–66；UI 配置：[AgentSquadDetails.tsx](../../../../locode-www/vendor/claude-lib/packages/web-ui/src/chat/AgentSquadDetails.tsx) 13、183；模型与硬权限：[QueryEngine.ts](../../../../locode-www/vendor/claude-lib/packages/core/src/vendor/claude-code-core/QueryEngine.ts) 1462–1536；测试工具边界：[createToolPool.ts](../../../../locode-www/vendor/claude-lib/packages/core/src/tools/createToolPool.ts)、[locodeCapabilityMetadata.ts](../../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/locodeCapabilityMetadata.ts) 97–110。

## 4. 应优先优化的具体问题

### 4.1 子代理发现工具与执行工具是两道边界

搜索/审查的固定白名单不含新问题工具，也不含 Skill/ReadSkillResource。默认审查不能仅靠 LSP 读到低代码原生问题；当前 Browser LSP 也不是 Page/API/Flow/DB 原生规则。应优先给审查提供受控的原生诊断和必要领域合同读取；搜索角色仍可保持轻量，必要时由父代理提供已取得的问题摘要。

更深一层：[createScopedWorkspaceAdapter](../../../../locode-www/vendor/claude-lib/packages/core/src/runtime/scopedWorkspace.ts) 94–137 只返回标准 WorkspaceAdapter，丢失 Locode 的 fileIdForPath/toProjectRelativePath。问题工具 69–76 检查这两个能力，因此即使 test/writer 的工具集合允许新工具，执行仍会报 `FILE_PROBLEMS_UNAVAILABLE`。

使用真实 scoped adapter 与真实问题工具的纯内存反例已确认：原 workspace 能调用原生 reader；包装后同调用报上述错误，reader 未再次执行。Max 的 childContainer（QueryEngine 1566–1590）与 Mini 的 childState/services（[runtime.ts](../../../../locode-www/packages/agent-pi/src/runtime.ts) 2425–2447、2753–2758）均使用该包装，尚未发现重新注入扩展方法。此为部件级反例，不是完整真实模型子会话验收。

修复应复用 service/adapter 的能力合同，维持 scoped 写保护；不能简单复制整个原 workspace 对象而把原写方法一并透传。core 保持通用，不为某个业务表/角色设置分支。

### 4.2 报告读取受共用 UI 导航约束

宿主读取串行，reportVersion 包含 navigationVersion。用户切换文件、其他代理导航可能使旧分页 stale 或取消本批队列。并发执行不等于能同时稳定控制同一活动标签。

建议父代理集中读完目标报告，将文件/内容身份、报告状态及完整问题分派给子代理；修复集成后父代理读取新报告。不默认让四类子代理同时逐页打开各文件。后续若允许子代理直接读取，需覆盖并发与用户导航正反例，而非新增旁路缓存或后台报告副本。

### 4.3 R06 的具体反例：仅导航变化不应证明任务进展

本轮用真实 pageFileProblems 输出和真实 ToolLoopGuard 做 30 次纯内存探针，保持文件、问题、内容和 report.revision 不变：

| 情形                          | 观察结果                                                       |
| ----------------------------- | -------------------------------------------------------------- |
| 报告完全稳定                  | 实际读 5 次后退避，第 13 次循环机会诊断，第 25 次 task_stalled |
| 仅 navigationVersion 每次变化 | 实际读 30 次，未触发诊断                                       |

原因是 reportVersion 含导航身份，Guard 未对该工具做专门语义投影，变化被当成新观察。此探针证明比较边界，不能据此断言真实用户现场必然发生循环。

应保留 reportVersion 的分页一致性用途，在进展判断副本中比较目标、实质问题与报告状态；不能将技术版本变化独自作为进展，也不能全局删掉所有同名版本字段。非空分页、首次有效诊断、真实内容/问题变化仍应有正例保护。未确认完整的空报告不能算任务通过。

依据：[pageFileProblems](../../../../locode-www/packages/editor-ui/src/diagnostics/file-problems.ts) 88–140；[ToolLoopGuard](../../../../locode-www/vendor/claude-lib/packages/core/src/runtime/toolLoopGuard.ts) 132–218。

### 4.4 双引擎工具策略与结果合同

静态核对还发现：Browser provider 读取自定义 agent 的 disallowedTools，Max 的 [queryHelpers.ts](../../../../locode-www/vendor/claude-lib/packages/core/src/vendor/claude-code-core/queryHelpers.ts) 83–88 执行 deny list；Mini 当前仅将 allowlist 放入 childState 并过滤，未发现 disallowedTools 执行。只读 access 仍阻止写工具，不能夸大为任意写入。应归入 R10 的双引擎策略回归，再根据反例修复。

四角色应有不同但简短的结果约定，沿用现有 result/trace：搜索交事实，审查交缺陷，测试交实际执行证据，实现交改动与保存/验证事实。不要额外建立复杂状态机。角色模型/预算优化应在同任务同质量比较后决定，不默认扩大轮数或并发。

专用 locode-api-writer/locode-page-writer 是 typed work order 代理，不等于通用 writer；工具白名单限于 Skill 与各自 context/read_target/submit/validate/diff。新问题工具没有自动开放，草稿也未必已落到宿主工作副本。父代理集成后读报告的模式更符合现有边界。

## 5. 本轮验证范围与建议协作方式

实际运行 Bridge 单文件测试：在 `vendor/claude-lib/packages/locode-bridge` 执行 `node --import tsx --test test/locodeFileProblemsTools.test.ts`，5/5 通过。另运行上述真实部件 scoped workspace 与 Guard 内存探针。未调用真实模型、业务 API、数据库或浏览器，未修改引擎/Skills，不推断运行服务已加载最新提交。

建议流程是父代理确定范围并读取必要报告；搜索定位缺失来源，实现处理明确范围；审查独立看变更与问题，测试按实际能力执行或给出缺失条件；父代理汇总、集成并核原生结果。只在至少两个独立工作单元确有收益时并行，不是每个任务固定跑四个角色，也不把结构报告当最终业务验收。
