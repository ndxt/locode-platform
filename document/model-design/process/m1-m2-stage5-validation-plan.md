# M1/M2 阶段5流程业务集成验证方案

> 2026-09-10：基于用户建议，采用 [阶段5流程业务集成](../../dde/BestPractice/阶段5-流程业务集成/README.md) 作为可复现技术样例。商务厅案例继续保留为开发中参考，不依赖其 Oracle 或未经确认的工作流。

## 1. 可采用的材料与限制

四份 `flows/*.json` 是 DDE 编排模板，含参数占位符，不是四份完整 FlowInfo 审批定义。三表 DDL 和 README 明确粒度、映射、同步与日志追加语义。现有三个测试类在专用 MySQL test 库执行写入/查询；待办同步的流程查询服务为 mock，另外两个模板用 defineData 模拟流程输出。不能据此宣称真实审批引擎、登录授权或本体完整闭环已经验收。

三表为项目级业务集成资产，不是新增平台内置表。`biz_flow_info`/`biz_flow_task` 是流程状态投影；`biz_flow_opt_log` 是业务操作记录，不是原始请假/报销单据的替代。先用这三类语义验证本体能力，不强行虚构已确认的请假业务对象或生命周期。

## 2. 本体验证映射

| 本体语义候选 | 来源与身份 | 关键边界 |
| --- | --- | --- |
| 流程业务档 | biz_flow_info / FLOW_INST_ID | 一个流程实例一条投影，不把 INST_STATE 当原始业务单据状态 |
| 待办任务投影 | biz_flow_task / NODE_INST_ID | 多条待办归属流程业务档；NODE_STATE 是节点实例状态 |
| 流程操作记录 | biz_flow_opt_log / LOG_ID | 多条操作归属流程；NODE_INST_ID 可空，操作不必关联节点 |
| 同步流程档、对账待办、追加操作记录 | 对应三个 DDE 模板 | 均有写副作用；前两者 upsert，不代表日志追加也幂等 |

FLOW_INST_ID / NODE_INST_ID 的作用域需明确。`BIZ_ID` 不能单独推导跨业务类型身份；一单据是否仅允许一个流程不得从图示中含混的 N:1 注释自动确定。同步快照不等于业务事实源；README 的 append-only 是模板操作约定，不代表数据库已有防篡改授权。

## 3. 覆盖矩阵

| 验收项 | 已有基础 | 本体层还需验证 |
| --- | --- | --- |
| M1 Schema、草稿、版本和并发 | 现有本体持久化/收尾测试 | 将阶段5语义 fixture 接入保存、修订、发布与索引回归 |
| M2 表与字段来源、关系 | 三表 DDL、明确主键/粒度 | 来源快照绑定与导入；列/关系变更诊断 |
| M2 API 实现与副作用 | 3 个同步/日志 DDE 模板 | 本体 Action 契约与实现匹配，禁止误标只读 |
| M2 投影和依赖 | 模板 fieldMap、数据集与表引用 | 元素→工件映射、来源删除影响分析与漂移 |
| M2 生命周期 | 只有流程/节点投影状态 | 缺完整审批 FlowInfo 与业务生命周期，另用已定义的隔离工作流样例验证；不硬套状态机 |
| M2 权限和确认 | 当前模板无本体授权模型 | 隔离测试角色与拒绝样例；评审范围、证据与 hash；不继承商务厅角色 |
| M3 上下文消费 | 三类对象与动作含义明确 | 固定问题集、只读发现、候选过滤与 Runtime/MCP 一致性 |
| 真正业务闭环 | 不由三个 demo 覆盖 | 需业务对象、正式流程、页面与登录执行证据，独立验收 |

## 4. 可复现执行与下一步

已新增独立 `stage5-integration-pilot.json` fixture 和 `OntologyStage5IntegrationTest`。运行 `TodoSyncFlowDemoTest,FlowBizInfoSyncDemoTest,FlowOptLogDemoTest` 验证样例基线，并运行本体集成测试。现有 demo 通过只是底层样例可用，不能直接把 M1/M2 未完成项勾选为完成。

测试必须指向测试环境文档指定的专用 MySQL `test` 库，使用 `DDE_TEST_MYSQL_URL/USER/PASSWORD`；不在开发库执行 DDL。测试使用 `biz_flow_info_test`、`biz_flow_task_test`、`biz_flow_opt_log_test`，测试后清理，不与其他使用同名测试表的任务并行。

命令（凭据通过环境传入，不写入文档）：

```powershell
mvn -pl locode-platform-core test -DskipTests=false '-Dtest=TodoSyncFlowDemoTest,FlowBizInfoSyncDemoTest,FlowOptLogDemoTest' -B
```

当前 M3 检索与工具契约研发可与上述本体 fixture 建设并行，无需等待商务厅流程确认。

## 5. 本轮基线复跑结果（2026-09-10）

专用 MySQL test 库执行 8 项，4 项通过、4 项环境错误、0 项断言失败，Maven BUILD FAILURE。耗时约 3 分 38 秒。

| 测试类 | 结果 |
| --- | --- |
| FlowBizInfoSyncDemoTest | 2/2 通过：流程档映射、聚合、重复 upsert |
| FlowOptLogDemoTest | 1/3 通过；另外 2 项遇到 MySQL 连接 EOF/重连超时 |
| TodoSyncFlowDemoTest | 1/3 通过；另外 2 项遇到 MySQL 重连超时 |

错误根因包含 Communications link failure、EOFException 和 Connect timed out；不能算全部通过，也不足以认定模板逻辑缺陷。部分 afterEach 清理同样因连接失败未完成，环境恢复后需确认 test 库的上述 `_test` 表并重跑，避免并行使用同名表。未对业务开发库或 Oracle 执行本组测试。

本轮日志：`locode-platform-core/target/ontology-stage5-baseline-test.log`，详情在 surefire-reports。该材料适用性判断保持：可作 M1/M2 的可复现技术样例，需补本体 fixture/集成测试并完成环境稳定后的复跑，不能取代真实业务批准。


## 6. 本体测试实现（2026-09-11）

新增三对象、三写动作、两条归属关系的候选 fixture，绑定实际 DDL 和三个模板及其文件哈希；写动作不可发现，测试角色仅可发现对象定义，敏感 OPT_PARAMS 隐藏。`x-agent-executable` 仅作说明，实际拒绝边界依靠 discoverable=false、策略与只读上下文工具，不能把扩展字段当执行授权机制。

`OntologyStage5IntegrationTest` 在 H2/专用 MySQL 中使用真实草稿、发布、索引和诊断服务，外部工件 DAO 与登录角色使用隔离 stub。覆盖来源反向候选、未确认发布拒绝、只读动作声明写 effect 拒绝、分组草稿合并、警告确认令牌、发布版本、列/API 依赖影响、对象可见性/无角色拒绝、API 删除与列删除导致发布阻断、已发布版本保留。自动测试模拟 verified 只发生于隔离数据，fixture 仍保留 inferred。

复跑入口：`./document/model-design/scripts/Run-OntologyTests.ps1 -Stage5`；只跑离线本体用 `-Tests 'OntologyStage5IntegrationTest'`。详细启动参数见测试环境信息文档。

2026-09-11 首次 DDE 复跑：7/8 通过，操作日志一项因遗留表自增 ID 不从 1 开始而失败；已把初始化 DELETE 改为 TRUNCATE，同时重置测试数据及自增序列。它修复的是断网后测试恢复问题，不改变业务日志模板。


### 前轮验证记录（网络恢复前）

- 修正后的联网组合：10 项，2 项通过、8 项错误、0 项断言失败。流程档 1/2 通过，操作日志 0/3、待办 0/3，本体 H2 通过、MySQL 连接失败。错误为连接/通信异常；日志初始化修复尚待联网全绿验证，不能因“零断言失败”宣称修复已在真实库充分验证。
- 最终离线组合 `OntologyStage5IntegrationTest,OntologyContextServiceTest,OntologySecurityTest`：11 项中 10 项通过、1 项 MySQL 分支跳过，BUILD SUCCESS；包含敏感属性不进入上下文的断言。
- M3 MCP/Runtime/脱敏回归：14 项全部通过。
- 日志：`target/ontology-stage5-verified-test.log`（联网）、`target/ontology-stage5-offline-test.log`（离线），均位于 locode-platform-core 下。后续 Maven 会覆盖 surefire-reports，请结合保留的运行日志判断。

结论：阶段5本体技术 fixture 与离线集成验证已落地；MySQL 全量通过、真实登录 HTTP/MCP 和业务执行闭环仍待完成。没有向开发项目发布本体、确认商务厅生命周期或开放 Agent 写操作。后续网络稳定后只需复跑 `-Stage5`，不再重试商务厅 Oracle。


### 网络恢复后复验（2026-09-11 06:28）

按用户通知重新执行 `Run-OntologyTests.ps1 -Stage5`，结果 **10/10 通过，0 失败、0 错误、0 跳过，BUILD SUCCESS**，耗时 3 分 24 秒。

| 测试类 | 结果 |
| --- | --- |
| FlowBizInfoSyncDemoTest | 2/2 通过 |
| FlowOptLogDemoTest | 3/3 通过，包括自增 ID 相关断言 |
| TodoSyncFlowDemoTest | 3/3 通过 |
| OntologyStage5IntegrationTest | 2/2 通过（H2、MySQL 各一组） |

本次真实 MySQL 回归已验证样例写入及本体保存、发布、依赖影响、漂移阻断和上下文权限流程，测试清理步骤无错误。日志为 `locode-platform-core/target/ontology-stage5-network-retry.log`。此前网络失败记录保留供排障，当前阶段5联网技术验证状态更新为通过。

真实登录 HTTP/MCP、正式审批引擎与页面的业务执行闭环仍是独立待办；本次隔离角色/工件 stub 和模拟评审不代表商务厅业务批准。


2026-09-11 过程记录：用户曾暂缓真实登录 HTTP/MCP 与业务闭环，并确认采用隔离“申请→审批→完成”测试场景。当天网络恢复后已经完成复验，最终状态见下方实测结果；剩余事项统一以研发计划中的 `ACC-ONTO-001～006` 集中验收待办为准。


### 真实 HTTP/MCP 与隔离审批复验结果（2026-09-11 07:56）

用户恢复本项验收后已完成以下实测：

- 真实登录 HTTP 200/code=0，匿名草稿和隔离实例读取均 HTTP 401。草稿读取、版本、诊断、已发布快照可访问；MCP 初始化、工具列表、ontology_validate 与 ontology_summary 实际调用成功，报告 passed=true。现有审批试点草稿仍有 451 条诊断，已发布版本仍为 2；本次没有批量确认或发布该草稿。
- 隔离应用 ot4eab7f / 模块 6VbL4PzFQLm6tgO-6wzQwA，流程 ontf4eab7f856179 v1，实例 onti4eab7f856179：真实创建→申请待办→申请提交→审批待办→agree→实例 C。最终活动节点=0、待办=0，requestStatus=approved，_approveResult_approve=agree，审批节点 tag=agree，流程日志 3 条，隔离报告 passed=true。
- 流程已禁用以防新增实例，定义/已完成实例与日志保留供复查；未删除审计证据，未访问 Oracle。业务数据仅为该流程内的测试申请变量。
- 修复 FlowLogQueryServiceImpl.listFlowActionLogs 把 workflow 当租户传入的问题：使用实例所属租户，将 workflow 作为 moduleId 过滤，分页显式设为 1/200。流程日志接口说明最近 200 条，更多数据使用系统日志分页接口。针对租户/模块及分页参数的回归测试 1 项通过，真实流程接口已读回 3 条。
- 重打包时发现后台增量 jar 可能保留旧 core，已改用 forceCreation、停止占用 jar 的进程后打包，并核对嵌入依赖与最新 core 字节一致。后台保持运行，PID 见 target/ontology-runtime/backend.pid。

证据：`locode-platform-core/target/ontology-http-mcp-smoke.json`、`ontology-http-mcp-retry.log`、`ontology-isolated-approval.json`、`ontology-flow-log-query-test.log`；启动及复跑命令见测试环境信息文档。

验收边界：本轮通过的是本体定义 HTTP/MCP 消费与独立真实审批引擎闭环。单一真实测试账号分步扮演申请/审批，非双账号权限隔离验收；申请变量不是独立业务表，未进行浏览器页面或业务 API/表联动，也未通过本体动作执行审批。因此不能将完整产品业务闭环、商务厅业务确认或整个 M3 一并标记完成。后续联合验收仍保留双账号、页面、独立业务数据及本体—工件贯通项。
