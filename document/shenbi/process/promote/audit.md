# ShenBi 复核依据与覆盖边界

所属领域：shenbi。状态：2026-10-24 静态审计与定向测试结果；未做真实模型/业务验收。
代码基线：`15bfc1873a3c7e3a0b2f9f4a7c9919982ccc152b` 工作区。下列代码行号按该工作区读取，文档修正前的位置另标“原文”。方案见 [排序与实施建议](README.md)。

## 检查方法

从 `document/README.md` 与所属模块 README 进入，核对 `document/shenbi`、Skills、vendor、agent-runtime/agent-pi、workflow 编辑器及相关 Java 服务/测试。重点沿“原生能力 → 工具注册 → Skill 入口和 references → 场景测试”追踪，使用 `rg` 检索并读取命中文件。没有从测试目录存在、工具描述存在或历史“已完成”字样推断真实交付。

检索缺失表示本轮在上述范围未发现正式实现/场景，不是对任意动态插件或未来部署的绝对断言。以下标记区分：**已具备**（源码/合同明确）、**部分**（仍有断层）、**待验证风险**（静态推导）、**未实测**（本轮没有执行）。原生测试的存在性与本次实际运行分开列示。

开始时已有用户修改的 `confirmation.md`、`application.yaml` 及两个未跟踪文件，本轮均未编辑。文档不放生产资源副本，不成为 Agent 固定运行依赖。

## 架构与代码所有者

当前完整结构见 [架构](../../Description/architecture.md)。以下表列源码真源，路径均从仓库根理解。

| 部分                  | 代码依据与行号                                                                                                                                                                                                                                                | 结论                                                                                                                   |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| 中立协议真源          | [core/runtime/types.ts](../../../../locode-www/vendor/claude-lib/packages/core/src/runtime/types.ts)，147、157                                                                                                                                                | `AgentRuntime/AgentSession` 定义位于 vendor core                                                                       |
| 中立 facade/能力/注册 | [agent-runtime/index.ts](../../../../locode-www/packages/agent-runtime/src/index.ts)，2–109、123–180                                                                                                                                                          | 重导出类型并维护 Max/Mini descriptor、capability 与 lazy registration                                                  |
| Max 装配与循环        | [ClaudeCodeRuntime.ts](../../../../locode-www/vendor/claude-lib/packages/core/src/runtime/ClaudeCodeRuntime.ts)、[QueryEngine.ts](../../../../locode-www/vendor/claude-lib/packages/core/src/vendor/claude-code-core/QueryEngine.ts)，后者 668–704 接入 Guard | Runtime 工厂/会话和真正模型循环应分别说明                                                                              |
| Mini 循环与复用       | [Pi runtime.ts](../../../../locode-www/packages/agent-pi/src/runtime.ts)，258、1325–1360、2274、3005；[agentHarness.ts](../../../../locode-www/packages/agent-pi/src/upstream/agentHarness.ts)                                                                | 独立 Pi 循环，复用 core 通用机制；去除一般外部 MCP adapter                                                             |
| 实际宿主              | [runtimeHost.ts](../../../../locode-www/vendor/claude-lib/packages/locode-bridge/src/runtimeHost.ts)，456；[插件入口](../../../../locode-www/packages/editor-plugins/agent/src/index.ts)                                                                      | bridge 是装配与实际面板实现；插件包主要重导出                                                                          |
| 领域工具              | [toolDefinitions.ts](../../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/toolDefinitions.ts)、[runtimeTools.ts](../../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/runtimeTools.ts)，133、138                                      | Browser 与 stdio 共用领域定义/服务，不等于同一 transport                                                               |
| Mini 通用子代理       | [runtime.ts](../../../../locode-www/packages/agent-pi/src/runtime.ts)，763、770、2274–2358、3005                                                                                                                                                              | 后台协调、完成屏障、单层和写范围实现已经存在                                                                           |
| 子代理默认开关        | [LocodeAgentPanel.tsx](../../../../locode-www/vendor/claude-lib/packages/locode-bridge/src/LocodeAgentPanel.tsx)，387、700；runtimeHost 456                                                                                                                   | 编辑器默认 false；开启后 auto、并发 3、排队 8、根最多 12、深度 1、每个执行预算 10 分钟；许可等待暂停预算，另受租约限制 |
| Mini 子代理测试存在性 | [runtime.test.ts](../../../../locode-www/packages/agent-pi/test/runtime.test.ts)，3175、3551、3897、4137、4249、4591、4973                                                                                                                                    | 覆盖通用调用/持久化/取消/状态隔离/屏障/CAS/角色权限；本轮未重跑整文件                                                  |
| Mini 预算差异         | [README](../../../../locode-www/packages/agent-pi/README.md)、[execution-budget-contract.test.ts](../../../../locode-www/packages/agent-pi/test/execution-budget-contract.test.ts)，119                                                                       | 对不支持且已定义的 per-send 策略明确拒绝，不能套用 Max 字段                                                            |

ToolSearch 的 8 是默认每次发现的匹配数量，可配置，不是 Mini 每次 send 的激活总额；[共享工具](../../../../locode-www/vendor/claude-lib/packages/core/src/tools/toolSearch.ts) 40、62 限制本次结果，Pi runtime 2876–2877 累加集合、625 在新 send 清理。本轮同时纠正此项旧说明。Max 的 `stopOnOutputTokenLimit` 指遇供应商输出上限则停，不代表任意 token/费用预算；上述 per-send 策略不会在普通发送中自动配置。

文档原有“Mini 不支持普通多 Agent”的说法，以及“agent-runtime 定义所有协议”的定位不准确，本轮已修正。Max/Mini 的“双循环 + 共享机制”可以保留；暂无证据说明移除其中一套或重建中立内核能提高真实业务效率。

## DDE 治理与集成能力

### 已进入 Skills 的原语

[locode-api 节点索引](../../../../locode-www/skills/locode-api/references/nodes/index.md) 已含 schema-inspect、sql-analyze、check、define-data、map、stat、sql-write、循环、notice。schema-inspect [生成合同](../../../../locode-www/skills/locode-api/references/nodes/gateway-data-hub/schema-inspect.md) 26–28 已包含 `requiredCatalogs/flattenDetails/maxFlatDetails`，check 的 [用法](../../../../locode-www/skills/locode-api/references/usage/gateway-data-proc/check.md) 13–23 包含运行时规则；stat profile、JobRun 相关原语也可发现。

但 [Skill 路由](../../../../locode-www/skills/locode-api/SKILL.md) 37–57、[authoring workflow](../../../../locode-www/skills/locode-api/references/api-authoring-workflow.md) 48 起及 [recipes 索引](../../../../locode-www/skills/locode-api/references/recipes/index.md) 尚无相应治理组合入口。全 Skills 检索治理夹具名、`quality-job/lineage-query/full-table-sync/watermark-increment` 未发现组合配方。不能用原语合同完整推导 Agent 已会组合。

### 15 份 governance 执行图的知识分组

唯一输入在 [governance/flows](../../../../locode-platform-core/src/test/resources/dde/governance/flows)，本轮只读取，未执行。

| 分组            | 文件                                                                                                     | 需要保留的语义                                                                                |
| --------------- | -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| 元数据治理（7） | metadata-scan-issues、metadata-sync-table/column/index/relation、metadata-snapshot、metadata-retire-diff | 扫描完整性与可见性；catalog/schema/object 身份；稳定 scanRunId、快照/hash；不完整来源不得退休 |
| SQL 血缘（4）   | lineage-collect-sql、lineage-collect-sql-normalized、lineage-query-upstream、impact-analyze-downstream   | 表级可证明边、UNKNOWN/warnings、稳定边 ID、摘要限额；MySQL 8 递归去环/深度/行数/timeout       |
| 质量作业（4）   | quality-job-large-baseline、quality-job-bounded、quality-report-merge、quality-abort-gate                | 页批、明细/报告分离、零失败规则、跨页累计、results:error 强失败                               |

这些是后端 `type/callParams` 执行图，不能原样当成编辑器 `kind/config` 的 `.api.json`。全量/水位/DDL 同步另在 [integration/flows](../../../../locode-platform-core/src/test/resources/dde/integration/flows) 的 full-table-sync、watermark-increment、ddl-sync；不能以 governance 的审查范围代表全部数据集成。

API writer 的 [compileReferences](../../../../locode-www/vendor/claude-lib/packages/locode-bridge/src/locodeApiRuntimeTools.ts) 654–679 按 `workOrder.nodeKinds` 选择原语参考，未发现治理场景 recipe 的输入路径。父代理先选错组合时，子代理仅拿到正确算子合同仍可能生成错误业务图。

### 原生测试存在性与边界

下列类位于 [core DDE 测试](../../../../locode-platform-core/src/test/java/net/locode/platform/dde)，本轮未重跑。

| 测试类                                                         | 检查到的覆盖                                                                      |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Stage34CompositionIntegrationTest                              | 86/202/260/296/320：组合、重跑、截断、部分扫描、完整扫描退休；446–448 通知为 stub |
| Stage34MetadataBoundaryIntegrationTest                         | 58/82/110/125：跨 catalog、最小权限、规模/分片                                    |
| Stage34LineageCompositionIntegrationTest                       | 60/93/137：稳定表级边、摘要限额、循环                                             |
| Stage34LineageQueryIntegrationTest                             | 62/98/108/127/157：方向/深度/去环/limit、绑定、规模/并发                          |
| Stage34QualityCompositionIntegrationTest                       | 74/124/141/171/215：报告/error gate、有界资源、全页及重跑、并发；381 通知为 stub  |
| SchemaInspectOperationContractTest / SummaryGateExpressionTest | 分别有 13 个 mock 合同例、6 个纯表达式例；不证明 Agent 组合质量                   |

Stage34 类带 `middle-platform` tag，core 默认排除；根 pom 默认 `skipTests=true`。未来测试必须显式 `-DskipTests=false`，专库测试另按根 AGENTS 使用 `-Pmiddle-platform-tests` 和确认的隔离数据源。测试类存在、跳测打包、通知 stub 均不算本轮业务通过。

## 工作流能力与风险

### 待办同步：待验证的高优先级风险

测试资源包括 [todo-sync-demo.json](../../../../locode-platform-core/src/test/resources/workflow/business-integration/flows/todo-sync-demo.json)、同目录 flow-info-sync-demo、flow-opt-log-demo、submit-approve-demo，以及 [业务表 SQL](../../../../locode-platform-core/src/test/resources/workflow/business-integration/sql/workflow-biz-tables.sql)。

todo-sync-demo 的第 6 行使用 `lastUpdateNode(timeSpan)`；第 7 行仅给返回行赋当前批次；第 8 行关闭同流程活动且不同批次的所有本地行。但 [FlowRuntimeQueryServiceImpl](../../../../locode-platform-core/src/main/java/net/locode/platform/workflow/service/impl/FlowRuntimeQueryServiceImpl.java) 106–108 与 [NodeInstanceDao](../../../../locode-platform-core/src/main/java/net/locode/platform/workflow/dao/NodeInstanceDao.java) 139–153 明确按更新时间过滤，并非全量活动快照。

最小反例：平台 A 仍为 N，上次更新在一小时前；本地批次 B0；本轮窗口 30m、批次 B1。A 不出现在返回集合中，随后本地 A 被置 F，而平台 A 仍有效。此结论来自查询和 SQL 的静态组合推导，本轮未连接数据库重现。

[TodoSyncFlowDemoTest](../../../../locode-platform-core/src/test/java/net/locode/platform/dde/engine/bizopt/workflow/TodoSyncFlowDemoTest.java) 49 使用 Mockito 代替平台查询；136 的 `staleActiveRowOutsideInputIsClosed` 对缺席旧行直接期待关闭，未证明平台已关闭，也未覆盖上述反例。已有重跑测试不能弥补查询集合语义缺失。

Skill 当前只描述 [view-flow 参数](../../../../locode-www/skills/locode-api/references/nodes/gateway-workflow/view-flow.md) 14、[create-flow workTeam](../../../../locode-www/skills/locode-api/references/nodes/gateway-workflow/create-flow.md) 21 与 [submit-flow workTeam](../../../../locode-www/skills/locode-api/references/nodes/gateway-workflow/submit-flow.md) 27。未发现待办同步、业务档、流水及 `SYNC_BATCH` 的组合配方。应先校正示例，再进入技能。

### 指派与组织字典：原则已有，工具闭环不足

| 层级         | 路径与行号                                                                                                                                                                                                                                                                                                                                                                                                                                                           | 事实                                                                                          |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Skill 原则   | [locode-flow/SKILL.md](../../../../locode-www/skills/locode-flow/SKILL.md)，25–30；[approval-flow-patterns.md](../../../../locode-www/skills/locode-flow/references/approval-flow-patterns.md)，32–57                                                                                                                                                                                                                                                                | XZ/GW 优先；真实编码+机构；RO 只用于明确的系统权限角色规则；不替换成管理员                    |
| 实例角色     | [FlowAssigneeResolverImpl](../../../../locode-platform-core/src/main/java/net/locode/platform/workflow/service/impl/FlowAssigneeResolverImpl.java)，158；[CreateFlowOperation](../../../../locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/workflow/CreateFlowOperation.java)，150；[FlowExecutionServiceImpl](../../../../locode-platform-core/src/main/java/net/locode/platform/workflow/service/impl/FlowExecutionServiceImpl.java)，201 | BJ/flowRoleUsers 可用，创建 workTeam 映射并保存实例参与者；Skill 尚缺集中的 BJ/XZ/GW 选择指引 |
| 原生类型     | [FlowDefinitionMetadataServiceImpl](../../../../locode-platform-core/src/main/java/net/locode/platform/workflow/service/impl/FlowDefinitionMetadataServiceImpl.java)，48、72                                                                                                                                                                                                                                                                                         | GW/XZ/BJ/RO/EN/SF 与岗位/职务目录可读                                                         |
| 多机构边界   | FlowAssigneeResolverImpl，183；[FlowAssigneeDepartmentTest](../../../../locode-platform-core/src/test/java/net/locode/platform/workflow/service/impl/FlowAssigneeDepartmentTest.java)，39、114、187                                                                                                                                                                                                                                                                  | 普通分配有取首机构行为；测试说明明确机构/真实编码/不回退常量的重要性，本轮未执行              |
| 编辑器已可用 | [flow-host-adapter.ts](../../../../locode-www/packages/editor-plugins/workflow/src/flow-host-adapter.ts)，8–21；[flow-module-resources.ts](../../../../locode-www/apps/locode-shell/src/locode/flow-module-resources.ts)，200、207、288、298                                                                                                                                                                                                                         | 模块上下文、角色类型、模块变量和办件角色已有 host 能力                                        |
| Agent 缺入口 | [toolDefinitions.ts](../../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/toolDefinitions.ts)，72–76；[contextProjection.ts](../../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/contextProjection.ts)，62                                                                                                                                                                                                                                  | flow 当前为实例列表、图、审批核验、日志、布局；公开上下文无完整模块变量/角色/任职关系         |
| RT/ST 目录   | [TenantManagerImpl](../../../../locode-platform-core/src/main/java/net/locode/platform/system/service/impl/TenantManagerImpl.java)，145、164、168                                                                                                                                                                                                                                                                                                                    | 正常租户职务/岗位是 F 固定目录                                                                |
| 通用写入拒绝 | [databaseService.ts](../../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/databaseService.ts)，519–523                                                                                                                                                                                                                                                                                                                                                   | dictionary update 只接受 D，因此不能宣称已有工具已能设置正常 RT/ST                            |

模块 ID 可写入流程文件不等于原生模块资源已配置。字典有职务项不等于某用户在机构具有此职务，不能借新增业务字典绕过实际组织合同。

### 审批宏：实现、Skill 与旧文档冲突

[flow-approve-macro.ts](../../../../locode-www/packages/editor-plugins/workflow/src/flow-approve-macro.ts) 7–11、169–184：S/O/W 展开为 `G → C → branch`，L/F 为 `C → branch`，C 只有一条无条件出口。[宏测试](../../../../locode-www/packages/editor-plugins/workflow/src/flow-approve-macro.test.ts) 53、85 有对应断言；本轮仅查阅。

[approval-flow-patterns.md](../../../../locode-www/skills/locode-flow/references/approval-flow-patterns.md) 110–119 与代码一致，要求下游 branch 使用 `_approveResult_<nodeCode>`。[FlowExecutionServiceImpl](../../../../locode-platform-core/src/main/java/net/locode/platform/workflow/service/impl/FlowExecutionServiceImpl.java) 788、817、827 表明裸名用于内存收敛钩子，带节点码的结果才持久化。

但 [approval.md](../../../workflow/Description/approval.md) 14/17/94/239–256 仍写 C 直接双出口，302 仍说下游可用裸 `_approveResult/_approvals`；341 的“必须显式选拒绝策略”也应与宏构造器 84 默认 `end` 及面板行为共同核对，不能仅据字段默认推断产品交互。

宏构造器生产调用位于 [FlowCanvas.tsx](../../../../locode-www/packages/editor-plugins/workflow/src/flow/FlowCanvas.tsx) 1063；未发现 Agent 直接复用。当前应表述为“Skill 指导生成等价图”，不能写成 Agent 已调用同一构造器。[semantic-acceptance.md](../../../../locode-www/skills/locode-flow/references/semantic-acceptance.md) 31 还限定当前原生 verifier 范围，不能扩大到所有审批类型和退回策略。

### 流程示例与浅层校验

[approval-flow.flow.json](../../../../locode-www/skills/locode-flow/references/examples/approval-flow.flow.json) 5–12 无 moduleId，50–52 有未经当前上下文证明的 `initiatorUnit`、非法原生角色类别 `R`、固定 `attendance-approver`；94/135/176 有 `hasRole(...)`。本轮未在原生流程表达式中找到相应函数，标为未验证示例，不能直接宣称可运行。

[flow-document-schema.md](../../../../locode-www/skills/locode-flow/references/flow-document-schema.md) 62/153 有相同旧表达式/角色询问方式；[validate-flow-json.mjs](../../../../locode-www/skills/locode-flow/scripts/validate-flow-json.mjs) 211–225 只检查 roleType/字段存在，未核原生类别、真实编码与表达式语义。这解释了“Skill 校验通过”为什么仍可能带着错误示例。

## 精简 API 与专门场景

[locode-api/SKILL.md](../../../../locode-www/skills/locode-api/SKILL.md) 16–29 与 [authoring workflow](../../../../locode-www/skills/locode-api/references/api-authoring-workflow.md) 29–32 已要求最少原生节点、不重复平台鉴权/通用校验/流程保护/事务，默认不生成 Script。不要将本次诉求当成从零新增的原则。

需补的是默认不自行搭通用幂等键/幂等表等非功能图及对应生成负例。保留业务状态条件、质量 check、完整扫描门、稳定同步键等领域必需行为；[job-submit](../../../../locode-www/skills/locode-api/references/nodes/gateway-data-hub/job-submit.md) 19 的 requestKey 是组件合同，不等同 Agent 额外设计幂等子系统。

发现的其他漂移：[job-context 用法](../../../../locode-www/skills/locode-api/references/usage/gateway-data-hub/job-context.md) 16 使用 `dataSync` 例子，而 [DDE governance 说明](../../../dde/Description/governance.md) 173 明确未注册该算子；schema-inspect [用法](../../../../locode-www/skills/locode-api/references/usage/gateway-data-hub/schema-inspect.md) 的基础输出缺增强字段示例。governance 文档 152 的旧数量与本轮四源检查数量不一致，应标历史分母或引用检查入口。

另有直接影响修错回路的冲突：[validate-api-json.mjs](../../../../locode-www/skills/locode-api/scripts/validate-api-json.mjs) 491 对 POST/PUT body 引用错误仍提示使用 upstream script node；[sql-query-base.md](../../../../locode-www/skills/locode-api/references/recipes/sql-query-base.md) 53–56 已要求优先原生 define-data/assignment。这种诊断与默认禁用 Script 的原则相矛盾，现有生成引用/内容检查没有检出，说明需要诊断语义回归。

工作流 API 和治理 API 宜先加入现有 recipes，避免顶层 Skill 膨胀和重复规则。是否拆独立 Skill 要由场景数量、发现准确性和上下文数据决定，不能只因“属于典型场景”就新增一套工具/引擎。

## 无效空跑：已有保护与剩余边界

[toolLoopGuard.ts](../../../../locode-www/vendor/claude-lib/packages/core/src/runtime/toolLoopGuard.ts) 为两引擎共用：

| 已有机制                                | 源码位置/范围                                           | 不能据此推断                                   |
| --------------------------------------- | ------------------------------------------------------- | ---------------------------------------------- |
| 同失败 3 次、同只读 5 次、冷却 30 秒    | 7–15、244、277；身份与窗口有界                          | 不等于每个工具最多调用固定次数                 |
| 无进展 12 次诊断，再 12 次 task_stalled | 79–118                                                  | 不等于目标已经完成，也不是用户暂停             |
| commit/diff 语义投影                    | 166、182；排除技术 revision/expiresAt/重复回执/空页偏移 | 不能全局删除业务中的同名 version/duration 字段 |
| 失败比较规范化                          | 232 等；仅去运行信封技术耗时                            | 不改变原工具回执、真实错误与参数               |
| 两循环共享接入                          | QueryEngine 668–704；Pi runtime 1325–1360               | 不证明真实模型的长期任务效率                   |

新成功读取会被当成新观察；超大或无法可靠规范化的结果也保守重置（203–218）。因此持续读取不相关新材料仍可能缺少有效目标推进。适合先补观测与失败分类，尚无证据支持新增庞大目标状态机或一刀切硬限制。

[modelNetworkRetry.ts](../../../../locode-www/vendor/claude-lib/packages/web/src/modelNetworkRetry.ts) 22、59 为 5 秒、10 秒、随后每次 20 秒的持续重试；47–53 限制已输出语义内容/终态、取消及不可重试错误，128–143 的等待响应取消。未设置累计等待上限是当前事实。2026-10-24 用户澄清后，将其认定为支持长任务的有意策略，R07 保留现状，不列为空跑缺陷；网络等待与模型/业务无进展分别统计。真实恢复/刷新/重连单 owner 和整轮成本仍受 [A09/A11](../../backlog.md) 覆盖限制，不能用本轮模拟测试关闭。

同日复查停止与展示路径：[RetryWaitNotice.tsx](../../../../locode-www/vendor/claude-lib/packages/web-ui/src/chat/RetryWaitNotice.tsx) 102 显示倒计时、次数和停止按钮；LocodeAgentPanel 3183 → ClaudeCodeSession 218 → modelTurn 224 → proxyModel 149 将取消传到原请求。已有 [model-network-retry.test.ts](../../../../locode-www/vendor/claude-lib/test/model-network-retry.test.ts) 30/86/145/178 覆盖间隔、立即取消不再请求、HTTP 错误分类和语义输出后不重放；[locode-network-retry-host.test.ts](../../../../locode-www/vendor/claude-lib/test/locode-network-retry-host.test.ts) 57 覆盖 Max/Mini 停止原请求。此补充为代码与测试存在性核对，未重跑测试或调用模型。

## 本轮实际验证

以下在当前本地依赖上运行，未构建或重启服务。命令均为只针对本轮问题的检查，未运行全仓测试；重复执行同脚本不累加分母。

| 工作目录          | 命令                                                                                                                                                                                    | 结果/意义                                                                                                          |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| locode-www        | `node packages/locode-skills/scripts/check-skills.mjs`                                                                                                                                  | 11 Skills、bundle 4.1.0，通过；目录与分发结构                                                                      |
| locode-www        | `node skills/locode/scripts/validate-skill-content.mjs skills`                                                                                                                          | 通过；技能内容规则                                                                                                 |
| locode-www        | `node scripts/check-locode-skill-contract-drift.mjs`                                                                                                                                    | page119/api100/flow32/mobile97，通过；生成引用与当前合同对齐                                                       |
| locode-www        | `node scripts/check-dde-operator-manifest.mjs`                                                                                                                                          | backend91+controls7/runtime98/gatewayContracts99/fixtures98/prompt98，通过；这些集合有职责差异，不要求数量完全相等 |
| locode-www        | `node --test packages/locode-skills/test/entry-resources.test.mjs packages/locode-skills/test/progressive-workflow.test.mjs packages/locode-skills/test/gateway-loop-guidance.test.mjs` | 18 项：17 通过、1 失败；失败保留                                                                                   |
| vendor/claude-lib | Windows `& ./node_modules/.bin/vitest.cmd run test/continuous-tool-loop.test.ts test/tool-failure-guard.test.ts --reporter=dot`                                                         | Max 两文件 49/49；模拟模型与 Guard 机制                                                                            |
| packages/agent-pi | `node --import tsx --test test/continuous-tool-loop.test.ts test/tool-failure-guard.test.ts`                                                                                            | Mini 两文件 12/12；同场景机制                                                                                      |

失败位置：[gateway-loop-guidance.test.mjs](../../../../locode-www/packages/locode-skills/test/gateway-loop-guidance.test.mjs) 79 起、84–97 的预期仍为 assignment 初始化新 `collected`；当前 [loop-end 用法](../../../../locode-www/skills/locode-api/references/usage/gateway-flow/loop-end.md) 19–47 已用 define-data 初始化并单独 append。静态阅读支持“测试预期落后”的判断；本轮未修测试，也不因此把该失败记为通过。

没有调用模型、连接测试/生产库、执行 Java 集成、DDL/DML、申请/审批、同步/发布或原未知操作。49/49、12/12 与 17/18 是不同测试分组，均不代表真实业务场景能力覆盖率，更不代表整轮成本收益。
