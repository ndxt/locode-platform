# SOP 工作与试点问题清单

更新日期：2026-10-15。状态：第一期实现、自动化及本地入口/资源验证完成，TestOnt02 真实试点进行中。方案/执行及本轮测试结果在 [实施计划](process/01-sop-phase-one-plan.md)，当前合同在 [contracts](Description/contracts.md)。不将历史隔离测试或构建自动视为新流程现场验收。

## SOP-01 第一期集成与真实持续开发验收

类型/状态：待验收。当前事实：普通MD模板/六因素指导、plan read/stage、root计划绑定、IndexedDB完整batch与pendingPlanSync、原会话索引和Web Locks保护已实现；旧工作台/命令/JSON计划合同已移除。

已完成范围：本地Node Agent构建/更新，IDE入口及真实Skill/模板读取，Browser-stdio定向协议、公开导出、确定性故障及并发恢复回归，以及 TestOnt02 部分真实 Max 续接和原生层核验。未完成范围：Max/Mini各自完整真实模型多批及实际业务刷新/中断恢复、长期运行最终结果；其它环境发布未在本次执行。本文件不预填长期压力通过。

下一步：固定真实计划/任务与当前授权小切片，按 [testing](Description/testing.md)核工件及MD两次保存、未知只读原receipt、手工修改、重复send和原会话继续。先确定性故障注入，再实际Browser/模型；不重放历史业务。

验收：至少两到三批、两个实际相关领域，逐批真实保存/读回/verify后持续推进；MD失败只补同步；无双派发/unknown重放；身份/原engine/session保持，暂停由用户继续恢复。背景/任务变更冲突可评审，原证据/pending不删除。

代码：[计划服务](../../locode-www/vendor/claude-lib/packages/locode-mcp/src/businessProgressService.ts)、[本地绑定](../../locode-www/vendor/claude-lib/packages/locode-bridge/src/locodeBusinessProgressStore.ts)、[runtimeHost](../../locode-www/vendor/claude-lib/packages/locode-bridge/src/runtimeHost.ts)、[Skill](../../locode-www/skills/locode/SKILL.md)。

## SOP-02 双核心试点与内容维护

类型/状态：TestOnt02 首次试点进行中，双核心完整验收待完成。当前事实：指导模板及恢复机制已有实现，没有两个自然迭代的净收益证据；两个自然迭代的成本对照仍待记录。

下一步：选择真实模块/存量迭代，同时使用裁剪指导和连续开发，记录指导/MD维护/失败返工/续接/模型环境成本。总体关联仅正文ID/链接，独立局部计划允许；无本体/跳过建议仍可专业开发。

验收：两个迭代无新增严重遗漏/权限问题，维护负担可接受，实际成本/收益可解释。未取得指标不判净收益，采纳率和勾选数不评分；无改善先缩提示或停止扩展。

## TestOnt02 试点问题与改进清单

本清单保留本次试点发现的平台问题、用户反馈、使用问题、业务交付缺口和修复成果。编号长期保留；问题解决后更新状态和证据，不删除条目。以下时间均为北京时间，最新加载及活动回归事实更新至 2026-10-15 21:12:52；63 个编号不表示 63 个待修代码缺陷，也不表示全部关闭。PILOT-026 已现场覆盖运行中追加入队、加入同轮请求，以及 checkpoint 后未消费消息在手动继续后加入下一 run；其它恢复边界仍待覆盖。18:38:46 停止的 fb06 run 与 240 条消息持久化记录保留为历史。19:11 同一原生 ER 已保存两表三层、13/9 列及 1:N 并独立回读；20:16 的 16 文件加载、重建及活动回归完成后，服务已恢复。20:31 原生本体评审确认、20:32:37 发布 v1 并独立核 scope；20:33:52 ER Fit 后立即保存及重开保持 50% 视口，058/060 对应现场缺口已验收。20:35 原会话新 run 随后因 HTTP 429 失败，20:56:08 手动压缩后的 86 条消息及原计划、已发布 v1、本轮 ER 已备份。062 九文件于 21:09:58 受控加载，21:11:40 三步构建/安装成功，21:12:52 活动 JDK17 回归 79/79；四服务仍待恢复，业务现场待验。3 个旧锚点 drift、本体 7 项 action、API/flow 运行及 T01–T11 完整业务验收仍未完成，063 三个移动页面的交付缺口保留。

用户最新明确授权 Codex 使用 computer-use 接管原 ShenBi 界面，先修复已发现问题，再按已确认计划完成 T01–T11 一轮测试，修复发现的问题后复测。先闭环 T03、T05、T06 依赖再进入后续阶段；用户进一步授权交互决策采用推荐方案继续；需要逐次确认的安全敏感授权仍按具体动作处理。两表六个原生层结构及同 ID ER 关联保存已核验；本体原生草稿经 v29 修正后已评审发布 v1，六 API 仍为草稿且运行未验收，不能宣称总体完成。

状态口径：**已加载**指本机活动代码已更新；**现场验证**必须有真实模型、UI 或原生回读证据；**待验收**仍保留未完成项。正常权限、身份、冻结范围、CAS 或验收保护不记为平台故障。用户咨询单独记录，不自动扩大为实施授权。

### 已修复的平台与引擎问题

| 编号 | 来源和问题 | 处理与当前状态 | 验证和剩余工作 |
| --- | --- | --- | --- |
| PILOT-001 | 用户反馈：助手模式创建的计划类型和黄色图标不正确 | 专用 `create_plan` 路径及 `docType=plan` 支持已加载；原计划类型和图标已现场修正，正文保留 | 原生文档类型和文件树、过滤、标签页已核验；新模型从零调用创建入口仍待现场验收 |
| PILOT-002 | 用户反馈：界面显示内部工作区路径，不便阅读 | 已改为项目相对路径显示；内部 `/workspace/` 路由保留 | 本机 UI 已验证；后续观察附件、恢复和工具结果显示是否一致 |
| PILOT-003 | 监控发现：短工具名和计划关键词检索不充分 | 已补工具检索关键词，未增加可执行别名 | V1、V2；后续统计真实误选和重复检索，不能把模型正文当已执行工具 |
| PILOT-004 | 监控发现：中文依赖编号末尾标点导致识别失败 | 已修正依赖解析 | 14 项服务与 21 项宿主测试；属于 V1，不重复相加 |
| PILOT-005 | 监控发现：本体发布被错误引导到 `api/flow` 发布工具 | 已修窄 Skill 指导和发布工具描述；草稿评审、生成、发布分别说明 | 24 项 publication 与 4 项 Skill 测试；现有 Agent 仍无原生本体发布工具，T03 见 PILOT-030 |
| PILOT-006 | 用户反馈：权限下拉菜单选项点中了下方输入区 | 已修复下拉布局与展开自动滚动，已加载并完成 UI 验证 | V4：25 项测试；中英文长选项、面板顶部和底部均验证 |
| PILOT-007 | 用户反馈：运行中 Ctrl/Cmd+Enter 可能丢失输入草稿 | 已加忙碌态快捷键保护，保留草稿；后续运行中追加入口亦已加载 | 原 6 项 DOM 回归及 38 项关联测试保留；追加消息的实现与真实现场待验收范围见 PILOT-026 |
| PILOT-008 | 现场事故：更新 Skills 触发 HMR 并中断运行 | 已加载 Skills 虚拟 manifest 热更新保护；09:23 由 Codex 应用 Skill 文件触发的事故已确认 | 10 项 hook 测试与真实 Vite watcher/WebSocket 集成；原会话 146 条消息已恢复；运行中仍不改活动源码或 Skills |
| PILOT-009 | 用户反馈及事故恢复：刷新后没有自动选回原会话 | 已加载当前会话选择恢复；按本标签、原生用户、应用和引擎定位，并校验原记录 owner | 18 项新增、23 项关联测试；受控刷新后选回原会话，未自动发送或恢复执行；未单独实现租户字段隔离 |
| PILOT-010 | 用户要求：调整子代理、思考和强度控件顺序 | 已改为“子代理 → 思考 → 深度”，保留原配置值 | 38 项关联 UI 测试与浏览器验证；运行中的禁用保护保留 |
| PILOT-011 | 用户反馈及网络事故：瞬时连接错误后容易整轮终止 | Max/Mini 主代理和子代理已加载 5 秒、10 秒、之后每 20 秒的网络退避 | V1；同一 request/run 不重放工具，已有语义输出后不自动重试，子代理仍受 maxRunMs 限制；新真实网络事故下的完整自恢复待验收 |
| PILOT-012 | 监控发现：同资源多表的旧 pending 目标可能发生歧义分配 | 已加载 DB 分配歧义保护，保留原目标义务和阻塞原因 | 38 项 DB、4 项 Skill、2 项 append 合同测试；不是清除旧无效目标或自动完成验收，见 PILOT-020、032 |
| PILOT-013 | 现场缺陷：仅修改计划“进度”字段却触发任务意图变更 | 已将“进度”按非意图字段处理，实际目标、依赖、验收变化仍受保护 | V1–V3；旧绑定已冲突时仍须正常审阅和用户许可，不自动接受新 hash |
| PILOT-014 | 现场缺陷：计划冲突在 send 前置检查处阻止模型进入恢复流程 | 已加载精确冲突恢复入口；允许读取、讨论和审阅，写入与委派继续检查原 root 身份 | V2；11:28 真实模型已启动，11:33 原生计划读取、11:34 用户许可后的 bind 成功；未知回执、所有权及 Web Locks 不降级 |
| PILOT-015 | 用户要求：用“重试/继续”代替长恢复指令 | 已加载宿主恢复上下文；先读原账本，再保留全量需求追加局部工作，不因 checkpoint 自动要求重绑 | V3；13:32 用户“继续”后登记 6 个规范 DB 目标成功，21 条冻结需求保留，六层结构核验随后通过 |

### 故障观察与待定位事项

| 编号 | 来源和问题 | 当前判断 | 后续处理 |
| --- | --- | --- | --- |
| PILOT-016 | 09:52 另一次 Vite 热更新中断运行 | trace 和 watcher 链路已确认，最初写入来源仍未知；263 条消息已由历史恢复 | 保留事故证据；有新事件再沿源文件时间、watcher、host disposal 关联定位，不把已知 09:23 原因套到本次 |
| PILOT-017 | 09:57、10:03、10:05 的模型 `fetch failed` | 实际模型 trace 为泛化传输错误；同 runtime 独立无凭据 origin GET 探测 6 次有 1 次 `ECONNRESET`，不能把探测 code 当成失败模型请求已捕获的根因 | 观察 PILOT-011 的真实网络重试效果并补 PILOT-037 诊断；尚未证实 DNS、代理或模型 5 秒超时，区分网络等待、部分输出中断和真实 run 失败 |
| PILOT-018 | 修复加载初期启动出现 `spawn pnpm ENOENT` 和代理连接拒绝 | 本机启动问题已恢复；5173、8890、3100 及原 Java 服务已验证，登录和代理读取正常 | 历史启动报错不重复报警；后续重启按仓库构建及依赖安装要求执行 |
| PILOT-033 | 13:43 起计划 Edit 反复返回 `AGENT_WRITE_CONFLICT` | 已用真实 Read→Edit→checkpointFileIntent 与 progressStore 同步稳定复现：写前 intent 持久化触发机器区同步，先改同一计划，令本次写入的 CAS 基线失效；修复已加载 | 历史隔离 8 项真实集成、161 项相关、最终 71 项定向回归及 Bridge 类型检查保留；本轮 V7 含 67 项活动 progress 回归。写前 intent 立即落盘，仅延后派生计划同步；保留外部并发 CAS、原写失败和未知回执不重放保护。真实模型再次编辑计划仍待用户继续；context 冲突见 PILOT-040 |
| PILOT-037 | 网络错误的根因诊断字段丢失 | Error.cause 原序列化丢 code/errno/syscall 和更深 cause；修复已加载，独立审阅补齐根 getter 抛错的安全读取 | 历史 37 项 Trace 测试与定向类型检查通过；白名单、3 层限深、循环/长度限制及脱敏保留。新真实网络失败下的字段覆盖待观察；真实模型 trace 与独立探测证据分开，不从泛化错误推断代理或 DNS 故障 |
| PILOT-038 | 完整 Trace UI 导出曾超时 | 隔离已复现 5000 记录首次挂载 5000 个详情节点并格式化全部 JSON；100 条分页、跟随最新页、展开后才格式化及独立导出进行中状态已加载 | 5000 条 UI 定向夹具及完整 ZIP 回归通过，导出范围未被分页裁剪。原 30 秒超时的唯一根因未确证；另一次现场 413 已由 PILOT-043 独立定位并修复，真实完整导出证据见 V8 |
| PILOT-039 | locode-shell 全量严格类型检查存在历史欠项 | 145 项是早前历史记录；本轮 V14 全量检查为 144 项，与本轮 11 文件修复前的旧基线逐项一致，新增 0、移除 0 | 既有欠项仍待清理；定向类型检查、构建和新增诊断为零均不代表全仓严格类型检查通过。完整基线对照见 V14 |
| PILOT-040 | 13:50 仅追加人工“进度记录”却触发 `The plan context changed` | 已用真实 native 计划前后快照确认：全部任务意图未变，仅 `## 进度记录` 增加批次核对回写，解析器将该记录纳入背景/约束 digest，造成误判；精确章节解析修复已加载 | 历史 17 项 MCP 服务、67 项宿主测试及独立审阅的 closing hash 边界回归保留，本轮活动 progress 亦通过。目标、风险、约束及任务变更仍受保护；旧绑定冲突后仍正常原生审阅和用户 permission，不自动接受或迁移 hash；真实模型续接待用户操作 |
| PILOT-043 | 当前 Trace 完整导出被服务端 413 拒绝 | UI 实际警告 `Trace export failed: 413`；只读 GET 确认 `AGENT_TRACE_EXPORT_TOO_LARGE`、上限 20971520 字节。磁盘 metadata 4635148 + detail 3552381 字节；接口重复返回解析数组及完整 NDJSON，转义后响应超限。唯一 NDJSON 导出格式及 web 调用方/manifest 计数已加载 | 实际同 Trace 导出从 413 变为 200；ZIP 977077 字节、warnings 为空，client 5945/server 3920/detail 2970/request 73，两份 server raw 与加载前逐字节一致，见 V8。保留完整 NDJSON 和真实 raw 上限，没有删除、截断或单纯抬限；会话导出中 5 条错误 metadata 差异尚在审计，不宣称整份 session JSON 逐字一致 |
| PILOT-044 | 本轮加载操作事故：停服校验失败后编排仍继续应用补丁 | Codex 停服校验因路径字符串判断错误失败，编排却未立即中止，随后发生空闲态 HMR；已承认操作失误，再停止 3 个服务后完成构建，原 Java 服务未动。没有运行中 Agent 被中断，也没有业务源数据改变 | Temp 加载器已增加同进程写入前端口关卡，并验证服务仍监听时拒绝应用；后续任何前置依赖失败必须立即中止。此条记录操作事故，不归因用户或混同已知旧 HMR；加载与会话保留核验见 V7–V8 |
| PILOT-045 | 既有跨 realm Error 的导出字段遗漏 | 已用真实 `exportAgentTraceBundle`、`vm` 跨 realm Error 与独立 fake IndexedDB 复现：`instanceof Error` 为 false，非枚举 message/stack 被旧 browser 导出序列化为 `{}`。导出 serializer 及回归已按正确停服流程增量加载，与 PILOT-037 的 cause 诊断增强分别处理 | 仅两个文件，无 storage/transcript/原会话回填；web build、活动 37 项及独立审阅 36 项通过，包含 URL userinfo 脱敏、Error getter/brand、循环和长度边界，见 V9。现场同样 5 条 metadata.data Error 导出差异仍存在，正在短程源码审计，不能宣称现场差异已修复或 IndexedDB 数据丢失 |
| PILOT-046 | 会话元信息更新可能丢失已持久 Error 的非枚举字段 | **已确认机制、修复并加载**。Dexie `sessions.update` 经 `modify→deepClone` 仅复制可枚举属性，`runtimeHost.ensureSessionRecord` 元信息更新可使已持久 Error.message/stack 丢失。真实 Max runtime、真实 IndexedDB storage、假模型及真实 tool error 在随机 fake IndexedDB 库已复现：live 和首次写后仍有 native Error，元信息 update 后 read/resume 的 data 变为 `{}`；消息 ID、正文哈希不变，resume 没有发送模型，模型调用仍为原 2 次 | 已在 web DB 读写事务内重读最新 record、以原生 put 保存，并替换全部生产会话元信息更新调用者；9 文件正式补丁及单行测试 import 修正均正确停服、通过同进程 0 监听端口关卡后加载。活动默认配置及源码 alias 各 34 项、独立复核同范围通过，Web/Bridge 构建及 AppWeb noEmit 通过，见 V10。原生计划、ER、原会话保持，未回填历史错误；原试点 5 条差异的具体 update 时点仍未定位，不声称历史差异已补回。此项与 PILOT-045 导出缺陷分别修复，V7–V9 和原 ZIP 证据保留 |

| PILOT-049 | 绑定计划自身验收时，宿主机器进度回写造成 saved:false/readback:mismatch | **机制已确认，修复已于 18:01 受控加载；活动回归已通过**。只对当前 root/owner/engine/session/app/docId、原生 plan 类型及 ready/synchronized 绑定证明的宿主机器区使用稳定比较和指纹；冻结 expected、人工正文、原始 checks、需求提取及一般 Markdown 不变 | 冻结补丁 E75FF5BC…CBDC1F，14 文件；19 个新边界用例和原进度/核心/MCP 回归、类型检查及独立审阅通过。当前真实完整会话 139 条及原生计划 12552 字已备份；新真实模型现场待验证，不重放 PILOT-033、不重建或清空台账 |

| PILOT-050 | 用户发送“重试”报错；准备阶段失败后 Trace 仍显示 running | **真实 Panel/planGuard/BrowserRecorder 夹具已复现，修复于 18:01 受控加载**。维护期连接失败本身正常，缺陷是引擎尚未接收时遗漏失败终态/诊断。新增宿主 preflight_failed，仅在同 trace 没有真实运行事件且原 host/owner/session 未变时记录；未接收普通输入可恢复，后续用户草稿不覆盖 | 冻结补丁 C79ED286…237E7，4 文件；38 项定向用例、独立 28 项重叠复核及 Bridge 类型检查通过，活动回归已通过。无法证明未接收时不伪造终态、不恢复可能已接收输入；不回填旧 17:10 事件、不自动重放模型或工具 |

### 正常保护与 Agent 使用问题

| 编号 | 来源和现象 | 分类与证据 | 改进或观察要求 |
| --- | --- | --- | --- |
| PILOT-019 | 11:35 多次 T05 局部登记失败 | 正常冻结范围保护：三次实际错误为 `The selected requirement scope changed; explicitly resume a reviewed task scope.`，新 requirementIds 缩小了当时原分母；后续 omit requirementIds 保留原完整范围后已成功 | 此历史保护不禁止用户后来明确授权的新版本实施，也不能用 omit requirementIds 代替需求修订。新版目标或范围改变仍须原生重读、审阅及明确 resume/实际权限；允许新增局部 batch/scope ID，不隐式缩减冻结义务 |
| PILOT-020 | DB 原目标、分配或核验被拒绝 | 多项为输入不合法：workspaceTarget 使用 `locode-db://`，或目标仍为 `/pending`；分配需要真实 `.db.json` 目标和原生身份 | 保留旧义务、blocked/concern 和真实回执；使用已审阅的规范层目标，禁止重复建表或清账本 |
| PILOT-021 | 13:33–13:43 多次补充、修订结构检查 | `checks` 只追加；`reviseChecks` 才能带理由精确替换旧谓词。公开 verificationLayer 和宿主验收使用同一原生快照，无隐藏字段错位证据；稀疏重建和错误 pointer 造成反复核验 | 六层最终通过；后续完善读取完整层证据和检查修订的引导，记录这段返工成本，不删除全局义务来获得通过 |
| PILOT-022 | validate 用错 action、Write 缺 content、Edit 匹配或未完整读取、scope 缺 moduleId | 已观察到多项模型自行纠错；完整 Read、真实 ID 与写保护合同有效 | 归入 Agent 工具使用质量；重复出现时审查提示和检索，不绕过保护或替模型编造身份 |
| PILOT-023 | 模型展示 `analyze_image`、错误工具名或伪调用文本 | 早前 38 个真实工具调用名称与宿主一致，无 dispatch 串参证据；正文中的 `analyze_image` 不能计为平台结构调用或子代理 | 按结构化 start/end、实际执行标记和原生证据统计；继续观察工具选择与重复检索质量 |

### 用户反馈与交互完善

| 编号 | 用户反馈或诉求 | 当前状态 | 下一步与完成判据 |
| --- | --- | --- | --- |
| PILOT-024 | 红色错误很多，最后一次成功却停止，原因难理解 | 原因已说明：旧错误保留；11:37 list 成功后另有显式 checkpoint，任务未全部完成。真实 root 终态恢复与历史记录区分已加载；Mini 亦同步真实 stopReason/errors，追加消息和运行提醒不被误认作新一轮 | V7 含 15 项终态回归；恢复原会话后实际显示“本轮已由你停止”，截图已保留。任意 abort 不推断为人工 Stop，历史失败和真实错误不隐藏；新真实 checkpoint UI 仍随用户后续试点观察 |
| PILOT-025 | 咨询运行中能否调整子代理、思考和深度 | 当前主运行或子代理活动时仍锁定，排序调整已完成；运行中切换尚未实现 | 保留为用户咨询和候选改进；先明确下一请求生效、在途任务与配置一致性的交互，不自动取消运行态保护 |
| PILOT-026 | 用户明确要求：执行过程中追加提示语（消息） | **优先级 P1，已加载，部分真实现场已通过，恢复边界未全部验收**。Max/Mini 公共接口、持久队列与 UI 已实现；31 项核心、52 项关联 UI 隔离回归及 V7 活动整合验证保留，范围重叠不累加。原 UI 已验证运行中追加入队并加入同轮请求；19:42 checkpoint 后队列仍有未消费消息，19:42:57 Codex 按接管授权点击原 UI“继续”，同一队列消息随后加入下一 run 模型请求 | 在下一安全模型请求注入一次，不并发 send、不重放在途工具或越过待授权；“已加入请求”不表示业务已执行。跨 checkpoint 保留及手动继续已取得现场证据，人工 Stop、错误、压缩、刷新后的未消费恢复仍待覆盖。失败草稿及稳定重试 ID 仅保留当前面板内存，不承诺刷新恢复；回执可能已保存但丢失时，即使已 Stop 也仅同 ID 重试入队，不转成重复普通 send。不将局部现场覆盖判为整项完成 |
| PILOT-027 | 要求观察子代理的实际分工、速度和效果 | 开关开启且 delegate 可用，但截至本轮观测仍无真实 child/spawn/并行重叠 | 记录实际分工、并行重叠、模型与工具耗时、网络/授权/压缩等待、原生验收和合并返工；没有使用就不宣称收益 |
| PILOT-028 | 空 ER 界面让用户以为没有生成表 | 文案修复已加载；实际 UI 已显示“当前设计文档尚未关联表”，并明确“不表示物理数据库没有表”，截图已保留 | 定向组件/启动回归通过；该文案修复未查询、生成或关联业务表，加载时原 content/ref 完全一致。后续同 ID 原生 ER 关联保存已于 19:11 完成，见 PILOT-029 |
| PILOT-036 | 计划类型修正后，目录差异检查漏看 docType | 差异比较漏检修复已加载，历史 24 项真实 VFS adapter 测试及独立审阅通过 | clean/pending/recovery 与正文保护保留，不自动重分类业务文件；本轮计划 docType/ref/正文未改变。新真实差异场景仍待观察，黄色图标正确不能替代差异检查验收 |
| PILOT-041 | 用户澄清 DOC_TYPE 的目标与命名 | `requirement` 泛指需求、设计、规划等普通文档；`plan` 传递可执行计划与阶段回写意图。语义指导与肯定执行请求识别修复已加载，文件类型与用户执行授权分别处理 | 明确要求按计划实施才进入原会话持续推进；查看、附件、评审或仅编写规划不自动实施，已有 ready 绑定不因继续而重复 bind。普通复杂工作可自主多步，无需强制建 plan；内部类型值及现存业务文档不迁移，真实自然语言场景随试点继续验收 |
| PILOT-042 | 用户咨询助手/设计模式的用途，并明确生成计划不能强制切换模式 | 文档类型与操作限制是两个维度。助手已有专用创建 plan 入口；设计模式限制本轮只能规划，是可选操作约束，不是 plan 文档类型的前置条件。用户随后确认现状无需修改 | 保持现有创建入口与模式合同，不为“解耦”另行重构或改名；助手直接创建 plan 已有回归，执行仍按用户指令与指定文档决定。既有 Max 计划模式与 Locode 工具过滤 14 项定向测试保留，Mini design 1 项亦已实际通过；真实模型模式场景仍随试点观察 |
| PILOT-047 | 用户新增需求：应用可有多个数据库和多个表结构设计文档，按明确选择与候选数量处理 | **已实现、独立审阅并受控加载，现场业务验收待用户继续**。数据库和 ER 文档分别按 0/1/多处理；唯一候选自动使用，多个须开发者在会话或已绑定计划中明确，并经独立目标确认卡保存原 session/owner/app/engine 及来源。显式失效或冲突不回退，默认数据库、活动标签和本地占位文件不算选择。原生目录全应用枚举，资源分页完整性、坏行、重复、跨应用及失效来源均拒绝。0 个设计文档用原生 stage_design_document→既有 artifact 权限提交→完整保存回读；持久创建索引和原生同事务零文档/严格 revision 防重，未知结果只恢复原 stage/receipt，不换 ID 重建 | 授权等待后及实际 native 写入前复核目标；普通 Write/Edit 在实际 VFS 写入前核真实 native docId，禁止普通 Write 新建 ER，隐藏快照别名只读。当前已存 V1 文档按同 docId 正常打开并提交规范 V2，保留原资源、成员、布局、来源和扩展，后台只把原文作为只读基线，新增/变更来源仍需实际证明；不自动迁移或创建副本。V11 记录 45 文件、4 份冻结补丁、构建和活动测试；原生计划/ER 和原会话保留。V11 加载阶段没有自动运行、选目标、重绑、关联表、生成业务工件或重复 DDL；后续所选单候选 ER 的同 ID 更新已通过，见 PILOT-029，0/多候选的完整真实场景仍待覆盖 |
| PILOT-034 | 要求分类保存发现的问题、用户反馈和本次测试成果 | 本清单作为唯一状态入口；已解决项和验收证据保留，自动监控后续同步更新 | 新实质发现、修复准备、加载和验收更新原编号；同因重复事件合并，状态变化不抹去事故和测试历史 |
| PILOT-035 | 继续观察，但反复改台账却没有实际进展时提醒停止 | 已纳入监控重点；六层核验通过后，13:43–13:50 主要为计划编辑冲突和重试，ER 关联仍空，已提醒用户手动停止 | 保留已通过成果；按 PILOT-033 定位后决定修复与复验，由用户操作停止或重试，Codex 不代发消息 |

| PILOT-048 | 用户截图反馈：运行中“追加到当前会话，在下一次模型调用时加入……”说明占据工具栏，遮挡左侧按钮；要求直接删除 | **已加载并恢复原页面，16 项活动 UI 回归、WebUI 构建及 WebAPI noEmit 通过**。仅不渲染运行中追加说明的行内文本，保留“追加”按钮、按钮悬停说明、输入占位语、停止及持久补充消息合同；普通快捷键和命令参数提示保持原有行为 | 两个文件的冻结 patch SHA256 `EAD137AD24F2B89F8DCFEC1B8E7A1C3C36FBCEB9F4D98728C48D9DBFA69A92AB`；现有队列 DOM 用例增加说明缺席和按钮说明仍在的断言。真实终态、139 消息完整 Trace 与原生文档备份后，通过同进程四端口零监听检查加载，不以本 UI 修复代替 PILOT-026 人工追加验收 |
| PILOT-051 | 用户澄清员工、部门经理、人事经理为行政职务，流程优先使用组织架构的用户部门关联 | **流程生成 Skill 已更新并加载**。核真实 XZ/GW 与 unitExp 范围，RO 仅用于明确的系统角色分配；多部门、多候选不取首项，不强建三类应用角色，不自动审批 | 四个流程 Skill/参考文件同步本机目录；原生合同核对、Skill 校验和独立审阅通过，真实流程与人员链现场待验收；菜单/API/数据授权分别核验 |
| PILOT-052 | 用户要求先在表结构文件保存 ER，再依据计划/设计审核要求创建物理表；未说明应询问 | **DB Skill/SOP 指导已更新并加载**。原生草稿真实身份→ER 保存回读→明确版本审核或明确豁免→SQL 预览与原权限发布→物理回读；缺失/冲突澄清，不强迫独立任务创建计划 | 新规则是生成指导，未声称新增服务端审核门禁。已有两张物理表保留，19:11 已关联至原生 ER 并保存回读，没有重复建表；后续新建表的完整先 ER 审核再 DDL 路径仍待现场覆盖 |
| PILOT-053 | 用户要求需求分析、设计、开发、验收四阶段，并在生成计划时明确下一阶段是否需人工确认；属于 SOP 裁剪对话 | **计划指导、模板及合同已更新并加载**。逐适用关口明确“需确认/无需额外确认”，复用用户裁决；复杂项目建议审核，小项目亦须明确豁免，不从规模自动推断；确认覆盖实际成果版本 | 与 ER 审核、原生发布许可分别处理，可由范围/版本一致的一次明确决定覆盖；无新模式、阶段状态机、第二审批账本。独立审阅通过，后续在 ShenBi 原会话验证 |
| PILOT-054 | 新真实运行的 ER 生成选择了“首次创建”工具更新已有文档，并混淆离线图结构、V2 资源键和各来源字段 | **生成指导已独立审阅并受控加载，原文档纠错后保存回读已通过**。7c95 run 于 18:19 因 expectedNoDesignDocuments 违反 const 正确停止；V2 resources.id/name、thin sources/graph.nodes 无法原生保存。59e run 补正后仍用 fingerprint 代替 draftFingerprint，混用 metadata 与 draft type/属性并重复校验，Codex 18:32 正常 UI Stop；这些历史证据保留 | 两文件 P054 补充现有文档 artifact 路线、resources/完整 per-layer snapshot/graph 契约及原生回读，SHA 6C1F7FCD…FD692（682B 旧版废弃）；实际 codec 示例保存/重开保真及错误别名拒绝已过。19:11 同一 ER 已原生保存为 V2 两表三层，未重建物理表；保护拒绝不记作存储损坏，后续仍观察真实模型生成质量，见 V14 |
| PILOT-056 | 独立确定性复现：只读 validate 失败退避键只包含路径参数，成功修改实际文件后仍可能沿用旧失败退避 | **机制已复现、独立审阅并受控加载，活动 Max 19/Mini 5 项回归通过**。实际 ToolLoopGuard 三次只读验证失败→Write 修正→同路径 validate 仍返回 TOOL_RETRY_BACKOFF；现只对可信只读 failure 按 mutation epoch 重核。此机制仍不是 18:26:35 后现场循环的充分原因：该时点后没有新 Write/Edit，约每 30 秒仍实际验证同一坏内容 | 保留所有写工具失败、未知回执及权限/原生结构保护，不以只读重核重放 mutation。59e run 于 18:32 按授权 UI Stop 的历史及原账本保留；新真实边界继续观察，加载和回归证据见 V14 |
| PILOT-057 | ER更新预检通过但原生保存拒绝，实际请求611/WORKSPACE_ARTIFACT_VALIDATION_FAILED | **根因已修复，原 UI 保存及原生回读通过，预检补丁已加载且活动回归通过**。原 native doc 9c4d235868712784a4921e766ae7949c 的 MODULE_ID=TestOnt02 不对应真实模块；普通保存正确拒绝，更新 preview 漏同一 stored-module 归属检查。88C2AD87…已独审，隔离及活动 JDK17 guard 19＋模块 H2 13 共 32 项通过 | 19:08单次维护在后台停服、整行备份、锁及精确hash/CAS后，仅将同doc MODULE_ID改null，原185字符/215UTF8字节正文及其余字段、workspace全行保持，app revision226→227、generation0。19:10/19:11从原UI Save成功，badge已同步；独立native同docId回读V2两表三层、13/9列、1:N与布局，原draft/metadata身份保留，无重复建表。证据pilot-057-document-scope-repair-20261015/apply-1908和1900安全加载目录；无兼容别名/新副本 |
| PILOT-058 | ER画布缩放/平移在保存后重新打开时回到默认视口 | **解析器及第二阶段快照修复已加载，Fit→立即 Save→重开现场验收通过**。EA8A3FC7…解析器补丁的活动 ER host 108 项及 save→open→save/CAS 回归通过；最终 423EAB97…708BE31 两文件快照补丁于 20:16 加载，活动组件串行 79/79、隔离 noEmit 及真实 SDK 2 项通过。20:33:52 原 ER 保存 viewport={x:-82.5,y:52.5,zoom:0.5}，切本体再开 ER 后 DOM transform 完全相同、显示 50% | 同一文档三层、两表 13/9 列及 1:N 均保留。19:27 Fit 88%→Save 100% 的旧现场和原 parser/codec 证据继续保存；第二阶段保护同步 import/undo/redo 新正文视口，旧 A7F74B…、30903E…候选未加载且废弃。原并行 77 通过/2 超时日志及未提高超时的串行复跑均保留。本项视口缺口闭环，不替代 API/flow 业务运行验收；截图及回读见 V16 |


| PILOT-059 | 本体编辑与原生评审入口的生成指导不够明确，模型将本体送入通用 artifact 校验/暂存 | **最终指导补丁已独立审阅并于 20:16 受控加载，真实模型使用效果继续观察**。实际 ontology 采用完整 workspace Read→增量 Edit→自动同步→原 storage fileId 原生回读；通用 artifact batch 类型不含 ontology，正常拒绝不能靠改 fileType 绕过。真实评审入口为当前本体文件→切换控制台/Ctrl+J→底部“校验与发布”，并非画布“更多操作” | 最终 5 文件 E49FF159…11926A6 含精确名称发现指导，资源回归及独立复核各 18 项为同范围不相加；旧 C0D0A708…候选未加载且已替代。只指导/测试，不新增发布工具或放宽保护；当前活动完整包 101/101（含源资源 18，不相加）通过。Codex 按接管授权已从原生入口完成评审发布，见 030/060/V16；这不替代模型后续遵循指导的现场观察。证据 pilot-059-ontology-live-guidance-20261015、V15 |
| PILOT-060 | 原生模型设计评审暂存被 PROJECT_GENERATION_REQUIRED 拒绝 | **修复已加载，活动回归及原 UI 评审→发布现场验收通过**。19:53:21 原 POST expectedRevisions={"":29} 且 header x-project-generation:0 合法；原根因是 OntologyDocumentStore 内部 WorkspaceSyncCommitCommand 漏 expectedGeneration，内层校验 null 后明确拒绝，前端并未漏传，也不是 unknown 写。修复后原 UI 重新技术检查为 0 error/8 warning/3 info，20:31 评审确认 receipt=`8eb4f9a3-34e4-491e-819d-ea73527d4085`，20:32:37 发布 v1 成功 | 最终 7D0003BC…467F745 共 6 文件继承原锁定 scope 代数并保留原 nested gate。隔离及独立 Java 各 27 总/26 通过/1 专用 MySQL 跳过、UI→HTTP 各 2/2、现有 UI 62/62；本轮活动合并 7 类为 58 通过/1 专用 MySQL 跳过，重叠不累加。发布 storageId、独立 ontology_scope 回读及截图见 030/V16；7 项 action 运行未验收，3 个旧锚点 drift 未关闭。原拒绝及修复证据 pilot-060-ontology-review-generation-20261015/native-stage-rejection.json、pilot-060-ontology-workspace-generation-20261015 保留 |

| PILOT-061 | ToolSearch 宽查询达到激活上限时，更多匹配项只记在 metadata，模型正文未获提示 | **源码与真实会话均已确认，最终修复已独审并于 20:16 受控加载，活动 37/37 通过，现场观察待完成**。19:43:30 本轮激活 8 项不含 ontology_validate，正文没有宽查询 hasMore 提示；随后模型 10 次返回 schema 本名，非宿主错派。修复只在正文告知仍有未发现项、应收窄查询或按精确名称继续发现，不改变排序、数量上限、可见范围或执行授权 | 3 文件补丁 912E5224…10EEB8；真实旧源复现新增 unit/Max/Mini 三项失败，隔离及独立 37/37、core noEmit、格式和活动 apply-check 通过，重叠不累加。模型收到 partial 提示后精确发现并执行 validate 的确定性回归已覆盖，但不保证模型此后永不误选，不替代真实模型现场验收。证据 pilot-061-tool-search-partial-content-20261015、V15；原会话安全审计见 pilot-059-ontology-live-guidance-20261015/tool-discovery-audit.json |
| PILOT-062 | initiator.deptManager 将关系表达式语法 token 当作真实关系值，找不到后退首项单位 | **已修复并于 21:09:58 受控加载九文件；活动 JDK17 回归 79/79，真实业务运行待验收**。原 USER_FILTER_RELTYPE=`rel` 错当 userUnits.relType、无匹配退首项的路径已移除。initiator 使用 flowInst.unitCode、preApprover 使用 preNode.unitCode，校验同租户有效单位与目标任职；明确单位无效不回退，无单位时只接受唯一有效 F 工作单位，0/多个均阻塞，不推断 T 从属或数组首项为主部门。同时修正既有单位参数传递，原 XZ/GW 路径与 postRank 经理候选语义保留 | 冻结补丁 936F0FC8…AF66B；隔离 79、独立 45 与活动 13+32+34=79 属重叠范围，不累加。21:11:40 三步构建/安装成功，活动测试 21:12:52 完成且 0 failure/error/skip，源码九文件及用户文档哈希已核，见 V17。四服务待恢复；不得将此修复冒充 XZ/JL 行政职务分配、排除本人策略或实际多身份业务验收，不新增 RoleInfo、默认部门或扩大租户范围 |

### 业务交付和验收缺口

| 编号 | 当前缺口 | 原生事实与状态 | 下一步与完成判据 |
| --- | --- | --- | --- |
| PILOT-029 | 所选 ER 设计文档关联与原生保存 | **该业务缺口已完成真实保存及回读**。文档 `9c4d235868712784a4921e766ae7949c`、VFS `e22731d6b19c5af5b8ce458c0e324e5c` 均保持；13:51 空文档是历史事实，19:10/19:11 原 UI 已保存为 V2 两表三层、13/9 列、1:N 及布局，独立同 nativeId 回读一致 | 保留原 draft/metadata 身份及已有物理表，没有重复建表或新建文档副本；MODULE_ID 单次修正见 PILOT-057。此项闭环不代表本体/API 发布或完整业务验收完成，视口问题仍见 PILOT-058 |
| PILOT-030 | T03 原生本体评审与发布 | **原生评审与发布已闭环，运行依赖仍待验收**。同一原生草稿 `68e1341555bb4d89b53e448c66cc6021`、模块 `ec26343ccf0f08fc2b71c4` 经 v29 修正后，Codex 按接管授权于 20:31 在原 UI 确认评审，20:32:37 发布 v1。storageId=`a602455ab5eb0bcc83f05c9c19d9830be930ff479818011b9ba634d08c7d946d`；独立 ontology_scope 核实 semantic=`leave-approval` | 19:53 明确拒绝的历史及 060 修复证据保留；本次是重新技术检查后的原生评审发布。7 项 action 尚未运行验收，3 个旧锚点 drift 仍保留，不能将本体 v1 发布算作 API/flow 实现、动作执行或整轮 T01–T11 完成。截图及 scope 回读见 V16 |
| PILOT-031 | T06 六个 API 的发布和运行验收 | `leave-submit`、`leave-my-requests`、`leave-my-todo-approvals`、`leave-approve`、`leave-reject`、`leave-dept-statistics` 仍为草稿，尚无发布及真实运行验收通过证据 | 按最新已确认需求、计划及当前授权核静态结果、原生保存回读、发布回执与业务运行；涉及流程的验收须具备真实流程依赖。不能用 saved/completed 或 ER 保存成功替代这些验收，业务合同缺口见 PILOT-055 |
| PILOT-032 | 原无效 placeholder、全量需求及任务 ID 映射未收尾 | 当前原账本保留 21 条需求和旧目标；追加六层后共 28 个目标。13:43 原生计划机器区仍显示 T01–T11 未按任务 ID 映射，原 pending/unavailable 没有自动消失 | 审阅合法分配和映射路径，保留旧证据及义务；目标核验通过与总体任务完成分别记录，不从 MD 重建或清空 IndexedDB |
| PILOT-055 | 原六个 API 草稿及本体语义存在实际业务合同缺口，早期 saved/validate 不能证明运行验收 | **原生读回与后端算子源码审计已确认，交由原 ShenBi UI 修正**。submit 缺 create-flow/提交冻结链，serial-number 输出 lsh/no 却读 serialNo；user-unit-q 数组被读成 units；经理自身病假被总节点数2覆盖；reject toStart 会重开；requestNo/nodeInstId 未同一申请绑定校验；todos 读不存在的 flowOptId、缺应用/流程过滤且丢分页。本体 approve.effect 无条件 approved 与非末节点描述冲突，HR 策略未被 approve/reject 引用 | 普通病假首级 API 已有计数分支，不能误报为该 API 无条件通过；Q005 HR 一级终审仅经理自身。所有业务用户固定可信会话。证据1800交付目录/api-readonly-audit原生7文件及audit-summary.md；本轮需求v0.2新鲜回读已核，尚无发布/真实运行通过证据，后续逐项验收并保留旧结论边界 |
| PILOT-063 | 现有三个移动页面仍是静态样例，尚未接入真实 API 和审批流程 | **业务交付缺口，原 ID 修正待实施；仅原生只读审计，未实际运行验收，不是新平台引擎故障**。工作台 `8fc902b78d630ad07ab90569170495f2`（旧 publishTime 15:04:37）、我的请假 `db08b51c252b7a0ebc9aad6a4019bef3`（15:04:39）、详情 `0843c4772d68656235dcf58830b8a729`（15:04:41）均为既有 `page`、`surface=mobile`，各保留 24 条示例记录。正文无 `callGateway`、API datasource 或 flow 调用；通过/驳回只执行本地 `setState`。我的请假也向所有“待审批”样例暴露审批滑动；详情仅按状态显示操作，未核当前待办/办理人，驳回没有意见输入。详情 `requestId` 为示例单号，与真实主键 `id`、业务单号 `requestNo` 未对齐 | 复用三个原生页面 ID，待 PILOT-055 API/flow 合同修正并发布后，接入当前登录者的本人申请和待办、详情权限读取、真实节点实例与业务单号、意见和服务端权限校验；按元数据 `propertyName` 使用 `startTime/endTime/durationDays/applicantName` 和原始状态码，补筛选、分页/刷新与新增申请入口。病假首级通过后重新查询真实进度，不在客户端直接置整体通过。只读快照及字段证据在 `C:/Users/codef/AppData/Local/Temp/pilot-062-mobile-pages-readonly-20261015`；旧 publishTime 不证明本轮实现或真实业务可用，不新建重复页面 |

### 已验证成果与证据索引

| 证据 | 已完成范围 | 结果与限制 |
| --- | --- | --- |
| V1 原 13 项修复合并加载 | 最终 manifest 含 13 个 patch、51 个源文件；213 项定向测试，Bridge type-check/build、browser boundary | 已加载；独立重建比对与会话保留通过。213 不是长期模型验收，不能与下面重叠测试相加 |
| V2 计划冲突恢复入口 | 103 项活动测试：progress 50、search 31、plan-create 22；Bridge build、隔离直接 tsc、独立审阅 | 已加载；真实模型能进入审阅并完成用户许可后的 bind，所有权、身份、未知回执和写保护保留 |
| V3 checkpoint 与短重试恢复上下文 | 128 项活动测试：progress 63、prompt 12、title 15、DB allocation 38；Bridge build、隔离 tsc、独立审阅、served Vite module 与 agentproxy 200 | 已加载；“继续”真实恢复后保留冻结分母并追加局部范围，不自动 bind/send；计划正常保存 |
| V4 权限菜单命中修复 | 25 项测试及真实 UI 命中检查 | 已加载并现场验证；对应 PILOT-006 |
| V5 原生数据库结构核验 | LEAVE_REQUEST：13 列，draft `FOiljcRDTjesu3Fgdb4mWg`、metadata `EWEB4B4-YBF7LaWaB6MjVw`；LEAVE_APPROVAL_RECORD：9 列，draft `pIfiqKxNRsmu-pk7gbPh6A`、metadata `AyrqEoL7ORL43bDdxRhP3g` | `TestOnt02:H2` 两表的 draft/metadata/physical 六目标均 completed，static/receipt/structure checks passed；原生计划更新时间 13:43:58、10363 字符。发布和运行验收列仍 unverified，ER 仍空 |
| V6 原会话和人工正文保留 | 原 session `locode-session-e4a7eff3-44da-4a52-b54d-9434a39b71a8`；13:32 用户亲自继续；13:41 正常压缩 205→183 条消息 | 修复加载和恢复未自动发消息、重绑或清账本；13:42 原生计划比较确认人工正文未变。后续获授权的进度 Edit 需单独核对，不能沿用旧 hash 宣称未变化 |
| V7 本轮统一加载与活动整合验证 | 12 个 patch、74 个文件已加载；core、node、mcp、web、agent-runtime、Pi、WebUI、Bridge 构建全部通过，webAPI noEmit、core/node browser 边界检查通过。活动整合 124 项：queue 31、outcome 15、Panel 5、queue UI 5、progress 67、5000 记录完整 ZIP 1 | 恢复同一 session 的 162 条历史，顺序、消息 ID 和正文一致，保持停止；“本轮已由你停止”及 ER 新空状态文案已有实际 UI 截图。原生计划 12040 字符、ref、docType 和 ER content/ref 加载前后完全一致；未自动 run/send/bind，也未清账本。与历史测试及 52 项关联 UI 测试重叠，不累加为新总数；不代表长期模型及 PILOT-026 人工现场验收完成，也不包含尚在修复的 PILOT-045 |
| V8 当前 Trace 完整导出与保留核验 | 实际同 Trace export 从 413 变为 200；下载 ZIP 977077 字节，SHA256 `37CC898BA75A868AA03E9244889C3172EC9664A36358C563F8626E6CD15E2088`。manifest 计数 client 5945/server 3920/detail 2970/request 73，warnings `[]`；两份 server raw 与加载前逐字节一致 | ZIP 可读回并核对计数，完整导出成功不等于完整 IndexedDB 执行账本备份。162 条会话的同序 ID 和正文一致，但 5 条错误的 metadata.data 导出差异仍在审计；不声称整份 session JSON 逐字一致，不推断源存储丢失或回填。已另用跨 realm Error 确定性复现导出缺陷，现场差异是否同因见 PILOT-045 |
| V9 PILOT-045 增量加载与最终只读复核 | patch SHA256 `D723BBB008771BEFFACB2D70026D73047CB4ECFED67530D59F5C898036C00A31`；写前停服并通过临时加载器端口关卡（0 个监听）后应用。web build 和活动 37 项：new Error 9、web 27、5000 记录完整 ZIP 1，通过；独立审阅 36 项通过，范围重叠不相加。最终累计 13 个 patch、75 个唯一文件（本增量叠加一个已有源文件，新增一个测试文件） | 仅导出 serializer 与回归改变，URL userinfo 脱敏、getter/brand、循环和长度保护通过，无存储、transcript 或原会话回填。最终真实 ZIP 977076 字节，SHA256 `6CBF7B10840AC5B6E7E75AE7B26E0D40C2CA25AB95B15EC3CEBC64700D1CE61C`；client 5945/server 3920/detail 2970/request 73，warnings `[]`，server 原始字节仍一致。162 条消息同 ID 顺序及正文稳定，同样 5 条 metadata.data Error 差异仍在审计，未宣称现场差异修复；原生计划 12040 字符及 ER 全部 value/ref 再核完全一致，IDE 当前标签页 tab5 自动恢复原 session 并保持停止，登录态正常 |
| V10 PILOT-046 加载与最终保留核验 | 正式 patch SHA256 `C12A67FB19AD2EA2BE90022FB57EB85107510D65F27DCDF22043C34E998A170D`，fixture 单行修正 SHA256 `39B262B58BC97D04348529AD692FF7E7D4FB809B3DD6F0BFD389BA53B22F35D4`；两次均正确停服并通过同进程 0 监听端口关卡后加载。累计 15 个 patch（含 1 次测试修正）、14 组修复、82 个唯一文件。活动 Web/Bridge build、AppWeb noEmit 通过；默认配置 6 个 suite 的 34/34 项于 15:31:20 通过，source alias 34/34 项通过；独立默认/source 各 34 项为同范围验证，不相加 | 默认测试最初因 fixture 源码与产物 class 不同导致 spy 挂起，已 Ctrl+C 并以单行公共 import 修正，不是产品故障。加载后第三份真实 ZIP 977073 字节，SHA256 `F3C583A2F498473E9B05E4C57B8EF7B3EF1EF3CBAEA4CAB211F4839107E48AA0`，client 5945/server 3920/detail 2970/request 73、warnings `[]`；server 原始字节与备份一致，session.json 与 V9 第二份导出全部相同（162 条）。与最初轮前仍为原 5 条 metadata 差异，没有回填；原生计划 12040 字符、source/ref 及 ER content/ref 全等，UI 自动恢复同一原 session 并保持停止。平台补丁验证完成不替代真实人工追加消息及业务验收 |
| V11 PILOT-047 实现与受控加载 | 4 份冻结补丁：native E3B8C74C…（25 文件）、bridge B4EB576E…（10）、当前 V1 文档 A8757947…（5）、指导文档 A6761EF8…（5），合计 45 个文件。独立审阅及联合 apply-check 通过；JDK17 真实综合 84/84，MCP 隔离全源码 1044 通过/1 既有跳过；活动 MCP 98/98（含 2 项编译导出）、资源/验收 29/29、Bridge 75/75、ER 29/29、Skill 11 项检查及 8/8 资源测试；范围重叠不累加。core install/backend package、frozen dependency install、MCP/Bridge build、AppWeb noEmit、core/node browser 边界通过；skipTests 构建不作为测试证据 | 全部源写入前检查四端口 0 监听；首次停服遇到父子退出时序及监听信息尚未更新时立即停止编排，没有继续加载，核对原进程后再次通过关卡。三份 Skill 按既有 eol=lf 规范处理，与批准正文完全相同，未改语义。原 Java 与四服务已正确重建恢复；登录、代理及所服务模块验证通过。加载前完整 ZIP 的 162 条会话 JSON 与 V10 一致、server raw 字节一致；加载后正常刷新恢复原会话并保持人工停止。原生计划 12040 字符、source/ref/docType 与 ER content/ref 全等；未自动选择、绑定、运行、生成、关联或发布业务数据。ZIP 不代表完整 IDB 账本备份；真实人工业务继续及 ER 关联仍待用户操作 |
| V12 047/048 提交与活动恢复 | 047 提交 bc41ed3c8；保留用户 4d8e1a752 并合入远端 a675bfa7a，合并 9192e2e38；048 提交 2c5ca9d7c 已推送 origin/master。活动 16/16 UI、30/30 Java 回归、WebUI build、WebAPI noEmit、JDK17 core install/backend package 及 frozen dependency install 通过；后两项 Maven 构建跳过测试，不计为测试证据 | 本次同进程四端口零监听关卡后加载；原生计划 12552 字符及完整 source/ref、ER content/ref 前后完全一致。正常刷新恢复登录及同一会话；前后完整 session.json 均为相同 139 条消息、逐字一致，数量下降来自先前正常压缩。本次 Trace 备份不等于完整 IDB 账本备份。17:10 用户重试发生在维护期，另记 PILOT-050；后续用户已明确授权 Codex 使用 computer-use 在原 ShenBi UI 完成项目一轮测试，PILOT-049 修复后再正式续接 |
| V13 049–053 统一修复与生成指导 | 18:01 在真实终态、完整原会话及原生文档备份后，通过同进程三前端端口零监听关卡加载 27 个唯一文件，Java 8080 未动。活动源哈希 27/27 匹配；049/core 167、050/UI 38、MCP 42、Skill 资源 12 项测试分别通过；8 包 build、WebAPI/Mini noEmit 与 Core/Node browser 边界通过 | 049 保留冻结 expected/人工正文，050 不回填旧错误；051 行政岗位组织范围、052 ER 先保存审核再 DDL、053 四阶段计划裁剪仅更新对应指导。四个流程 Skill 同步个人目录并保留原副本。证据 locode-pilot-049-053-safe-load-20261015-1800；代码验证通过不等于完整业务测试通过，现从原 ShenBi UI 继续 |
| V14 054/056/057/058 加载、作用域修正与续接现场 | 054/056/057 及后续 058 共 11 个唯一文件已受控加载；活动 Java 32、Max 19、Mini 5、ER host 108、Skill 11 项分别通过，8 包 build、WebAPI/Mini noEmit、Core/Node browser 边界、frozen dependency install 及 JDK17 core install/backend package 完成。Maven package/install 跳过测试，不计测试证据；locode-shell 全量类型诊断 144 项与旧基线逐项相同，新增 0、移除 0，不宣称全量类型检查通过 | 19:08 单 doc MODULE_ID 修正及 19:11 原 ER 保存回读见 057/029；19:42 checkpoint 后未消费追加消息在 19:42:57 原 UI 继续后加入下一 run，见 026。本体 v25 语义二次修正中未发布，六 API 仍草稿且运行未验收；058 parser 修复已加载，但真实 Fit→Save 仍回 100%，不能关闭。以下 V14 证据保留，整轮 T01–T11 未完成 |
| V15 058 第二阶段及 059–061 准备与统一加载 | 四份最终补丁 423EAB97…（2 文件）、E49FF159…（5）、7D0003BC…（6）、912E5224…（3）均已独审；20:16:06（12:16:06Z）在同进程 5173/8890/3100/8080 四端口 0 监听关卡后加载 16 个唯一文件。冻结 manifest SHA256 `6C25F2ED561D503726D5252AB6E7CFEB842795488F639335110EA2687E99F84D`；加载前完整会话 ZIP（112 条记录）及计划、ER、本体三份原生基线已备份 | 本轮 17 项重建/安装/类型检查均成功；活动 Java 58 通过/1 专用 MySQL 跳过、P061 37 通过、Skill 完整包 101 通过（含 source18，不相加），ER 并行 77 通过/2 超时、原 79 项串行复跑全通过且未提高超时，原日志保留。服务于 20:26 恢复，058/060 原 UI 现场验收见 V16；059/061 模型效果继续观察。加载没有自动业务执行；用户 pilot-project.md 未触碰。隔离、活动与现场分别记录，不替代整轮 T01–T11 验收 |
| V16 本体评审发布与 ER 视口原生现场 | 重新技术检查 0 error/8 warning/3 info 后，20:31 原 UI 评审确认，20:32:37 发布 v1；独立 ontology_scope 核实 storageId 与 semantic leave-approval。20:33:52 原 ER Fit 后立即 Save，原生 viewport={x:-82.5,y:52.5,zoom:0.5}，切本体再开 ER 的 DOM transform 完全相同、50% 及三层两表 13/9 列、1:N 均保持 | 058/060 对应现场缺口闭环，030 原生评审发布闭环；3 个旧锚点 drift、7 项 action 运行及 API/flow 业务验收未完成。20:35 同一原会话新 trace_3acee3c5-7353-4fe8-9b80-892816bceb11 正在实现 API/flow，活动源码和 Skills 冻结。截图见下方 V16 证据，不把定义发布当运行通过 |
| V17 062 部门公式受控加载与活动回归 | 21:09:58 在同进程 5173/8890/3100/8080 四端口 0 监听及原始字节 CAS 校验后加载九文件；manifest SHA256 `560E9A1D98B5266A00402CBB37BCA3EFC955E363371C7439279FACC97F83BBDC`。21:11:40 JDK17 core reactor install、backend package、活动前端 pnpm 11.9 frozen install 三步均 exit 0；21:12:52 活动三套 JDK17 回归 13+32+34=79/79，0 failure/error/skip，九文件 afterLf 哈希全匹配 | 构建跳过的测试不计测试证据；隔离 79 与独立 45 为同范围复核，不累加。原会话 HTTP 429 终态及 manual compact 后 86 条消息、原计划/ER/已发布本体 v1 已备份，用户 pilot-project.md 哈希未变。四服务仍待恢复，恢复后原会话核验及多身份业务现场待验，不宣称 XZ/JL 分配或 T01–T11 完成；063 与三处旧锚点 drift 保留 |

本机证据目录：`C:/Users/codef/AppData/Local/Temp/locode-sop-safe-load-20261015-1050/load-manifest.json`、`locode-plan-recovery-20261015`、`locode-retry-guidance-safe-load-20261015`。V2 patch SHA256 为 `C235B11AED2FBF1F185AE10073D62514D650DCD471F04C98727ADB982A3943D7`；V3 为 `7B909812C992834E6BA5E92FA8C3C1A85A72AD6627DEE352A918449118C645C1`。旧 context SHA7718…、SHA4E7F…已废弃，禁止叠加或重新应用。

V7–V8 本轮备份与加载证据目录：`C:/Users/codef/AppData/Local/Temp/locode-pilot-repair-safe-load-20261015-1432`。其中 `loaded-source-manifest.json`、`services-after.json` 记录加载及服务状态，`native-plan-before.json`、`native-plan-before.md`、`native-er-before.json` 保存原生基线；`server-events-before.jsonl`、`server-detail-before.jsonl`、`complete-trace-after.zip` 与 `complete-export-after-verification.json` 用于原始日志和导出核验。`session-and-client-trace-before.zip` 不是完整本地执行账本备份。

V9 证据亦存于同一目录：`delta-045-loaded.json`、`complete-export-final-verification.json`、`complete-trace-final.zip`、`services-final.json`。V7 的 12 patch/74 文件与 V8 的第一次 ZIP 保留为历史，不用最终增量结果覆盖；序列化回归通过不等于现场 5 条差异已经归因或修复。

V10 最终证据同目录：`final-source-manifest-046.json`、`verification-046-final.json`、`delta-046-loaded.json`、`delta-046-fixture-loaded.json`、`complete-export-046-verification.json`、`complete-trace-046.zip`、`services-046-final.json`；82 个源文件哈希已全部核对。最终 [UI 截图](C:/Users/codef/.codex/visualizations/2026/10/14/01a138fa-eb33-7833-bf33-8cfd57ff6fde/pilot-repairs-complete-20261015.jpg) 已实际保存并目视核验，包含同一原会话的人工停止状态和 ER 文档尚未关联表的说明。V7–V9 各次加载、导出及原始日志证据均保留，不用新补丁推定或改写原试点错误数据。

V14 证据目录：`C:/Users/codef/AppData/Local/Temp/locode-pilot-054-057-safe-load-20261015-1900` 保存加载 manifest、原生文档/完整会话基线、活动测试、构建及服务恢复日志；`C:/Users/codef/AppData/Local/Temp/pilot-057-document-scope-repair-20261015` 保存只读审计、独立审阅的显式单目标修正脚本及 `apply-1908` 前后快照/提交回执；`C:/Users/codef/AppData/Local/Temp/pilot-058-er-viewport-20261015` 保存 EA8A3FC7…补丁、独立审阅、活动 108 项回归及 `independent-shell-diagnostics-overlay.json` 的 144 项旧基线对照。058 另有 `C:/Users/codef/AppData/Local/Temp/pilot-058-xyflow-fit-event-probe-20261015` 两项真实 SDK fixture；这些代码证据不替代现场 Fit→Save 通过，也不覆盖原生业务验收。

V15 证据目录：`C:/Users/codef/AppData/Local/Temp/locode-pilot-058-060-safe-load-20261015-2000` 的 `final-source-manifest.json`、`source-load.json` 保存冻结文件、四端口零监听及 12:16:06Z 加载回执；`complete-trace-before.zip`、`native-plan-before.json`、`native-er-before.json`、`native-ontology-before.json` 保存加载前基线，`build-install-summary.json`、活动回归日志及 `services-started.json` 保存构建、测试和服务恢复事实。`pilot-058-live-viewport-snapshot-20261015`、`pilot-059-ontology-live-guidance-20261015`、`pilot-060-ontology-workspace-generation-20261015`、`pilot-061-tool-search-partial-content-20261015` 均位于同一 Temp 根目录，保存最终补丁、隔离回归及独审；各候选 manifest 中的未加载状态是准备时快照，实际加载以统一 `source-load.json` 为准。

V16 现场截图：[本体 v1 原生发布](C:/Users/codef/.codex/visualizations/2026/10/14/01a138fa-eb33-7833-bf33-8cfd57ff6fde/pilot-ontology-v1-published-2032.jpg)、[ER 视口保存与重开](C:/Users/codef/.codex/visualizations/2026/10/14/01a138fa-eb33-7833-bf33-8cfd57ff6fde/pilot-er-viewport-saved-2034.jpg)。原生评审 receipt、发布 storageId 与 scope 回读对应 060/030；原 ER 保存及重开视口对应 058。原会话新运行证据为 `locode-www/.agent-runtime/traces/2026-10-15/trace_3acee3c5-7353-4fe8-9b80-892816bceb11.jsonl` 及同名 detail 文件；运行开始不代表 API/flow 或整轮业务验收已完成。

V17 证据目录：`C:/Users/codef/AppData/Local/Temp/locode-pilot-062-safe-load-20261015-2050`。`final-source-manifest.json`、`source-load.json` 保存九文件冻结哈希、四端口零监听及加载回执；`build-install-summary.json` 与三步日志保存构建/安装结果，`active-java-tests.log`、`active-verification.json` 保存实际活动 79 项测试、源码哈希与用户文档未变核验。`complete-trace-before.zip` 保留原 102 条消息，`complete-trace-preload.zip` 保存手动压缩后 86 条消息（SHA256 `FFB416CEF5EF944B60F430B962F0188BDE80D2101007C15A094F6FF2FF11A0BB`）；三份 `native-*-before.json` 及 `monitor-before.json` 保留原生与监控基线。隔离最终补丁、79 项回归及独立审阅证据位于 `C:/Users/codef/AppData/Local/Temp/pilot-062-department-formula-20261015`，独立 45 项不另计入活动测试数。

运行证据：trace 目录 `locode-www/.agent-runtime/traces/2026-10-15`。历史轮 `trace_2737e105-2b79-4f65-ab4d-13f0a24f075b` 于 11:37:27.548 以 `batch_checkpoint` 结束；历史业务轮 `trace_da7af655-21d9-4bc3-bc80-82a1110d7e37`、run `run_a4ba30f6-58c9-4e7b-bac9-812db8246196` 从 13:32:52 继续，13:52 由用户停止。该次加载恢复同一会话的 162 条历史并保持停止，没有自动发送或继续；后续授权续接及新 run 见 026、V14、V16。完整新游标以本机 `C:/Users/codef/.codex/automations/testont02/monitor-state.json` 为准，不能拿旧消息数判断新会话丢失。

维护时先记录来源与分类，再更新同一编号的事实、状态、证据和下一步。代码、隔离测试、已加载及真实现场覆盖分别填写；没有新增证据不重复报警。涉及活动源码或 Skills 的修复只在隔离目录准备，等真实终态及持久化完成后按既有授权安全加载。常规文档维护不改变试点业务计划、账本、权限或工件。

## 明确边界

V11 本机证据目录：C:/Users/codef/AppData/Local/Temp/locode-pilot-047-safe-load-20261015-1620。loaded-source-manifest.json 保存初次加载事实，skill-lf-normalization.json 与 final-source-manifest.json 保存最终字节哈希；complete-trace-before.zip 和 complete-export-before-verification.json 保存加载前完整 Trace 核验，native-plan-before.json、native-er-before.json 保存原生基线。Maven、编译、活动测试日志及 services-started.json 分别保留，不用旧日志冒充本轮结果。独立审阅记录为 C:/Users/codef/AppData/Local/Temp/pilot-047-independent-review-20261015.json；界面凭证为 C:/Users/codef/.codex/visualizations/2026/10/14/01a138fa-eb33-7833-bf33-8cfd57ff6fde/pilot047-ready-20261015.jpg。

关闭页面后的后台续跑现在及以后均不需要；不建设worker、服务器checkpoint、过程元模型/门禁/设计器或第二个证据中心。父计划typed元数据、强制应用默认计划及跨设备所有权不属于本期实际合同。多计划重合对象沿native CAS，不宣称全局对象锁。

旧S0–S4及3–4.5人周估计不再适用；历史说明可从Git `b9177d40d`检索，无兼容入口/双格式。原用户正文、执行账本及原未知操作继续保存；新格式不自动关闭ShenBi历史样例和真实恢复覆盖遗留。
