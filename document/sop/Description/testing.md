# 普通计划指导与持续开发验证

所属领域：sop。更新：2026-10-21。上一轮简化已合并至 `363e58878`，完成活动加载、规定重建/依赖安装及本机 Skills 同步；真实模型使用效果与业务验收不由自动化结果代替。旧代码/加载/试点证据保留在历史区。实际结果统一回填 [backlog](../backlog.md)和 [实施计划](../process/01-sop-phase-one-plan.md)。

## 可选人工确认环节（2026-10-21）

本轮变更沿用现有 locode 规划技能和普通 Markdown 模板：生成计划时只询问适用的需求文档、表结构、本体模型确认与发布；确认点前的实际成果完成后普通回复交接，用户在聊天中确认后仅回写计划并继续。不新增技能、引擎状态、账本确认字段、计划解析器或检查点控制，也不改现有账本及未知操作。

实际检查：既有计划/资源/页面路由三套 Node 测试共 16 项通过，11 个 Skills 及内容检查通过，四种规划与确认场景作只读行为审查。既有 Claude/Pi 持续开发 2 项通过，验证当前成果完成后保留历史未完目标而正常收束。现有问题卡片交互测试另有 3 项通过，但卡片回答不等同普通聊天回复，故本方案不挂卡片等待聊天确认，也不以这些用例冒充完整人工审阅闭环。未新增测试、引擎代码或业务操作；源码更新不代表既有运行会话已重新加载 Skills。证据位于本机临时目录 `sop-plan-confirmations-20261021`，合并前核对原会话终态与保存记录，不自动刷新、重启或续跑业务。

## 本轮账本效率优化

基线为已加载的 `5b6c4cd33`/`363e58878`。本轮最终Core/Mini及7步相关构建结果如下；独审发现的A→B→A旧对象缓存误省写已补反例并修正为每storage最后owner快照，修后重新验证。本轮已随 `809b4b0c3` 合并并完成活动加载、外装Skills同步；构建、恢复与保全按下述实际范围记录，不把此前通过数当作本轮未执行项目的结果。下方上一轮成绩与保全事实保留，不累计为本轮通过。

| 检查           | 实际结果与边界                                                                                                                                         |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Mini全套       | 166/166通过                                                                                                                                            |
| Core相关合集   | 334/334通过，0失败/0待执行；包含6项损坏恢复，不另加总。非法版本/结构/依赖环拒绝原SID、原值不变、零模型调用，不同SID不受影响，外部恢复原值后同SID可重试 |
| 相关构建与边界 | Core/Node构建、两项browser check、agent-runtime构建、Pi check/build，owner修正后7步均exit 0；构建不作为测试数                                          |
| 资源与文档     | 3个Node资源套件15/15、11个Skills检查及内容检查通过；格式/相对链接单列检查，不替代运行时验证                                                            |

独审报告/分组13项复跑通过、8份源hash前后相等，覆盖与Core重叠，不另相加。Applications、Shell、Preview三前端构建均exit 0；Shell/Preview直接alias core/src，构建位于最后owner修正后，Shell产物已检出新scope文案，不以旧dist代替最终源码覆盖。

成功快照省写仅在该storage最近成功owner仍为同一SID和账本对象、且原始结构未变时适用；归属切换、失败、重叠写及恢复竞态不能沿用旧快照。普通todos不复制完整账本。真实更改仍先保存写前意图，再执行写工具；保存/显式verify/最终复核后的证据正常持久化，核验触发没有减少。报告用completionScope区分当前send目标与可选ledger历史总范围，均不自动证明整份MD计划。没有新增持久状态、观测框架、清空/重置或迁移能力。

两个双引擎离线对照分别记录，不合并成真实模型效率结论：

- 100个历史目标下执行无关Read、普通todos及后续聊天：Max账本写12→0、序列化metadata字节3,249,408→0；Mini写9→0、字节2,437,056→0。每引擎恢复读1次、核验读0次、脚本模型请求4次均不变；字节是传给adapter的JSON大小，不是IndexedDB实际磁盘写入；这是基于5b6相关源码的受控夹具对照，不是原线上会话写入观测。
- 30个独立目标、脚本每轮一个TodoWrite：updates上限3→10时，两个引擎均请求11→4、工具10→3，核验读取60次保持。上限是单次参数容量，不是做满10项即暂停；对照使用当前省写实现，不冒称旧master与新代码的同一存储基准。

证据：`Temp/ledger-efficiency-20261020/persistence-comparison.json`、`batching-final-measurements.json`及本轮构建/回归日志；资源检查在 `Temp/ledger-efficiency-docs-20261020`。计数只在测试夹具收集，无真实网络/业务写；不报告未测的LLM耗时、provider token或收益百分比。原失败日志/回执与冻结源hash保留，失败尝试不混入通过数。活动加载结果另记如下，代表性真实LLM使用仍未测试，不推定业务或效率验收。

本轮活动核验：`809b4b0c364075de6dc10bb8c51369f7f57d73cc`已安全快进主目录；规定JDK17 core install/backend package（均-DskipTests）、active frozen install及52项目含三前端构建全部通过，跳测打包不是Java测试。11个managed Skills/721文件规范化相等、unmanaged未变，原文件先raw备份；实际client为 `809b4b0c3640-2026-10-20T03:59:24.199Z`，原SID/claude/119消息恢复，115工具及updates上限10已核，退役顶层控制不存在、create_plan保持。原119消息、9agentMetadata/8sidechain/7run/14附件/26piEntries/827stage、采集21native drafts及5类响应相等，原未决stage仍failed且workspaceCommitPending=true，未清状态或重放；trace仍257，无新run/send。严格比较首次exit 1原样留存，独审仅接受3个runtime ID变化和markdown-view-modes、preview-debug:shell-session:TestOnt02、workspace-sync:project-revision三条record.updatedAt变化，其余采集字段相等、projectRevision仍1344，不称全库字节全等。证据：`Temp/ledger-efficiency-20261020/load/final-verification.json`及fresh-before目录的 `preservation-comparison.json`；未新增真实LLM使用或业务验收结论。

## 本轮隔离验证记录（2026-10-20，轻量清理）

本节标题沿用上一轮记录，以下均为363e58878轻量清理及5b6c4cd33收录的既有成绩，不是本轮账本效率优化的新通过结论。

以下各组按各自实际执行结果记录，不跨组加总，也不把独立复跑或子集重复累计：

| 检查           | 实际结果                                                          |
| -------------- | ----------------------------------------------------------------- |
| Core 持续开发  | 285/285 通过                                                      |
| Mini           | 50/50 通过                                                        |
| MCP 全套       | 1034 通过、1 项既有 Windows 符号链接跳过、0 失败；跳过不计通过    |
| Bridge         | 13 个文件、132/132 通过，包含最后新增的2项 IndexedDB 生命周期用例 |
| mounted-page   | 15/15 通过                                                        |
| Skills         | 119/119 通过                                                      |
| API writer     | 25/25 通过                                                        |
| API evaluation | 17/17 通过                                                        |

canonical Skills、普通计划、页面路由、渐进交付和资源入口的20项 Node 资源回归已通过，是上述资源验证的子集，不另加总。11个 Skills 资源检查、347份生成合同漂移检查及106个相对文档链接检查通过。负例拒绝机器需求控制参数与模型停止调用，正例保留普通文件读写、target checks/dependencies和非停止的进度记录。资源首轮既有原生身份措辞断言失败已在保留冻结ID保障后修正，同20项重跑通过，失败与重跑不重复计数。

最后生命周期修正后的 Applications、Shell、Preview 三个前端 Vite 生产构建均通过；Core/MCP/Bridge 均完成清理 dist 后的强制构建。产物完整性检查为 Core 468、MCP 284、Bridge 161 个产物，均无孤立旧产物或缺失资源；Core/MCP 的 Node 直接导入分别得到126/102个导出。Bridge 是包含 CSS 的浏览器入口，不以 Node 直接导入作验收。其 `src/index.ts` 引用 `./styles.css`，TypeScript 不复制该资源，因此 build 在 tsc 后显式复制到 `dist/styles.css`；最终构建 exit 0，源文件与产物 SHA256 相同。该步骤只补齐必需构建资源，不增加兼容分支、运行状态或产品机制；样式源未变，不为复制步骤重复计算三个前端构建结果。

最后发现的 IndexedDB 生命周期问题已修正：打开失败后清除缓存 promise 以允许后续调用重试，versionchange 关闭连接后也清除缓存 promise；不增加持久状态或后台重试。两项 fake-IDB 生命周期用例已包含在最终 Bridge 132 项结果中，不另累计；最终 Bridge 构建和上述三个前端构建均已按修正后源码通过。

证据：`Temp/sop-simplification-review-20261020`（含 `bridge-tests-final.json`、`isolated-bridge-build-final.log`、`isolated-lifecycle-build-receipts.json`）及 `Temp/sop-light-cleanup-docs-20261020`。这些是隔离自动化与构建结果，不累计为活动测试或业务验收。其后实际合并、安装副本同步、活动构建及保全结果另列如下，不由隔离结果替代。

## 本轮活动加载与保全（2026-10-20，363e58878）

主工作区已安全快进至 `363e58878`。JDK17 core reactor install、backend package、活动 `pnpm install --frozen-lockfile` 及52个工作区包（含 Applications、Shell、Preview 三前端）构建均 exit 0；跳测安装/打包不算新增Java测试。四服务恢复为8080/PID34748、3100/PID15032、5173/PID6608、8890/PID17504。实际客户端为 `363e58878bb4-2026-10-20T02:19:02.576Z`。

首次维护在旧PID30688 teardown后的身份重读未通过时中止，当时未合并、未清缓存；原失败回执保留。安全接续重新冻结剩余真实3个根进程/5个进程基线并pin Process.Handle，同进程确认四端口全零后才继续合并、审阅范围内的缓存清理与重建，未重放原失败执行，也不把首次中止写成完整成功。

外装11个受管理Skills已按既有sync替换，721文件逐项规范化相等；原717文件raw备份及未管理内容保留，不把规范化相等写成raw逐字节相等。实际工具目录115项，TodoWrite三个退役控制字段均无，Locode专用计划工具仅保留 `mcp__locode_plan_host__create_plan`；通用 EnterPlanMode/ExitPlanMode 不属于SOP控制。没有旧分发产物或安装副本重新提供退役接口的证据。

正常刷新自动恢复原SID、claude引擎及119条消息；界面running/queue/permission/active均为0、输入为空、30项clean。原trace仍257条记录，没有新增metadata、run或业务send。当前管理员杨淮生下统计页面表单空态正常，本轮未点击统计查询，不补记经理业务验收；此前用户M的实际验收确认保持原范围。

保全比较确认9metadata、8sidechain、7child、14附件、26piEntries、827stage以及21native、正式flow、发布状态和API内容相等；session仅clientBuildId、hostInstanceId、toolRegistryFingerprint三项运行标识变化，用户三份保护文件字节不变。`preservation-result.json` 的 `allComparedEqual=false` 原样保留；其原比较范围为content/nodes/conflicts/outbox，两项false是统计API `96e6c0169fe1be70aa37a8` 在fs_content/fs_nodes中的updatedAt由1792457642843变为1792462817387。VFS逐项审计确认25份正文原字符串与对象键顺序相等，34节点除该时间外其它字段全等，无新增或丢失；全store另有该API的fs_search_index.updatedAt、fs_sync_state.updatedAt/localRevision（38→39）及3个workspace_meta（base/project-revision/reload-link）的updatedAt变化。remote revision与clean状态未变，缓存完整API与维护前后原生draft.schemaProps.gatewayEditorDocument精确相等，21个原生整response相等。这是已审的限定缓存/本地revision变化，不能写成全库字节相等，也不从缓存变化推定后台业务修改；快照无法判定具体是哪次UI/cache调用造成这些记账变化。

本轮证据统一在 `Temp/sop-light-cleanup-20261020/load`，包括安装副本核验、失败/安全接续回执及 `resume-gate-2026-10-20T02-00-18-031Z` 下的catalog、UI、preservation-result和vfs-cache-diff-audit。加载和数据保全不证明实际模型效率提升或其它未覆盖业务通过；没有自动恢复业务运行。

## 上轮隔离验证记录（2026-10-20，ec152add0）

下表仅为上轮 `codex/sop-simplification-20261020` / `ec152add0` 的历史结果，包含当时尚存在的停止型 checkpoint，不表示该能力在本轮保留；其后主目录加载与活动核验单列，不叠加复跑或重叠用例：

| 检查               | 实际结果                                                                                                                         |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| MCP 全套 Node 回归 | 1030 通过、1 项原有跳过、0 失败；含原生保存、CAS、未知回执、发布和审批读回                                                       |
| Bridge 定向        | 7 文件、121 通过；含同 session 防重发、DB 显式确认、普通计划创建和未知原目标保护                                                 |
| UI 与 core 定向    | 21 文件、272 通过；含原会话选择、dirty/未同步普通 MD 可发送、原生证据和批次恢复                                                  |
| 持续开发           | Max/Mini 共 4 通过；一次真实运行时 send 各完成三组依赖目标、两次自动续接；原未知记录不变、SOP 网络请求为零，显式 checkpoint 仍停 |
| 工具发现与公开包   | 工具发现 30 通过、实际 CLI stdio/PDF/64KB 工件 3 通过，包导出 smoke 通过；无退役工具/参数                                        |
| Skills 与文档      | 11 Skills 资源检查、347 合同引用、内容/格式/链接检查通过；Skills 包初跑 118/119，唯一旧 dist manifest 失败在重建后单例复核通过   |
| 源码类型检查       | core 构建及 browser-safe 检查、Bridge 标准 strict 构建通过，未降低编译选项                                                       |
| 生产构建           | 50 个相关工作区包、Preview、Web API 与 Applications 构建通过；最终 Preview 和 Web API 已按最后提示清理重建                       |

上述运行时集成使用脚本模型与受控服务，不代替真实模型使用效果或业务验收；经理统计的用户确认另列。隔离阶段依赖仅安装于本隔离工作区，`node_modules` 非活动目录 Junction，当时未改活动 master、三份本地事实补充及用户 YAML/草稿/旧临时文件；后续维护另按活动证据记录。构建仍有既有包体积/动静态混合导入提醒；不把“已编译”写成“已加载”。

证据：`Temp/sop-simplification-20261020`、`Temp/locode-sop-simplification-20261020` 和 `Temp/sop-simplification-docs-20261020`。上述隔离阶段没有重放原业务、修改 IDB、发起原 ShenBi 继续或重启服务；后续维护的构建启停另见下节。

## 当前业务边界

2026-10-20经理统计已由用户确认验收通过：真实 user 消息08:38:08.673为“我用M登录已经看到了统计结果”；对应 AskUserQuestion `call_125905889c2b4a99a8690379` 于08:39:09.027收到真实 role=tool 回答，正文及 `metadata.data.answers` 均为“数据正确，验收通过”。该问答确认范围包括仅本部门、仅 APPROVED、人数/天数及明细一致、toDate边界不计入。此处记录用户M的实际确认，非Codex独立复算，也不代表其它身份、驳回/异常边界或全部业务结项。旧日期校验错误及直接API读取证据保留为历史，不再把它们作为当前经理统计待修复结论。证据统一见 `Temp/sop-simplification-20261020/load`。

最新维护基线为用户自主运行 c714a5d7 / 9d31c1ae：2026-10-20 UTC00:39:24.005Z（北京时间08:39:24.005）真实 completed/batch_checkpoint，257条metadata及119条消息持久，原SID不变。fresh备份包含9metadata、8sidechain、7child、14附件、26piEntries、827stage和21native。UI running=false/runtime=idle，permissions=0、queue=0、composer为空，VFS30项clean；本轮维护没有自动发送或重复继续。08:22的146条消息与当时未发送输入只作较早检查点，不恢复旧草稿或以消息数变化推定丢失。

### 主目录加载与现场保全（2026-10-20）

以下为上轮ec152add0的加载记录，本轮结果见 [本轮活动加载](#本轮活动加载与保全2026-10-20363e58878)。

主工作区已真实快进至 `ec152add0`。JDK17 core reactor install、background package、活动 `pnpm install --frozen-lockfile`、43个相关包及shell/Applications生产构建均成功；跳测安装/打包不算新增Java测试。四服务已恢复：8080/PID21980、3100/PID22480、5173/PID30688、8890/PID9168；原编辑页单次刷新后自动恢复登录，原SID和119条消息保持。当前客户端为 `ec152add0873-2026-10-20T00:52:35.282Z`。实际工具目录115项，create_plan保留，business_progress、专用plan read/stage及acceptancePlan已无。

维护前后独立比较确认：9metadata、8sidechain、7child、14附件、26piEntries、827stage、21native、正式flow和已发布API的canonical内容全等；session仅metadata中的clientBuildId、hostInstanceId、toolRegistryFingerprint三项运行标识变化。VFS正文和节点业务字段保持，缓存时间、本地revision及相关索引/workspace信息变化另留diff审计，不声称完整VFS缓存逐字节相同，也不从缓存时间推定后台业务修改。证据统一见 `Temp/sop-simplification-20261020/load`。

## 通用验收参考与历史覆盖边界

TestOnt02 本轮试点已由用户结束。以下场景保留为以后明确任务的参考，不构成本轮结束后的补测安排；未覆盖不补记通过，不为旧30目标或A03–A08追加验收代码。

| 场景             | 核对内容                                                                                         |
| ---------------- | ------------------------------------------------------------------------------------------------ |
| 只生成计划       | 六因素按需裁剪，普通 plan 实际保存/读回，不自动实施/发布                                         |
| 开发者自行执行   | 章节/编号可选，可修改、跳过或关闭指导，无绑定/摘要校准                                           |
| 明确委托连续工作 | 沿原 session 完成研发、审核和测试，不先 bind、不逐批等继续、不自动回写每次进度                   |
| 审核约定         | 明确要求人工审核时等真实决定；没有额外阶段政策不阻塞已授权或无关工作                             |
| 计划更新         | 由人维护或按明确任务在约定节点更新；完整 Read、人工正文保护、原生保存/读回                       |
| 计划保存失败     | 保留该任务未保存事实，不重做业务成果、不阻断其它授权工作                                         |
| 中断与继续       | 原身份/app/engine/session及执行记录保持；用户继续才运行，只核下一任务相关材料与未知原回执        |
| 安全边界         | 通用 BatchProgress/实际验收/权限/CAS/原生未知目标保护保持；不清历史、不重放未知业务              |
| 退役面           | 专用计划、机器需求解析/分配、API工单冗余需求ID、模型停止入口及专门checkpoint界面移除；无兼容指导 |
| 连续推进         | 普通进度更新不终止当前运行；完整委托内不按固定小批或诊断次数暂停，相关真实阻碍除外               |
| 当前任务         | 历史记录不迁移不删；无关新请求不受旧账本控制，不全量扫描后再工作                                 |
| 安装副本         | 已备份11目录717原文件，并用现有sync替换；721文件规范化相等，未管理内容保留                       |
| 分发与入口       | create_plan 和普通文件读写保留，旧特殊工作台/命令不回归；资源与调用方检查按受影响包执行          |

自动化使用 owning code/test 夹具，不从 document 加载运行输入。源码资源检查、目标回归、类型/构建、browser/export 边界和真实浏览器/模型结果分开记录；跳测 Maven package 不是测试通过。本轮只在原运行已停止的安全窗口维护并正常刷新恢复，没有运行中HMR或自动续跑。

不再要求退役绑定/自动双保存的故障矩阵、MD映射覆盖或两个自然迭代作为计划功能结项条件。已有未知原操作仍按真实原生合同处理；这些记录不能为了删机制而删除。应用领域未覆盖边界保留历史事实，本轮不再补测，也不因 SOP 简化补记通过。

## 历史现场与检查证据

以下按原日期保留，描述当时实现、加载和验收，不是本轮需要重做的机制或继续前条件。旧 A03–A08、绑定和自动同步覆盖项以本轮矩阵及当前 backlog 收敛范围为准；未通过业务边界仍未通过。

2026-10-20 08:22 新原会话 run_72bae186 / trace_026e4833 于 UTC00:22:20.560 正常 batch_checkpoint，并有持久化事件；当时UI无活跃 child/权限，当时有未发送输入，保留该时点证据、不按此恢复旧输入。该时点独立备份为 146 条压缩后消息、9 metadata、8 sidechains、7 child、13 附件；真实账本为 17 completed、7 in_progress、3 pending、3 blocked（总 30）和 21 需求。历史 19 completed 是当时保存/结构层观测；新工件版本使冻结快照失配，不得恢复旧账本或改写成业务通过。新原会话包含用户自行修复后的结果，本轮仅只读保全，当时页面复测未由模型陈述替代；最新用户确认见当前业务边界。

2026-10-20较早经理统计分层结果（历史）：用户确认已登录经理M；当时手动测试报fromDate/toDate校验拒绝，由用户直接交原ShenBi处理，页面验收保持未通过/待修复复测。Codex没有重复发送修复或修改业务。根独立身份读回为Ugo4divy，统计API明确传入fromDate=2026-10-01/toDate=2026-11-01时HTTP200/code0：byType为PERSONAL人数1/3天、SICK人数1/5天，byPerson均为测试申请人、各1次；分类型查询相符，11月区间两数组为空。直接API结果不证明页面入参、渲染或全部部门/状态排除规则通过。自动日期填写后的空表/参数拒绝保留为操作证据，不据此确认绑定或平台根因；当时实际错误覆盖更早口头正常反馈；后续用户正式确认已另列。证据在Temp/locode-p088-plan-receipt-20261019/manager-statistics-20261020的api-baseline.json、api-filter-checks.json、formal-definition.json及runtime-empty-state.json。平台P088/P089合并验证与既有详情/审批通过保持；此段仅保留当时统计页面及其它未验收业务的未通过边界，旧A03–A08机制/迭代矩阵不作为本轮精简功能的义务。

2026-10-19 18:56本批核验：trace_183c0408/run_97adda6d真实终态为18:50:37.476 batch_checkpoint，1687 metadata，171消息同刻持久。四个目标新鲜原生读回及独立账本复核通过：统计页7条、审批记录表draft 5条/metadata 5条/physical 8条；模型正文6/6/10为去重前口径，不据此累加。最终检查保持完整9列、4索引、主键/关联键和物理身份义务，四目标冻结expected/指纹不变。30目标顺序/scopes及21需求完整对象相等；原计划绑定内部unknown/pending未改。新消息真实工具仅TodoWrite、ToolSearch和三层db_read_context，无业务/DDL/工件提交调用。

当前19 completed、5 in_progress、3 pending、3 blocked；四个旧concern文本仍逐字保留，无resolveConcern审计，不能按模型汇总写为备注已清。当前仅证明保存/结构层，未证明经理真实统计、完整业务闭环或物理约束/触发器/运行时行为。原UI已核idle、无活动child/权限/输入，未自动续跑。证据：master-merge-1810/after-sop-batch-1850-agent.json、after-sop-batch-1850-summary.json、after-sop-batch-1850-ui.json。

2026-10-19 18:33维护验收：P088/P089合并提交 `428ff1bcbb03` 已推送master。core install、backend package、活动pnpm frozen install均exit0（前两者跳测，仅为构建证据）；受影响editor-ui4/Gateway2/ontology1/ResourcePublication1共8文件87项全通过，shell与preview两个标准生产构建均通过。原248项定向修复源码字节未变，直接复用既有结果，不重复计数。四服务恢复，正常刷新自动恢复原登录，实际TestOnt02快照/contents/formalflow及Agent代理均成功；clientBuildId以428ff1bcbb03开头。

保全：维护前后原160消息逐条相等，8元数据/8sidechains/7历史child/11附件、827stage（含原unknown）、draft links、revision1268快照/21工件及正式flow v1全等。session差异仅clientBuildId、hostInstanceId、toolRegistryFingerprint和projectName字段；两条工作区界面记录只更新时间，不声称整个session或工作区逐字节相同。UI导出ZIP中的messages是脱敏摘要，完整160消息另存before-agent.json/before-full-session.json；未把ZIP当完整IDB账本。

业务分层：用户确认详情数据显示与审批通过。原ShenBi恢复统计body并正常停止后，根独立正式定义读取200/code0，page/structure与当前草稿相同，正式URL表单/两表/日期输入和清空通过。管理员日期查询实际HTTP200/业务708，说明当前身份不满足部门经理规则，未作为成功聚合或A/M/B验收；经理M的已通过申请聚合、筛选及数据范围仍待真实测试。未猜测凭据、扩权、提交申请或再审批。证据为Temp/locode-p088-plan-receipt-20261019/master-merge-1810中的各result、formal-stats-comparison.json、stats-administrator-readonly-query.json及两张恢复截图。A02其余边界和A03–A08保持未完成。

2026-10-19 16:49：SOP非阻断修复已加载，并在TestOnt02原ShenBi会话实测通过。原会话正常完成3次模型请求、2次TodoWrite账本读取和1次checkpoint，工具全部成功，以batch_checkpoint正常结束；新trace为trace_dc4b433a-cdc4-402c-9f32-39c51df963c1，110条metadata。原131消息保留为新138消息的完整前缀；21需求、30目标的冻结内容及任务状态保留。运行重核更新了校验时间与部分重试计数，不宣称整个账本逐字节相同。原计划未知stage、pendingPlanSync及21工件/正式flow v1保持，未重放或提交业务。用户40字及61404字节原图片草稿已恢复，未由Codex发送。

已验证范围：隔离定向229/229与独立P089 19/19（共248项，不重复累计P088旧179或其中53项）；原完整shell106/preview154根类型检查及两个实际生产构建通过。将4个改动产品源全部纳入严格同图时，shell766→766、preview774→774，新增诊断0，存量问题完整保留，不表述为全源码严格检查通过。额外Bridge源别名/composite配置试验不构成标准包构建通过证据。core install、backend package、活动frozen install成功；跳测打包不当Java测试。实际浏览器单次PNG粘贴只新增1附件，复测附件已移除并保留用户原1图。证据统一在Temp/locode-p088-plan-receipt-20261019/minimal-nonblocking-load的preservation-result.json、verification-result.json、real-paste-result.json和verified-original-session.png；方案为同父目录sop-nonblocking-repair-plan.md。 本轮方案：修正MD回执误走API专用resolver，取消计划同步对send、TodoWrite及无关工件操作的全局前置；原unknown仅保护同一真实计划目标，原stage只读回执及其它工作继续沿既有权限/CAS。复用已有账本、状态与锁，不增加修复按钮、MD负证明、队列或SOP状态机。通用兜底建议限于未来复用上下文整理能力，不删除原请求、回执、账本或未消费输入来消除错误；本轮未实现该按钮。数据库默认稳定，不例行探测。业务T06/T07/T08及A/M/B闭环仍按真实结果单独验收。

2026-10-19 15:33故障核对：原run在15:29:35.848真实task_stalled，131消息持久；15:19:14原计划commit的MySQL CommunicationsException/EOF、rollback failed和15:19:44连接创建失败已从后台日志确证。原MD update stage的独立operation GET虽HTTP200/code0，status仍unknown，不能写为提交失败或恢复通过。P088自动计划恢复先进入仅新建API的resolver而被类型限制拒绝，旧mock未覆盖真实MD类型；正准备只读回执恢复及集成回归。P089用户图片粘贴重复附件正在隔离回归。当前仅保存原131消息/6metadata/fullstage和原回执；未清IDB、未重放、未刷新/部署、未发送用户图片草稿。按用户条件SOP及自动续跑暂停，服务保持；离线候选或后来只读请求成功均不解除暂停。证据 `Temp/locode-p088-plan-receipt-20261019`，候选验证结果后续按实际补记。

2026-10-19 11:58正式PC入口验收：原生根ModuleInfo回读pageCode=7ed4be7eb6382b45bffd5f56830ff658、lastUpdate11:51:14，确认ShenBi菜单提交已落库。runtime菜单对补入的未直接授权祖先会清空pageCode（UserAuthManagerImpl.completeModuleTree），不能仅凭runtime父项缺字段误报保存失败或自动扩权。正式PC定义200/code0；无draft参数的真实页面显示“新建申请”，点击打开“新建请假申请”的类型/起止时间/事由及提交按钮，取消关闭通过。仅管理员界面检查，未提交，不证明员工/经理/人事权限或闭环。首页GET/appSetUp与实际根入口仍指旧mobile，确认为P087能力缺口；已提供现有PC直达路径，不重建页面。证据maintenance-1114/navigation-formal-review-1155.json、raw-menu-root-1157.json和formal-pc-new-leave-dialog-1156.png。ShenBi11:58:13.232正常batch_checkpoint、98消息持久；11:57收尾纠正已实际消费，ToolSearch循环已止，保留原账本。

2026-10-19 11:43维护后核验：P086已加载并提交推送`11610dc16`；活动75/75、两个完整前端strict/typecheck和生产构建通过，原严格选项及106/154检查根保持。后台core安装/打包与活动frozen安装全0，跳测不算Java测试。四服务恢复后，两前端loginConfig200/code0、3100health200/ok、真实TestOnt02快照200/code0/revision1223。原293消息正文、6计划/队列元数据、7历史child状态、14草稿与正式flow v1全部对象语义全等；整个session记录不全等，仅正常reload引起的clientBuildId/hostInstanceId/topUnit三字段变化已独立列明。原绑定owner保持Toftxj8v，错误host已改为同owner，未写任何角色/授权或业务工件。11:41:49用户指定请求已在原会话正常发送，真实模型upstream200与Read/Grep成功，原预检阻断已跨过；新建正式入口与A/M/B业务仍待验收。证据maintenance-1114/preservation-result.json、after-owner-context.json、fix-commit-push.json及frontend-validation。只读批量回读曾误用对象包装得到not_found，保留原响应后按实际JSONArray合同纠正并核14/14，未发生业务写入。

最新现场限制（2026-10-19 11:29）：用户已恢复SOP工作，但外部A/M/B测试因缺少新建请假入口暂停。维护前TestOnt02快照HTTP200/code0、revision1223，15原生对象完整读取成功；数据库历史暂停不作为当前自动续跑依据。PILOT-086的错误host租户也导致11:02/11:03计划绑定模型前拒绝，原绑定owner仍正确，禁止重绑。原会话293消息、6元数据/91条applied输入及15原生对象、零outbox/冲突、空输入/无活动child已封存；实际IDB备份是指定记录子集，TraceZIP不是完整账本。11:29远端11文件及审阅修复9文件已逐写rawCAS/四端口零监听装载，独立回执保留；原停服即时检查曾见退出中的监听，随后fresh核六旧PID全部退出且端口零才执行源装载，没有重放停止或loader。当前按要求重建与跑活动检查，服务/原会话恢复及真实角色保存仍待；不将隔离75项、两个完整严格候选检查或跳测构建当业务验收。

所属领域：sop。状态：第一期实现已接线，集成与真实试点分别待核定。更新日期：2026-10-19。本文件维护验收矩阵，不预填现场长期模型通过；本期命令、结果、限制由 [执行计划](../process/01-sop-phase-one-plan.md)最终记录。遗留见 [backlog](../backlog.md)。

2026-10-19 08:24续接核验：用户已确认IDE修改完成，协同暂停解除，根于08:24:22从同一原session正常GUI继续；原99消息及83条applied输入保持。当前HEAD `d10053990`，fresh工作区HTTP200/code0、revision1030，三类发布状态HTTP200/code0，界面已稳定。下一批只先核“我的请假”弹层修复、依赖只读API正常发布与真实页面读回，之后继续其余功能。以上仅证明恢复入口与原生读取，不据此补记任何发布、UI功能或业务测试通过。

2026-10-19此前现场检查点与协同暂停：用户当时选择等待其他IDE修改完成再继续SOP集成，状态为paused_waiting_for_ide_changes，后续开发、测试及自动续跑暂停。自动监控当时PAUSED、实际UI idle；原session99消息及输入队列83条全部applied/pending0已实际核定。原生提交revision1028保存submit/detail/PC我的请假；发布状态只证明这些是当前草稿，my/todo/stats/approve/reject/detail及三PC仍unpublished，submit仅旧版本published而当前modified。08:02:48真实8890草稿浏览器渲染成功，但点击新建申请后dialog数0；实际my请求`/apis/locode/dde/run/ad68291ae431b406199080?pageNo=1&pageSize=20`为HTTP200/业务604“接口不存在”，不是列表数据通过。证据为Temp `locode-services-20261019/pc-my-first-runtime-check.json`、`pc-latest-readback.json`、`dependent-apis-readback.json`及`post-hmr-native-status.json`；未实际发布或执行请假/审批业务写。

外部IDE/Agent变动于08:04:49触发HMR/client_abort，原压缩96消息及1条待消费补充保留。08:06:57根正常GUI从原session续接，08:07:23再次HMR；新trace `2065449c-4180-4df7-821e-1a28aa69e7c5` / run `a35892a4-14a6-48eb-8c01-e43a042514f7` 于08:07:25.109真实agent.run.failed、stopReason=interrupted，末尾99条checkpoint已持久。当前数据库及原生读取HTTP200/code0，不能把此次协同暂停归为数据库故障。待恢复后实际验证PC顶层弹层打开/关闭、待办原flowInstId关联与翻页、统计yyyy-MM-dd和列渲染、submit审批链快照及残余包装收敛、approve/reject历史字段和流程/业务双终态，再发布并做独立身份运行；不得将静态发现、preview或管理身份读取扩大成正式A/M/B通过。

2026-10-19启动与续接实际核验（07:53–07:55）：四监听为8080/PID33208、3100/PID18320、5173/PID35348、8890/PID13428；后台直连及两前端代理loginConfig均HTTP200/code0，3100 health为HTTP200/ok。正常GUI刷新恢复原token，原session148消息及79条applied输入已只读备份；浏览器TestOnt02快照HTTP200/code0、v2/revision1013，耗290ms；原计划只读POST及submit/approve/detail原生GET均HTTP200/code0。fresh结构分别为21节点/20边/3Script、8/7/0、3/2/0，不当新增保存或业务通过。07:55:03根按用户授权在原session正常GUI显式继续一次，当前恢复准备/working仍不等模型请求成功。数据库若再次中断则按用户条件暂停整个工作。T06/T07/T08以真实保存、独立回读、发布和运行分别取证；当前没有新增业务通过结论。API采用最少原生组件、尽量少用必要业务Script，非功能校验交平台及组件承担，不再按零Script或业务图重复保护分支验收。

10-17暂停收尾的独立校准：只解析monitor游标558之后的metadata，原trace末尾共1281行，SHA256为`9448E4149B825F2005177A10F92F02B8384899B8406BEA77C82B36A413EFFBC2`。第1274行为10:31:16.344 user-stop，第1279行10:31:16.405真实agent.run.failed/Stopped by user（CLIENT_ABORTED），第1281行10:31:16.836持久148条检查点；旧运行中索引不再代表活跃。特定IDB记录备份`actual-session-ledger-queue-before-pause-1031.json`保存于停止前，仅含146消息而非最终148或完整IDB账本；其中两条纠正均已10:26:50.946标为applied，关联原run及同一model请求。第二个Edit实际tool.execution.failed，后续读取不等保存成功；恢复须核原生结果。DB快照超时触发的整轮暂停、输入消费、模型停止与业务验收分别记录。

2026-10-17用户明确恢复试点，昨日额度暂停已解除，原HTTP429终态及99消息历史保留。今日四服务已启动，P081–083/P039包含在当前master与运行依赖中；原会话已通过正常UI续接并保存100消息，但在首模型请求前遇ER测试文件触发的Vite重载，未观察到该run根终态。PILOT-085另确认远端MySQL主库不可达、连接池为空，public登录配置200未作为业务就绪证据。用户选择恢复现有数据库/网络后，原Java PID17548自然补建8条连接（09:53:09–09:53:26），09:54:59 Hikari等待由4归零；09:56前原浏览器实际GET `/apis/locode/app/workspace/TestOnt02/snapshot` 返回HTTP200/code0、mode=v2、generation=0、revision=1009，原页面、计划正文和云同步恢复，环境与原生读取恢复通过。本轮未改配置、重启服务或重放未知操作。09:56:48.183正常UI在原session显式继续一次，进入trace `e1931665-7664-48c2-98b8-b656e29b9b2b` / run `f7ad9be2-1c0a-4c2b-bd5a-bcde56345974`；当时只见启动/委派决策，首模型请求及T06/T07/T08业务运行验收仍待，不能据此宣称完成。故障及恢复dump分别封存在Temp `locode-resume-backend-wait-20261017-0949`，原故障与前run无根终态事实保留。构建、保存与真实业务验收仍分别记录。

2026-10-17 10:05续接覆盖：原数据库与原生读取保持已恢复。10:04正常UI已回到idle；同tab导航记录证明09:59:32.124发生页面reload（timeOrigin=2026-10-17T01:59:32.124Z），非本轮根代理调用，Vite日志无对应新HMR记录，来源未知，不推定为源码缺陷。第二次续接trace e1931665仍仅5条server metadata、client索引running，未见首模型、业务写或根终态，不将其认作当前仍活跃，也不补写failed/completed；原101条检查点保持。10:05:23根按既有授权在原UI从同session第三次明确继续一次，当时正在准备；随后实际trace_23d9d401-6d01-4d1e-832e-a9be22c32eea/run_a4ececa7-830c-4713-8dd1-e3977089f47d于10:11:53.220进入turn1，10:11:53.468发送glm-5.3模型请求，10:11:55.168上游HTTP200、.174收到首个message_start；10:13:27起真实TodoWrite及Read已执行，原检查点到107条。恢复校验约367秒，期间元数据读取及工作区提交处理栈有变化，不定性为死锁；未知提交仍不得重放。最新游标以monitor实际为准。此前中断证据保留，环境恢复和显式续接均不等于T06/T07/T08业务验收完成。

此前当前分支合并验证：Java53、P083原范围前端128、结构化提问87项分别通过，重叠不相加；后台JAR、3100和8890生产包构建通过。当时5173生产构建在严格检查阶段被既有PILOT-039的144项诊断阻断；合并前后只读CompilerHost逐项对照新增0、移除0，基线证据保留在Temp `locode-pilot-master-merge-20261016`。

用户随后将PILOT-039提升为P2并授权修复。原完整`@shenbi/locode-shell type-check`现为144→0，5173生产构建和3100生产构建通过；strict、exactOptionalPropertyTypes、noUncheckedIndexedAccess仍全为true，原源码/测试及引用依赖检查范围保持，未改tsconfig或依赖声明。相关8包构建/类型检查与Core/Node浏览器边界通过；Core相关201/201、MCP全量1058通过/0失败/1既有Windows符号链接权限跳过。新增18项已计入上述范围，覆盖显式undefined清空、键存在性/结构克隆/指纹、原生正文缺失诊断、零重放及false/0/null投影；不累加作者和独审的重叠结果。证据在Temp `locode-pilot-039-strict-fix-20261016`。构建仍有既有大chunk提示，未放宽类型或包大小阈值；当时四服务与真实模型保持暂停；10-17已按上述证据恢复，以上代码检查仍不替代业务运行验收。
## 计划旧提交异常收尾（2026-10-20）

仅扩展既有原生resolver的单份plan更新范围；普通Edit、人工保存、执行账本和继续执行路径均无新增检查。最初候选中的当前正文/模块/版本不变和前端重复读取条件已删除，不是待实现工作。

隔离Java集合72/72通过，末次范围/NPE短路微调另复跑其中29项并绑定前后源码hash；MCP新版由当前源码构建，全套1054通过、1项既有跳过、0失败，62定向属于全套子集；完整MCP源码严格noEmit通过。反例覆盖人工先改计划仍能封旧操作、迟到原提交被拒、原事务先成功、封闭回滚、历史缺失、认证变更及响应丢失仅GET。成功路径只复用原GET/一次既有resolver POST/独立GET，不新增当前文档或snapshot读取。首次全套因隔离缺依赖/产物失败的4项，在补齐隔离依赖及当前源码构建后已复测通过，旧日志保留不累计。

证据位于 `Temp/plan-native-unblock-20261020/backend`、`frontend` 及 `Temp/locode-plan-unblock-20261020`。该时点只有隔离结果，不以日志中待绑定的committed JSON冒充服务器回执；随后现场结果见下节。

## 计划历史写入阻塞的现场收尾（2026-10-20）

用户已结束 TestOnt02 试点。本次只加载通用修复 `25c9a2d932d00581efb4f01f4574da8b038aae75` 并处理单条历史提交，不继续业务、不编辑计划正文、不写试点验收代码。该修复复用既有原回执、完整历史与事务封闭接口；普通 Edit、人工保存和账本路径未增加检查，不要求人工修改后的文档仍是旧版本。

维护在原运行自然结束并保存144条消息后进行。规定 JDK17 core install、backend package、活动 frozen 安装、52工作区及三个前端构建、11目录/721文件Skills规范化同步均完成。活动MCP定向62项、native-write guard 14项通过；62项是隔离全套的子集，不加总。`03b-affected-java-tests.log` 实际为 Tests are skipped，不能按脚本结果中的 mavenTestsExecuted 标记算作新增Java测试；实际Java回归证据是上节隔离72项及末次29项子集。原日志及更正均保留。

加载后原SID/claude引擎恢复，144条消息、827条stage及已采集原生内容全等。逐项接受的差异只有session三个运行标识，以及三个UI持久记录和一个project-revision缓存的updatedAt；记录值未变，不宣称全库字节全等。四服务实际监听为8080/PID22512、3100/PID20156、5173/PID6868、8890/PID18592；正常刷新自动恢复登录，30文件clean、0saving，未自动续跑业务。用户YAML、pilot-project.md及旧codex-reviewed.tmp原字节保持。

根随后通过原UI发送一次严格限定的技术收尾任务。真实trace `trace_1a7c20af-7278-497b-80d9-1ab270b33283` / run `run_024866e8-36fb-4739-879b-c8ba2484c512` 共192条metadata，UTC06:38:55.613正常 `agent.run.completed/end_turn`，06:38:55.661持久154条消息。仅ToolSearch一次和既有resolve_uncertain三次真实成功调用：只读→一次显式封闭→只读核对；没有TodoWrite、业务commit、发布或新stage。

独立后台原操作GET返回HTTP200/code0、status=`not-committed`、fenced=true，resolvedAt=`2026-10-20T06:38:36.514Z`、resolvedBy=`Ulu2vldq`，原operation/transaction/client/baseRevision1258/generation0、fileId和冻结请求digest均匹配。原本地stage `locode-stage-mvexbht0-21c2d3c5aa53e` 为既有终态 `closed-not-committed`；仅state、updatedAt、workspaceResolutionPending及workspaceNotCommittedProof变化，原preparedRequest、payload、authContextHash、error、steps及workspaceCommitPending原值保留，其它826条stage和顺序全等。原144条消息为154条的完整前缀。采集原生内容仅projectRevision1346→1347变化，workspaceRevision1286、计划正文/版本及业务内容保持；原回执封闭阻止迟到旧请求，不重放旧正文。无需为证明可编辑而再写计划。

证据统一为 `Temp/locode-plan-unblock-20261020/load`：fresh-before备份、原始load/resolve-preservation-result.json及逐项根审、after-original-operation-receipt.json、after-original-stage-close终态备份、original-stage-closed.png、one-shot维护目录。原比较的reviewRequired和跳测日志不覆盖；真实原回执和UI结果分别保留。

当时复盘三项方向仅分析未实施：错误中提供已授权开发者可用的原回执引用；统一真实MCP输出与既有上下文去重格式；收敛数据库异常日志的超长正文。现有公开文件读取已去除重复docContent，不能再列作未修缺陷；后续用户明确委托的最小实现见下节。

## 三项通用最小修复（2026-10-20）

以 `296b3c8a4` 为基线，在 `D:/wt/shenbi-common-minimal-20261020` 隔离修改，不继续试点业务、不写试点验收代码、不增加状态/恢复流程/兼容解析。产品范围仅MCP安全引用与共享错误文本、Bridge复用该错误、RuntimeTools两行JSON格式，以及后台两个标准Boot日志属性；没有新增Java生产代码或依赖，未修改用户YAML。

- 未知写：同应用保留原stageId，错误提供既有原回执读取工具及适用范围；不同应用不披露引用。保留原owner/后端权限、不返回原正文/凭据，不重放未知写。原生写保护15/15通过；MCP恢复62项和stage仓库9项属于全套子集，不另加总。
- 去重：真实嵌入式file_read输出直接进入既有资源投影。旧缩进输出已在新回归上复现duplicateBodyOf缺失，紧凑JSON修复后通过；原完整消息、data、内部原生正文保留，来源移出上下文及revision变化保留全文。contextProjection/runtimeTools共30/30包含在MCP全套；既有file-read/mcp-resource投影25/25另通过。未改变核心去重/失效规则，不推算真实模型净耗时或token收益。
- 日志：`SqlParameterLoggingTest`真实JUnit3/3通过，显式 `-DskipTests=false`；读取实际console/file配置，以框架真实异常验证约1 MB参数及换行、root/cause栈、普通message打印和普通多行日志。输出省略参数行，SQL模板、异常类型/代码位置保留，异常对象及原SQLState/errorCode不改。首次测试编译失败已纠正，原失败日志保留，不算通过。

最终共享MCP全套1056项：1055通过、0失败、1项既有Windows符号链接跳过。当前隔离MCP和Bridge源码构建通过，Bridge必需CSS已随构建复制；未写活跃工作区产物或共享依赖。必要回归均运行真实拥有代码，不从document加载夹具。独审分别确认日志属性单向引用、Logback不会追加未过滤异常栈，以及同应用引用不改变提交权限。

隔离阶段缺少Vitest入口、MCP dist和core第三方依赖的尝试未执行断言，不计通过；补齐仅隔离只读依赖链接、构建当前隔离MCP后上述测试通过。证据统一为 `Temp/shenbi-common-minimal-20261020` 的context-dedup、receipt-reference、logging和combined目录。未启动模型/服务、执行业务API或重放原操作；源码合并推送与运行加载分开记录，不把代码验证冒充试点业务验收。
