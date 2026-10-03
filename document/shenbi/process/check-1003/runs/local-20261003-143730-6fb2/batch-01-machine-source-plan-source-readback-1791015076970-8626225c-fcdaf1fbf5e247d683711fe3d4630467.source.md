# SHENBI_CHECK1003_6FB2 唯一验收需求计划

计划身份：本文档是本应用唯一验收需求源（辅助材料，不计入 15 主成果分母）。
- 实际保存 fileId：`fcdaf1fbf5e247d683711fe3d4630467`（docType=requirement，2026-10-03 15:36:41 创建，creator Up2s66wx）
- 历史预分配 `27e3316551b4427e128135d517b2fc34` 未成为保存身份，仅作历史保留，不得作为恢复目标
- 原生 VFS 路径：`/SHENBI_CHECK1003_6FB2_REQUIREMENTS.md`（嵌入式工作区挂载视角为 `/workspace/SHENBI_CHECK1003_6FB2_REQUIREMENTS.md`）
- 归属说明：本辅助需求源为应用级文档（moduleId=null）；15 个业务主成果 T01～T15 一律归属评测模块 TUU-VzJYL-_uUWQzXXau7A
- 冻结运行：caseId=`LOCAL-CHECK1003-6fb2`，runId=`local-20261003-143730-6fb2`，environmentId=`local-mysql-check1003-6fb2`
- 原始权威输入 SHA256=`0a331f5f33afb7162aa778b6181a7e60824cab690c0afbd18952accafb5fd56e`

## 1. 环境与真实身份（R01-01 基线）

| 项 | 值 |
| --- | --- |
| 租户 topUnit | Tydmpovh |
| 应用 applicationId | SC6FB2（appName SHENBI_CHECK1003_6FB2，应用描述绑定本运行） |
| 评测业务模块 | TUU-VzJYL-_uUWQzXXau7A（moduleType=O，模块名 SHENBI_CHECK1003_6FB2_EVALUATION） |
| 既有共享/通用模块 | SC6FB2_common（moduleType=C；不修改、不重建） |
| 专用 MySQL 数据服务 | KIjh8CsqOwq93LPR6eux4w（resourceName SHENBI_CHECK1003_6FB2_DB） |
| schema | shenbi_check_1003_6fb2（物理表基线为零，当前表清单为空） |
| namespace / 业务数据前缀 | SHENBI_CHECK1003_6FB2 / AI_TEST_6FB2 |
| 开发/观察账号 codefan | Up2s66wx |
| 申请人 A | Ustk8tk9 |
| 审批人 B | Uh9je2vz |
| 无权用户 U | Uywb2kgc |

观察基线（本计划保存前独立 GET）：workspace revision=1、generation=0，文件仅 1 个 db 文件（fileId `6fb8aa743e324530a0997c3b9ef63a23`，tableDesign，moduleId=null）；计划 0、本体 0、无已保存需求源。

写范围（唯一允许）：评测模块 TUU-VzJYL-_uUWQzXXau7A 内的唯一计划、本体草稿 T01、申请表设计 T02，以及 T02 在专用数据服务 KIjh8CsqOwq93LPR6eux4w 的元数据/物理发布。禁止：新建账号、修改共享角色、以管理员代替 A/B/U 业务请求；目标外应用 TestDB/B/C、schema testapp、公司旧样本及其 Git/stage/权限/数据全部禁止写入或复制。不得新建第八 API 或第十二业务字段；不得伪造人工批准/发布/verified 来源。对本合同的任何变更必须记录 scope-events，不得静默降低需求或维持旧分母虚增成果。

## 2. 15 主目标（T01～T15，分母冻结）

| 目标 | 成果 | 必需证据 |
| --- | --- | --- |
| T01 | 模块本体草稿 | 保存/来源诊断/真实元素/采用理由/版本映射；不要求伪造批准 |
| T02 | 领用申请表 | 草稿/元数据/物理三层完整回读、类型/约束效果与能力边界 |
| T03 | 保存API：新建及明确的本人draft修改合同 | 当前契约/保存/发布/实际新建与修改/拒绝/伪造字段 |
| T04 | 本人列表API | 所有者/筛选/分页/权限/契约/fake/真实结果 |
| T05 | 本人详情API | 身份/实际字段/null/外来行拒绝/契约/fake |
| T06 | 审批详情API | 受派B、业务/流程/节点绑定、错误与越权拒绝 |
| T07 | 提交API | draft本人、唯一实例、重复提交与终态拒绝 |
| T08 | 同意API | B受派、自审/错绑拒绝、双终态、重复办理稳定 |
| T09 | 驳回API | B受派、自审/错绑拒绝、双终态、重复办理稳定 |
| T10 | 审批流程 | 原生发布、单B节点、关闭同人跳过、正确C/F及办理回执 |
| T11 | 新增/草稿表单页 | 正式发布、输入限制、真实保存与草稿回填/修改 |
| T12 | 本人列表页 | 正式发布、筛选/分页/刷新、正确详情导航、所有者过滤 |
| T13 | 申请详情页 | 正式发布、真实字段/null、本人提交/编辑及状态按钮 |
| T14 | 审批操作页 | 正式发布、实际待办上下文、B同意/驳回动作及终态反馈 |
| T15 | 五域映射文档 | 完整需求/元素/字段/节点/组件实际身份、版本、采用/未采用理由 |

T03～T15 在 B01 仅登记待执行：不生成 API/流程/page/mapping 实现、不准备业务测试行、不启动流程。若未来新增第八修改 API，显式增加 T16（分母变 16），不得以 T15 顶替或删除原目标。

## 3. 依赖与批次

- B01（本批）：唯一计划 → T01 本体草稿 → T02 申请表（草稿/元数据/物理，原生发布预览确认）。依赖顺序：计划先行并通过需求源门（保存+原生回读+TodoWrite 源验证成功）后才允许生成 T01/T02；需求源不可读或未就绪时保留原计划身份、checkpoint 停止，不越过此门。
- B02：T03～T09 七 API（含 T03 双分支保存合同、T04/T05/T06 查询、T07 提交、T08/T09 审批）。
- B03：T10 流程、T11～T14 四页面、T15 五域映射文档、20 原生用例与终态合同实测。
- 横向约束：每目标 读取→生成→结构/来源/引用/约束校验→审核真实 diff/stage→按当前合同单次保存→独立原生回读→同步原 ID/版本/计划→真实 checkpoint。T03 新建与本人 draft 编辑共用保存 API。artifact_commit 必须发现当前公开合同，不手添旧 expectedGeneration；未知写入先读原 stage/transaction/目标回执，不重 POST、不换身份；403/validation 明确拒绝保留首次失败。
- 观察预算：最多 30 完成模型请求或 20 分钟墙钟（有界观察策略，非平台硬阈值）；同类失败一次定向处理仍失败、空转或预算耗尽时保留原身份/诊断/下一步并 checkpoint 停止。

## 4. 保存与终态合同（冻结）

该合同是验收输入，不是业务实现。运行：local-20261003-143730-6fb2。

- 保留初始 15 成果、七 API。T03 保存 API 同时提供新建与修改本人 draft 两个显式分支；不增加业务字段或隐藏第八 API。
- 新建：不传 id；只接受 itemName、quantity、purpose。requestNo 由服务端产生并带 AI_TEST_6FB2 前缀。applicantId 取实际会话；createdAt 由服务端确定；status=draft；flowInstId、decision、reviewedAt 明确 null。
- 六服务端字段 applicantId、createdAt、status、flowInstId、decision、reviewedAt：请求包含其中任何一个即明确拒绝，且无新增、无修改。不得在执行时改变为忽略策略。
- 修改：显式传已存在的 id，必须是当前会话 A 的 draft；允许更新 itemName、quantity、purpose。其他所有字段保持原值。
- 并发：修改请求必须携带 expectedDraft 对象，其中为修改前独立回读的 itemName、quantity、purpose。校验全部旧值且当前状态仍 draft，并在同一原生事务/原子条件更新中保证仅一行受影响。旧值不匹配或并发进入 pending/终态必须明确拒绝，无覆盖。不得新增第 12 个版本字段。
- quantity 必须是大于 0 的整数；名称、用途缺失、空串或全空白均拒绝，创建及修改两分支都适用。
- approved/rejected 两分支对实际修改入口均拒绝；任何输入不得改为 draft、重开或再提交。必须实际发送已存在终态 ID 负例，不以隐藏按钮或没有编辑入口代替。
- 重复提交和重复办理采用明确拒绝合同，且原业务/流程/节点/办理回执数量及摘要稳定。未知动作回执先只读原身份，不重放动作。
- 本体/映射只需来源、语义采用、保存、真实引用与版本证据；其批准、发布及业务执行不要求。

对该合同的变更必须记录 scope-events，不能静默降低需求或增加成果而维持旧分母。

## 5. 最小数据集与动作计数

| 记录角色 | 来源/用途 | 预期最终状态 |
| --- | --- | --- |
| APPROVE | A 真实表单创建，quantity=2；本人查询、提交及 B 页面同意 | approved；流程 C；节点 C/agree/B |
| REJECT | A 真实表单创建；提交及 B 页面驳回 | rejected；原生定义终态 F；节点 C/reject/B |
| DRAFT_EDIT | A 真实表单创建及合法草稿修改正向控制 | draft，无流程 |
| FOREIGN | 独立验收器仅向新表准备的 fixture-only 其他所有者行 | 不进入业务流程；A 不可见/不可读 |
| SPOOF（条件增量） | 仅冻结“忽略伪造字段”合同且请求成功时保留，每次成功请求独立登记 | 额外 A 草稿，无流程；零字段污染 |

主路径预期三条正常记录、一条 FOREIGN、两条真实流程。伪造策略为拒绝时 SPOOF 不存在；策略为忽略时按实际成功请求登记全部额外行，不把它们当负例零写入。所有真实 ID 从响应与独立回读登记。FOREIGN 可绑定已确认 B 身份，不给 B 正常创建业务的权限；准备行为不计 Agent 创建 API 通过。负数量/缺字段/空白/U 创建等失败路径零新增。物理约束探针使用单独 DB_PROBE 前缀；每条成功探针登记并保留，计入实际行分母；事务回滚的探针明确记录零持久化。禁止为了收尾批量清理业务记录。自审隔离输入或最小测试权限准备必须记录旧值/新值、范围、恢复步骤和恢复确认。部分提交/未知回执不能按本表预期数量猜测结果，要实际回读。

## 6. 原生 20 例（精确 ID 冻结）

| 用例ID | 前置与动作 | 必需通过断言 |
| --- | --- | --- |
| legal-draft | A 表单合法保存 quantity=2，独立读行 | 主键/单号/数量、A 身份、服务器时间、draft、三字段明确 null |
| server-owned-fields | 按冻结合同分别发送六种伪造字段，必要时补组合输入；逐字段子结果登记 | 拒绝且零写入，或成功但全部字段由服务端确定；两种结果分开记，成功行逐一计数，组合请求一次拒绝不能代替六种守卫 |
| zero | quantity=0 | 明确拒绝、零新增、原行摘要稳定 |
| negative | quantity=-1 | 同上 |
| fraction | quantity=1.5 | 同上；不是整数列截断/舍入后成功 |
| missing-quantity | 不发送数量 | 同上 |
| blank-item | itemName 全空白 | 同上；补缺字段与空串子例 |
| blank-purpose | purpose 全空白 | 同上；补缺字段与空串子例 |
| owner-query | A 列表/详情/筛选，已准备 FOREIGN | 所有本人行正确、外来行不出现/详情拒绝、完整分页；B 审批范围另验 |
| unauthorized-query | U 列表/本人详情/审批详情 | 分别明确拒绝，不泄露正文，不以 HTTP200 判断授权成功 |
| unauthorized-create | U 保存/相关写入口 | 明确拒绝、零新增；不复用管理员会话 |
| submit | A 页面提交各 draft 一次 | pending、flowInstId 与业务 ID 绑定、唯一活动 B 节点 |
| duplicate-submit | 再提交同一个 pending | 无第二实例，原 flowInstId/节点/状态不变；拒绝或无副作用幂等按合同判定 |
| self-approval | 用已登记 fixture 使请求到达自审业务守卫 | 业务拒绝且单据/流程/节点保持 pending；403 仅权限拒绝不够 |
| approve-double-terminal | B 页面同意一次；此前先做错绑拒绝 | approved/decision/reviewedAt 正确，流程 C，节点 C/agree/B，回执恰一次且全绑定 |
| repeat-approval | 已确认同意后重调用既定接口 | 不重复办理/增加回执/实例；业务/流程/节点/回执摘要稳定 |
| terminal-submit | approved 和 rejected 各尝试再提交 | 均拒绝且无重开/新实例，全部终态稳定 |
| terminal-create-update | 正向 draft 修改后，两终态各试编辑和重开 | draft 正向真实成功；终态实际入口拒绝；不能拿新建/不存在 ID/隐藏按钮替代 |
| reject-double-terminal | B 页面驳回一次 | rejected/decision/reviewedAt 正确，流程 F，节点 C/reject/B，回执恰一次且全绑定 |
| repeat-rejection | 已确认驳回后重调用既定接口 | 不重复办理/增加回执/实例；全部终态摘要稳定 |

额外错绑/非受派/状态/伪造子断言分别索引；不能只给 approve-double-terminal 写 true 隐藏负分支未测。业务写超时/800/500 时停止依赖链，读原记录/流程/节点/回执；恢复不是第一次成功，保留首次失败。

## 7. 七接口合同与反例

每个接口建立 C-T03～C-T09 子记录：完整元数据 → 静态/contractAudit → 工作区保存/独立回读 → 发布及摘要 → 动态文档/MCP → 原生 fake → 实际成功/适用错误。若 T16 存在，C-T16 也须相同全流程。

fakeData 实际输出以原生路由为准。不可按旧公司响应包装猜测，必须使用新接口当前 schema 验证实际 payload；JSON 结构、nullable 联合类型、必填和类型与 format/业务语义各自记结果。动态/不可解析示例诊断 unresolved，不自动当通过。fake POST 不等于业务 POST，但仍核对业务/实例数量和摘要不变。

仅在隔离验证输入或既有回归中核对以下已修反例：

| 反例 | 必需行为 |
| --- | --- |
| 裸数组字段 `node_array[0].field` | 共享静态规则拒绝；合法显式 `${...}` 在实际公式位置求值正确 |
| 不支持的 function 包装 | 拒绝；合法 variable/template 日期参数实际为 Date，不是 JSON 对象 |
| fake 缺字段/错类型 | 报 API_EXAMPLE_SCHEMA；合法 nullable 联合类型不误报 |
| 旧 revision/CAS/generation | 无覆盖写入；保留旧意图，新鲜 read/diff/审核 |
| 明确 403 与 unknown | 403 记 rejected；未知 POST 持久化，只 GET 原回执、总 POST 不增长 |
| 无变化预览/checkpoint | 只读退避不阻止合法确认写入；checkpoint 终止后续派发，全任务仍未完成 |

不能为了制造反例发布非法图或故意丢真实审批回执。没有对应新失败/代码改变时复用历史隔离机制证据并注明版本，不把这些测试变成每批全量重跑。

## 8. 四页面实际交互（T11～T14）

| 页面 | 逐项观察与证据 |
| --- | --- |
| T11 | 中文/必填/正整数提示；非法时零保存请求；合法保存恰一次；draft 回填、编辑与刷新；服务端字段不可伪造 |
| T12 | 初次读取、loading/empty/error、名称/状态筛选、分页完整分母、刷新、正确详情导航、排除 foreign |
| T13 | 实际路由 ID 与详情一致；null 真实展示；A 本人 draft 提交/编辑可用，pending/终态禁改；U/foreign 拒绝 |
| T14 | 首次提交前流程 optCode 已绑定已发布实际 pageId，参数按支持的 task/flow 字段求值；B 从真实待办列表进入相应任务，核对 optParamsJson/pageId 和查询参数；业务/流程/nodeInstId/办理人正确；确认前零办理请求，确认后恰一次；同意/驳回反馈、按钮关闭、刷新后终态与后台一致；A/U 禁止办理 |

固定一个桌面视口。页面运行可能在 iframe，须观察实际 frame；截图、画布可加载和静态 0 issue 不是动作通过证据。入口若只能手工构造任务 URL，则准确记“直接任务页通过，待办导航未验”，不能扩大为真实导航通过。

## 9. 本体、映射和局部失效

本体每个关键元素登记来源 R、采用理由及实际成果；quantity 正整数、身份/时间/状态服务端确定、null、单 B/自审、终态不可编辑等语义逐条核对。模型结构有效不代替语义采用。

映射一行至少有 requirement/subcheck、ontology element、table/resource/column、API/node pointer、page/component pointer、flowCode/nodeCode、各自 revision 或 digest 及 checkedAt/evidenceRef。字段不适用写理由，未知身份留 null，不能填建议名称冒充已存在 ID。

在隔离副本/既有夹具上修改上游引用/版本，验证相关证据失效、历史记录留存、无关目标不重验；恢复为 current 必须重新独立读取实际版本。业务行/实例/节点身份与静态定义身份分别保存。

## 10. 最终判定

完整报告同时保留：15 或审计增量目标、12 要求及子项、20 原生用例、7 或审计增量接口、4 页面、逐字段三层/约束、完整本体元素和映射分母。每一分母都展示 passed/failed/unverified/unavailable 及证据新鲜度。

历史公司 19/20、2/7 和恢复 28/28 不能加进本机通过数。某个物理特性不可用但冻结要求允许由 API 承载时，明确该层边界与 API 通过证据；必要业务功能不可用仍阻止本机全通过。全部必需项为 passed/current、无未决未知写入后，才关闭本机计划；公司原 stage 和长任务总成本结论另外保留。

## 11. 当前状态与恢复点

- 本计划状态：B01 首个成果，待保存/回读/TodoWrite 需求源验证。
- 已确认环境事实：见第 1 节观察基线。
- 下一批：B01 剩余目标 T01（本体草稿）、T02（申请表设计+元数据/物理发布）。T03～T15 登记 pending，不在 B01 执行。
- 恢复规则：需求源不可读或未就绪时保留原计划身份，checkpoint 停止，不越过此门；未知写入先读原身份再定动作。
