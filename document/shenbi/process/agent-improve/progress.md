# Agent 能力完善执行进度

更新日期：2026-10-14。实施范围见 [实施计划](implementation-plan.md)。本表是 B01–B15 批次状态的唯一记录，历史证据追加在下方。

2026-10-14 用户另行授权的六项增量改进已完成，详见[六项增量实施记录](incremental-improvements-20261014.md)。I01–I05关键提交 `20ce63541` 已推送并fetch确认0/0；I06同源API骨架、真实新建缺席读取修复与统一部署完成。最终共享MCP1052通过/1既有Windows权限跳过、Bridge47/47、Java27/27、built stdio3/3和四服务9/9通过，真实UserD只读核验全部断言通过。新骨架未保存或发布，未调用模型或业务；本轮未重新发布npm。原 B01–B15 的完成口径、历史失败及未覆盖边界保持，最终阶段提交号以实际Git记录为准。

### 当前收口：B03/B10/B15当期必要范围完成，历史strict全场景状态保持

2026-10-13 17:50 接续：原 F06 新申请的首次 SUBMIT 实际返回业务800，原 requestId `eedcd474b6554531ab026dcd9e0b72a2` 保持草稿、原明细保持、精确流程查询为0；完整保护回验通过，原失败和所有旧数据保留，禁止重放原 SUBMIT。根因是开发 PAT 合法身份没有浏览器 LoginInfo，流程审计直接取其 loginIp 触发空指针。已将真实服务端请求IP独立传递到现有流程上下文，保留当前操作者、租户、应用和授权；普通浏览器使用真实 LoginInfo IP，定时任务没有HTTP请求则保持空值，不伪造登录或放宽权限。新增三类10项、相关13类97/97通过；首次新测试编译失败保留，修正仅涉及 Mockito 实际参数类型。

B03 共享结构与原生草稿来源门禁已正式集成：共享18/18、ER24/24、MCP102/102、后端相关90/90通过；ER初轮2项、MCP初轮3项失败已保留并修复当前合同错位。B12 两种引擎的 typed API 父代理压缩/重启恢复及版本变更门禁，与既有委派回归共22/22通过；据此完成当期试点与恢复决定；固定夹具恢复验证不代表全部业务语义通过。原质量负例和未证明效率收益保持，API profile仍显式pilot、默认并发3，不扩展专用profile或并发。

远程两提交已正常合并为 `a66b988ba`，同时补齐正式 flowQuery 的 AI 描述，四源合同检查通过。阶段提交 `2e0b12897540ed2b51a47edf89399e35a53a1cb7` 已推送，fetch 确认与 origin/master 为0/0。已依 AGENTS 停止旧后台，执行core/reactor强制install、后台强制package与前端frozen install；Agent API及上游、公开MCP CLI构建完成，真实built stdio3/3通过。8080/5173/3100/8890均已恢复，后台及两前端登录代理code0/captcha布尔、Agent健康及代理、8890目标8080通过；刷新自动恢复普通UserB，开发MCP独立核对为UserD。`application.yaml` SHA256仍为 `2e46ff5f8f23f11092e3ce4193cba87442624c20591a45c51e94d56aa9d1e1a7`，公司MySQL配置保持。构建跳过测试不计测试通过，npm未重新发布。见[本阶段正式检查及原失败](field/mandatory-native-contract-and-recovery-checks-20261013.json)与[四服务部署](field/mandatory-native-contract-deployment-20261013.json)。

B04 按当期必要范围完成。新独立知识问答页 `c72da05eccc2db21790b19ed0393493d` 经公开CLI单件[保存](field/b04-single-page-save-v3-20261013.json)与[发布](field/b04-single-page-publish-v3-20261013.json)通过，绑定 TestOnt01/Toftxj8v 的实际知识库与文档 `934e020e79574813b0da46ee972891cb`。普通 UserB 首轮6/6，真实会话 `46b503e1bb864c9fa2942cac7f2c1cd9` 的应用、租户和知识文件与响应一致，可见答案引用真实文档 ID、哨兵和材料记录的同步文字；刷新后同会话续轮5/5，原问题、来源与应用限定保持。见[首轮记录](field/b04-userb-knowledge-first-answer-20261013.json)、[首轮截图](field/b04-userb-knowledge-first-answer-20261013.jpg)、[续轮记录](field/b04-userb-knowledge-resume-20261013.json)与[续轮截图](field/b04-userb-knowledge-resume-20261013.jpg)。旧[管理往返](field/b04-management-roundtrip-20261013.json)证明实际创建/名称更新/增量同步及完整回读；[两个真实应用隔离](field/b04-real-cross-application-read-20261013.json)6/6、错误应用直接 KB/文档 ID 均404且原文保持。正式 Hono 回归覆盖未归属保留、错租户/应用、直接文件 ID 和恢复后归属复验，见[Web API266/266检查及原日志](field/b07-independent-search-wiring-checks-20261013.json)。真实跨租户资源和历史未归属记录没有现场样本，保留为覆盖边界，不再阻塞当期收口。SSE正文不可得、刷新网络截断保持；新答案不作为本轮新同步或完整工具轨迹的证明。下方早期“普通身份/模型引用未验”记录是当时状态，原件不改写。

F08 日志页 `4567403125bb3dbd6fcc36` 的正式 diff 精确仅四个 `render.component`（操作时间、操作对象、操作人、关联单据）由 `span` 改为 `Typography.Text`，原生模块 null、正文模块 `TestOnt01_common`、布局/表达式/事件/ID和业务API保持。原 stage `locode-stage-mv6ifxkk-7d722b6697fe08` 只提交一次，48/48、completed/replayed=false，workspace1150/app126/generation1；单次发布28/28、独立完整正式正文与摘要匹配。见[单件保存](field/f08-log-page-save-v2-20261013.json)与[实际发布](field/f08-log-page-publish-v2-20261013.json)。普通 UserB 正常日志页现存一行显示 `2026-10-12 00:00:00`、仓库、`Uuxbgvbt` 与 `B15_F08_TEST_20261012`，未知组件消失，见[真实DOM](field/f08-userb-log-page-repaired-visual-20261013.json)及[截图](field/f08-userb-log-page-repaired-20261013.jpg)。只验当前这一行，没有新业务写入或新增日志，不宣称全部历史行、F08全场景或历史strict B15整体通过。正常 UserB LIST和CREATE的原业务403、此前Bubble能力回答与菜单导航证据保持。

F06 修复部署后的[新完整预检](field/f06-patfix-new-requests-prepare-v5-20261013.json)880/880通过，SAVE/SUBMIT/审批/模型调用均零，原失败草稿与旧数据保留。两条新申请已由普通 UserB 正常页面分别执行通过/驳回，实际HTTP200/code0；[普通页面与本人待办](field/f06-userb-two-terminals-and-own-todos-20261013.json)记录本人待办GET三条旧任务保留、两新节点缺席。普通页面成功回执及实际只读结果独立保留；随后v4完成原生双终态与已声明范围保护，B09当期代表性能力完成，计划acceptance与历史strict B15整体仍未通过，详见下方。不重放原失败SUBMIT。该待办查询未给出可办理导航卡片，不计待办导航完成。原生 `x-agent.admission.assistantWriteEnabled=false` 声明保持，当前并非生产强制拒绝开关；本轮没有由Bubble执行审批。B03已部署的90Java/102MCP/24ER/18schema合同现已完成真实共享H2草稿创建96/96、候选87/87和选定f068单件保存96/96，详见下方最终证据；此前83/83只读预览独立保留，多库及同名表边界保持。B12 当前试点与恢复决定完成，正式22/22及原质量负例保持，不宣称效率收益。B07 公司DNS仍将官方域名解析为 `198.18.0.47`，公网安全拒绝的[原v7记录](field/f02-b07-stdio-research-readonly-result-v7-20261013.json)和[网络边界](field/b07-stdio-v7-materials-and-network-boundary-20261013.md)保持，不提前标整体研究配对通过。

F06 原生终态只读核验的两次失败独立保留：[v2](field/f06-patfix-new-requests-terminal-readback-v2-20261013.json)117项中116通过，缺少同会话context前置，未取得正式审批核验；[v3](field/f06-patfix-new-requests-terminal-readback-v3-20261013.json)130项中129通过，最后正式approve读回断言为false。v3暴露生产reader误从 `/res/meta/table` DTO读取columns，真实列在 `/res/meta/columns` 分页；正式读取修复与回归现已部署。两轮原失败均为只读、零业务写入/审批重放/模型调用，原件不改写；独立v4随后完成原生双终态及全部已声明范围保护，结果与计划acceptance边界见下方，不把v2/v3升级通过。

B03 按当期必要范围完成。实际[共享草稿创建](field/b03-live-source-create-v2-20261013.json)96/96，原生tableId `1aj61t98Sq-I8cVrvwlFng` 与fingerprint `4389df672d66de5ec0acd7f9b56b86e5da561349363f03434b943ff032d37c03` 来自原成功回执及独立native/public回读；[两列候选](field/b03-live-source-candidate-readonly-v2-20261013.json)87/87，正式validate通过，diff只新增目标表、graph.tableIds和graph.tables三项。随后[选定设计单件保存](field/b03-live-source-save-v2-20261013.json)96/96，SHA256 `a647bff01f27098d9defded32b5e9c116c7e3922ef43aa17715be4c1774ca8a6`；所选doc `f068997d8e364ed5b3e675bf0f0a1f06` 的原stage `locode-stage-mv6mozsq-fad4a51f25cfd`仅一次commit，completed/replayed=false，workspace1151/app129/generation1，仍unpublished。实际操作者UserD，ID/NAME两列的sources.draft绑定真实草稿，原graph身份和资源/CAS保持；独立publicstdio与native全文等于已审候选。共19份可读原生正文含所选f068，18份未选旧正文（含dirty f57）保持；另testStats不在manifest，仅摘要身份保持，不计20份全文。其它page/API/flow保护为完整node元数据/版本，不能扩大成正文全读。零DDL、业务DML、物理发布、全局sync/outbox和模型调用。此前Browser未选/选定及假来源拒绝记录保留，正式多库/同名表回归支撑能力边界；本轮新f068未单独取得UserD Browser正文回读，不冒称自主模型生成或每项工具双入口现场均通过。

B03 的原始助手、输入、候选和四份追加日志已按原字节归档，见[归档](field/b03-single-native-source-reviewed-evidence-20261013.zip)、[清单](field/b03-single-native-source-reviewed-evidence-20261013-manifest.json)及[离线核对](field/b03-single-native-source-reviewed-evidence-20261013-offline-checks.json)。30个归档成员的完整性检查通过，12/12事实核对及4份日志的595事件回放闭合；这些只证明原始证据一致性，不新增业务验收。

B09 按当期验收执行器代表性能力完成。F06 的正式 built CLI [v4 原生终态回读](field/f06-patfix-new-requests-terminal-readback-v4-20261013.json)1175/1175通过，SHA256 `213eba5217c5755805ca2f8d353af40204ff6d2ae9e3adf7d2dac4ebe1e25334`，`fullPostProtectionVerified=true`。申请人为UserD，实际审批者为普通UserB/Uscubjwi；通过分支instance C、node C/agree、业务approved，驳回分支instance F、node C/reject、业务rejected。实际流程/发布版本、节点、审批者、业务行与已声明有限范围的完整保护读回一致；82次原生只读HTTP（含一次contents:batch POST）、14次协议调用，零新增SAVE/SUBMIT/审批/暂存/提交/发布/模型调用与自动重试。工具未收到真实登记的acceptancePlan，官方acceptance仍为unverified，原因是明确登记的业务计划缺失，`fullF06Acceptance=false`保持；本轮完成的是原生verification的代表性双终态能力，未附计划ledger证明，不宣称全部油料需求、全年运行或未扫描全局旧行验收通过。七份原始journal经[独立离线回放](field/f06-patfix-journal-terminal-offline-audit-20261013.json)36/36事实核对、7/7终态闭合，原文件字节与失败统计保持；不构成计划ledger验收。B03真实共享草稿与选定设计保存现已完成，B10/B15当期必要范围随最终证据收束；原strict全场景与计划ledger未升级通过。

审批读取修复已通过独立 `/res/meta/columns` 分页及首尾元数据fence回归23/23，typecheck/format通过，实际built stdio3/3；按AGENTS完成Java17强制core安装、API打包、pnpm frozen install及Agent/公开CLI构建，四服务健康、登录和代理验证通过，见[修复部署](field/approval-native-columns-deployment-20261013.json)。运行中前端锁定schema输出造成首次上游构建失败、随后依赖CLI构建失败，两份原日志保留；停止确证监听者并按依赖顺序构建后成功，两次skipTests打包不计测试通过。38件有限助手/输入/冻结材料及11日志/部署PS1已按原字节归档，见[归档](field/f06-patfix-requests-terminal-helpers-20261013.zip)与[清单](field/f06-patfix-requests-terminal-helpers-manifest-20261013.json)；ZIP解压逐字节/SHA/CRC核对通过；manifest保留独立扫描前的pending历史标签，主代理随后内存扫描41文件/57ZIP成员、当前凭据零命中，未输出凭据值。不将此归档或部署作为业务验收证明。

B05 按当期必要范围完成。既有菜单/角色原生完整快照、单次提交、未选项保护、旧指纹拒绝、完成幂等和撤权恢复保持，见[F07](field/f07-b15-testont01-20261013.md)与[撤权只读判读](field/f10-guard-readonly-adjudication-20261013.json)。UserD实际允许，普通UserB的[LIST](field/f10-userb-normal-browser-list-denial-20261013.json)及[CREATE](field/f10-userb-normal-browser-create-denial-20261013.json)均为HTTP200/业务403，普通拒绝不能只按空页面判定。共用权限服务的跨调用身份、冲突、未知回执及恢复由正式回归覆盖；外部UserB PAT未建立/未现场验证，真实权限专属网络故障未注入，不冒称现场通过，也不新增矩阵阻塞当期交付。

B07 按当期产品能力与安全负例范围完成：提取、分页/全文hash、独立Search MCP、来源读取与PDF公开分发已实现、检查并部署。Browser实际官方fetch/hash已有正例；stdio v7 Word1/1、PDF26/26全部正文/hash及来源隔离负例通过。原[339/340结果](field/f02-b07-stdio-research-readonly-result-v7-20261013.json)的整体false保持，唯一官方URL fetch因公司DNS把 `std.samr.gov.cn` 解析为 `198.18.0.47` 而被公网安全门禁拒绝，见[有限判读](field/b07-stdio-v7-materials-and-network-boundary-20261013.md)。未发现可合法复用的已配置Node代理，同官方URL公司网络正向配对明确等待外部条件，未改为passed；不会为此加代理能力、改模型URL、添加凭据或绕过网络门禁。此处是能力正确执行既有安全合同后的环境阻断，不是提取/搜索/来源服务尚未实现。历史v3～v6失败、empty结果与未取得的完整Browser载荷不重计。

B08 按当期计划与进度合同完成。新的fresh built stdio[重启只读恢复](field/b08-b10-plan-restart-stdio-readonly-v1-20261013.json)16/16通过，SHA256 `174aadc490b872e7d54880787425f0f810c40f0ffa5380e595638ea6f20694ab`；真实UserD/TestOnt01及原生plan `0d53504c61dc4d5fbf4488e36818b2cf`完整source、identity1146与原Browser保存投影一致。5目标/16要求/12未分配完整保持，两API runtime stale、其余三目标 runtime unverified、全部publication unverified；零stage/commit/publish/业务/模型调用，无自动重试。既有Browser原stage单次保存、完整保护、过期CAS拒绝及未知receipt只读恢复证据保持。B10当前原生计划/身份配对、F06完整原生终态v4及B03正确保存完成，按当期必要开发能力对齐收口，历史strict全场景未标通过。B04/F08里程碑 `489235de9` 已提交、推送并fetch确认origin/master为0/0。

当期 B10/B15 必要范围据此收束：共用Browser/stdio能力、schema、身份/应用/模块/资源与版本合同已有正式检查，原Browser计划1146与fresh builtstdio16/16接续、真实材料全文、菜单权限、页面/API小闭环、知识问答/导航/图表、审批双终态及本次正确DB保存分别有代表性证据。Bubble只通过应用内运行时验收，不含Bubble MCP。B07官方URL公司网络配对仍为339/340、整体false；无登记acceptancePlan的官方acceptance仍unverified，fullF06Acceptance=false，原计划12项未分配及样例未批准条款不补成passed。F08多轮补参、撤权后重发现、活动待办导航及相应业务PUT/DELETE没有新增现场验证，正式runtime-forms/selection/四方法transport与真实POST只支撑当期能力收口，不代表F08全场景通过。

本轮新MCP修复仅由本地源码/公开CLI构建、分发检查与部署验证；同事此前已发布npm 4.1.0的信息保持，本轮没有重新发布npm。外部客户要获取本轮新修复，仍需实施人员后续正式发布，不能将本地新CLI当作npm已更新。F06+B08关键阶段 `b91f67a20` 已提交、推送并fetch确认origin/master为0/0；最终阶段交付包括B03、最终文档及原始证据；对应提交号与远程同步结果以Git实际记录为准。

### 此前阶段接续（历史记录，状态以当前收口与唯一状态表为准）

阶段提交 `585275e0d6341aa093c327645dca9c22a03856ea` 已推送并 fetch，当时 origin/master 为 0/0；70 个相关文件中 44 份 field 原件的 Git blob 与本机字节一致。提交前对 70 文件及 115 ZIP 成员作当前凭据内存比对，无命中；本机配置与 `document/clean-doc.md` 未纳入。后续 PDF 分发修复、正式检查及 F06 暂存证据已提交为 `cebf05ed8`，17 个相关文件中 9 份 field 原件字节一致，扫描 17 文件及 29 ZIP 成员无当前凭据命中；正常 push 因远程新增两提交而拒绝，fetch 后为本地领先 1、远程领先 2。完成正在冻结的接口保存/发布保护回验后，正常整合远程并按 AGENTS 重建、安装依赖、重启及推送；不强推。没有重新发布 npm。

B07 外部 stdio v3 已完成初始化、工具与 Skills 发现、应用上下文，以及 Word 的完整读取：3269 个 UTF16 字符、正文 hash 与 Browser 原件一致；PDF 工具实际返回 `DOMMatrix is not defined` 后停止，77 项断言中 76 通过、1 失败，零写入、模型调用和自动重试，见[原回执](field/f02-b07-stdio-research-readonly-result-v3-20261013.json)。根因是公开 CJS CLI 内联 PDF.js 后破坏原生 canvas 的模块路径；现将 `pdf-parse` 作为正式运行依赖，继续复用共享解析器。正式安装和 frozen install、构建、类型检查通过；公开包 14/14、既有 built stdio 2/2、新增真实 PDF 单例 1/1（完整分页/hash/第220页、损坏后恢复）通过。新单例最初因 Windows preload 路径启动失败，改用 file URL 后通过，失败日志保留。锁文件只增加公开包的三个依赖登记行；未改共享运行源码或发布版本，见[正式检查](field/b07-public-cli-pdf-distribution-formal-checks-20261013.json)。新的现场配对仍待执行，不以本地测试替代 B07/F02 整体验收。

新的 stdio v4 在 TestOnt01/TestOnt02 上下文均回复后，材料调用尚未 dispatch 时遇本机 `PermissionError` 停止，见[原回执](field/f02-b07-stdio-research-readonly-result-v4-20261013.json)。65 条已记录检查通过，6 条协议请求均回复（实际4次 tools/call）；工具计数5包括下一材料调用进入函数后的计数，不能据此声称发生第7条请求或完成材料解析。异常未保存调用栈，文件 freeze 与 journal 持久化位置尚不能区分；不归因授权或 PDF，不重试原请求，后续诊断另存新轮。

独立诊断 v5 将异常定位到验收助手的 `persist`；v6 再定位到其中的 `truncate` 系统调用，见[v5 原件](field/f02-b07-stdio-research-readonly-result-v5-20261013.json)及[v6 原件](field/f02-b07-stdio-research-readonly-result-v6-20261013.json)。v6 已记录 135/135 检查、13 条协议回复和 Word 完整正文/hash，PDF 提取及四页读取后在下一请求前的本地记录截断处停止，不能记完整 PDF 或研究配对通过。同目录 320 次纯本地存储复现均成功，只能确认真实拒绝操作，尚不能断言操作系统根因。下一轮收敛为追加式请求记录和一次性终态 JSON，保留原失败、脱敏、有限预算及零自动重试；这属于验收助手问题，不作为全部产品工作的外部阻塞。

独立 v7 现已通过公开 CLI 读完 Word 1/1 页、3269 UTF16 字符及 PDF 26/26 页、102534 字符，原文件与全部正文 hash 一致，并核对到 PDF 第220页末尾；应用隔离和来源反例通过。339/340 中唯一失败是官方 fetch 的公网门禁：公司 DNS 将 `std.samr.gov.cn` 解析为 `198.18.0.47`，按合同拒绝；搜索实际为 empty，不记命中。追加 JSONL 471 事件完整落盘，独立回放 4/6，仅整体成功及全部断言为假。保留[原失败](field/f02-b07-stdio-research-readonly-result-v7-20261013.json)和[专项判读](field/b07-stdio-v7-materials-and-network-boundary-20261013.md)，不重读材料、不删除门禁，不升级整体研究配对。

F06 v9 单次公开暂存成功，原 stage 为 `locode-stage-mv69j0ta-c486eb12dc1438`，精确两份 API update，787/787 检查通过；随后独立完整只读回验 757/757，通过全文比较确认保护范围与暂存前相等，见[暂存](field/f06-two-api-artifact-stage-result-v9-20261013.json)及[回验](field/f06-two-api-artifact-stage-readback-v9-20261013.json)。两次分别 66/65 个原生 HTTP 读取，各含一个只读 contents:batch POST；没有原生提交、发布、业务或模型调用。完整 v7 准备另有[独立审计](field/f06-two-api-artifact-v7-independent-audit-20261013.md)120/120。当前仅完成本机暂存与保护回读；两接口保存/发布、两个新申请与 UserB 正常页面通过/驳回仍在推进，不变更历史申请。

后续只提交该原暂存一次，604/604，原生回执为 workspace revision 1148、应用 projectRevision 121、generation 1，精确 SAVE/DETAIL 两个 update，无发布或业务调用，见[保存原件](field/f06-two-api-original-stage-commit-result-v1-20261013.json)。独立完整只读回验 979/979，66 次原生读取含一次只读 contents POST；五个正式 API 正文、数据库元数据/受保护数据、角色权限、流程、页面、菜单、统计及 F02 原文保持，只有选定两份草稿及对应版本/发布状态、应用维护时间按保存变更，见[完整回验](field/f06-two-api-original-stage-commit-readback-v1-20261013.json)。保存层已通过；发布及两个新申请的 UserB 双终态仍待验。

发布 v1 在零发布时因误将原 operation 的原生树与含附加 apiTaskType 的 snapshot 树比较而停止，原保存回执完全相同。v2 只修比较基线，保留[原失败](field/f06-two-api-publication-preview-v1-20261013.json)；双接口[只读预览](field/f06-two-api-publication-preview-v2-20261013.json)551/551、完整必要正文前后相等。SAVE 原预览确认仅一次，567/567，[实际发布回执](field/f06-two-api-publication-save-confirm-v2-20261013.json)observed；随后[完整原生回验](field/f06-two-api-publication-save-readback-v2-20261013.json)831/831。DETAIL 原预览确认也仅一次，594/594，[实际发布回执](field/f06-two-api-publication-detail-confirm-v2-20261013.json)observed；[完整原生回验](field/f06-two-api-publication-detail-readback-v2-20261013.json)839/839。应用121→122→123、workspace1148/generation1保持，两个已存草稿与正式配置一致，九表元数据、受保护数据、旧申请、其它工件和角色等保持。两笔新业务与 UserB 双终态继续进行，不以发布成功替代运行验收。

新业务[只读基线](field/f06-new-requests-prepare-v1-20261013.json)788/788，全文等于 DETAIL 发布后回读。首笔[原 SAVE](field/f06-new-requests-approve-result-v1-20261013.json)已成功一次，真实主键 `eedcd474b6554531ab026dcd9e0b72a2`、一条明细，仍为 draft，SUBMIT 为0；因生成时间返回9位小数而原生回读为6位，验收助手的字符串比较停止。原失败保留，[同主键独立回读](field/f06-new-requests-approve-original-readback-v1-20261013.json)成功，完整行和明细保持。原生元数据声明 TIMESTAMP、java.sql.Timestamp、scale6；用当前后台 H2 2.3.232 的独立内存库 CAST 验证该精度四舍五入及跨秒进位，不视为现场物理DDL检查。后续只接续尚未尝试的首次 SUBMIT，不重做 SAVE。

正常 UserB 的8890申请页已实际发起 LIST GET，以及一次填入独立测试标记的 CREATE POST；两次均 HTTP200、包内业务code403，申请人角色拒绝，见[LIST 原响应](field/f10-userb-normal-browser-list-denial-20261013.json)及[CREATE 原响应](field/f10-userb-normal-browser-create-denial-20261013.json)。空列表本身不作为权限证据。Bubble 新会话已实际回答当前可用业务并提供操作日志菜单入口，点击后正常进入正式页面；见[真实回答及限制](field/f05-userb-normal-bubble-capability-answer-20261013.json)。流式正文未能从 CDP 读取，故仅证明可见回答、入口及页面请求，不宣称完整能力目录、零副作用或完整工具轨迹。日志页四个旧 span 渲染器显示未知组件，最小 Typography.Text 替换已通过正式结构校验，尚待保存、发布和运行回验。

F06 原申请的首次 SUBMIT 已实际调用一次，返回业务code800：合法 PAT 认证没有会话 LoginInfo，流程创建日志却直接调用其 getLoginIp。原[提交失败](field/f06-new-requests-approve-submit-result-v3-20261013.json)完整保留；随后只读[同主键](field/f06-new-requests-approve-original-readback-v3-20261013.json)确认申请仍为 draft、整行及明细相等，[按原业务主键查流程](field/f06-original-submit-flow-query-readonly-20261013.json)返回0实例。没有重放 SAVE/SUBMIT，也未创建第二条申请。先修正可信请求审计上下文传递，再以新验收记录完成 UserB 双终态；源码预期回滚不替代以上现场观察。

阶段提交`29715ec25`已推送并fetch确认origin/master为0/0，包含27个相关文件；21个field文件的Git blob与原始本机字节一致。Gateway修复检查、F02原生草案保存/正常IDE读取、真实独立搜索探测及有限助手批6均已归档；当前凭据内存比对26文件/32ZIP成员无命中，ignored配置和`document/clean-doc.md`未纳入。JSONL追加日志也设置原始字节保留。没有重新发布npm。

B03 已补齐嵌入式 `.db.json` 公共入口，明确原生 docId 与可信路径身份必须一致；保留完整 V2 tableDesign 正文，沿用现有模块和 CAS 校验。新15项正反例在相关216/216及最终MCP999项（998通过、1项Windows符号链接权限跳过）中，Skills85/85、公共包14/14、built stdio2/2及构建/类型/格式检查通过；原红测和有限完整日志保留，见[实现检查](field/b03-runtime-db-implementation-checks-20261013.json)。本机11个Skills已正式更新并doctor回读为current/0冲突，见[安装](field/b03-db-skills-install-20261013.json)。这些夹具不代替原生选库/保存。普通Browser本轮实际列出H2的两个设计文档并等待AskUserQuestion，根明确选择隔离的`f068997d8e364ed5b3e675bf0f0a1f06`继续准备，尚未提交或建表；见[未选择现场](field/b03-browser-selection-unanswered-20261013.json)。多库与同名表等原完成标准保持。

B07 独立官方 Search MCP 的21个活动实现、调用、导出、测试和锁文件路径已完成；研究94/94、Web API266/266、bridge33/33及上述共享MCP检查通过，见[正式检查](field/b07-independent-search-wiring-checks-20261013.json)。3100/PID10504以用户指定Anthropic模型接口和`zhipu_mcp`搜索配置启动，health/model-options通过；[首次格式回读失败](field/b07-research-provider-3100-deployment-20261013.json)与[修正启动](field/b07-research-provider-3100-deployment-v2-20261013.json)分别保留。启动入口`server.cjs`为152字节包装文件，其SHA为80f4e214…；实际`server.mjs` bundle为6063346字节、SHA为e40c5e74…，部署报告的builtServerSHA256对应后者。独立复核两文件构建时间和21源摘要一致，无构建覆盖；后续执行绑定分别核对入口与bundle。

Browser研究trace`trace_bd078874-896c-4179-96d8-62e22af10934`已end_turn，观察到Skill2、ToolSearch1、ReadSkillResource1、search1、fetch1、read9，共15次工具元数据。实际公开HTTP搜索回执为failed、RESEARCH_SEARCH_FAILED、retryable=false、零来源；同一官方标准URL的fetch返回200和完整markdown，见[原HTTP回执](field/b07-browser-public-http-bodies-20261013.json)。模型UI报告35529字符及9页读完，但归档[trace](field/b07-browser-research-trace-20261013.json)的完整参数/结果被redact，须区分实际HTTP正文核对与每页read载荷证明；网络捕获truncated，不能宣称完整网络零写。正在定位真实搜索失败，不以获取页面成功替代搜索验收。stdio研究尚未调用，B07/B15不记通过。

F06最新v5只读预检50次GET、5次协议调用，在申请头表totalRows1805超过1000行上限时中止，零stage/commit/发布/业务/模型调用，见[原失败](field/f06-two-api-artifact-prepare-v5-20261013.json)。审阅后的v6只将头表保护改为已登记B15请求的原生requestId精确读取，并用两个新marker的原生collector查询确认零行；九表完整元数据、六库存及仓库全行和完整工件保护保持，预算不提高。未全读的1805旧头及9968旧明细不宣称逐值不变；总数仅观察。v6一次只读预检60次GET、5次协议调用后中止，633/634断言通过，stage/commit/发布均零，见[原回执](field/f06-two-api-artifact-prepare-v6-20261013.json)。唯一失败是两个原生DTO的空值序列化差异：batch省略8个顶层键，直接GET显式null，26个共同字段及身份/版本一致；尚未完成完整前后保护回读。只修正这一跨源空值比较，保留两源原始DTO、各自完整前后比较和全部身份/版本门禁后继续预检；两接口保存、发布、新申请与UserB双终态仍待实际执行。

B03同库双文档现场已实际要求选择，选择隔离文档后助手再次请求同范围确认，额外续轮保留为人工干预。随后的编辑预览把生成的本地ID填入`sources.draft.id`，并将列放在顶层，缺少真实共享草稿回执和权威source列；根代理拒绝该编辑并终止本次尝试，见[拒绝证据](field/b03-browser-design-proposal-rejected-20261013.json)。选目标门禁和正确生成/保存分别记录，不能把已选择文档升级为生成或原生保存通过。

B07正式编译provider的一次有限现场诊断在initialize200（214字节）、initialized202（空正文）后失败，共2次HTTP、零GET/工具检索/模型/Locode平台调用，见[诊断](field/b07-production-factory-search-diagnostic-v2-20261013.json)。因此仅修可选GET405不足；继续核对SDK主动取消响应正文与包装流的并发边界。诊断完整消费bounded clone会改变取消时序，只证明本次响应状态和失败位置，不认定为此前Browser失败的唯一根因。

最新接续已修复 guarded stream 被 SDK 取消后继续 enqueue/error 的竞态，保留原有大小、时间和协议门禁。真实 SDK 的本地红测4通过/3失败，修复后7/7；正式研究9文件97/97、Web API266/266、Node两端类型与构建、Web API构建及公开导出检查通过，见[本轮正式检查](field/b07-stream-cancel-formal-checks-20261013.json)。3100/PID21076使用用户指定的Anthropic地址和本机ignored凭据，入口CJS与实际MJS分别冻结，见[部署v3](field/b07-research-provider-3100-deployment-v3-20261013.json)。未重建被冻结的外部MCP CLI，也未重新发布npm。

同输入Browser新回合的公开搜索HTTP200、status=empty、零来源且无error；官方fetch完整35529个UTF16字符/39491字节，正文hash与UI一致。14次工具、15轮模型请求及137453ms是本回合观察；实际usage/费用和9页完整read载荷未取得，网络捕获截断，不能宣称效率改善、完整零写或全部来源分页通过，见[独立判读](field/b07-browser-research-after-fix-independent-analysis-20261013.md)。外部built stdio v2在首次initialize90秒未确认时停止，14条已记录断言通过，但材料/搜索/分页均未调用；[原回执](field/f02-b07-stdio-research-readonly-result-v2-20261013.json)保持失败边界，正在补充有限子进程退出/EOF诊断，不自动重试原请求。

F06 v7只读准备已完成：1462/1462断言、130次原生读取（其中2次contents:batch为只读POST）、19次协议调用，完整before/after相等，workspace1147/generation1；stage、原生提交、发布、业务和模型调用均零，见[完整准备](field/f06-two-api-artifact-prepare-v7-20261013.json)。仅允许跨源省略的八个明确null顶层字段，保留各源全文和其他全部门禁。SAVE/DETAIL原生版本分别900/150，完整差异限请求元数据迁移及SAVE仓库数组判断。实际准备耗时828秒，900秒预算保持；下一步将单次stage与其后只读回验分开，避免第三次完整捕捉消耗同一预算。尚未把准备通过记为保存、发布或双账号审批通过。30份有限助手/输入/本地红绿测/正式日志保留于[原始证据清单](field/b07-search-cancel-and-f06-preflight-reviewed-evidence-manifest-20261013.json)。

F06两接口的只读预检v2完成22次GET后，在已发布页面的topUnit断言处中止：返回的pageId/applicationId正确，topUnit为null，嵌套page.moduleId仍为原审批模块。原生页面接口直接返回已发布PO的该字段，不能用伪造夹具假定其有值；保留[原预检](field/f06-two-api-artifact-prepare-v2-20261013.json)。本次0stage/commit/发布/申请/审批，正在以实际页面结构、独立应用租户和模块归属完善精确校验。

后续v4按真实nullable页面字段及独立应用/模块归属完成该检查，但在申请明细全表保护中取得真实总数9968，超过执行器1000行上限，保留[完整失败](field/f06-two-api-artifact-prepare-v4-20261013.json)。本次46次GET、5次协议调用，仍为零stage/commit/发布/业务/模型调用。下一版保留九表完整元数据、六库存表及仓库全行、申请头有限全行保护；只将大明细表改为已知B15请求的原生requestId精确查询。记录其全表计数不替代9968行逐值未变证明，新增marker仅以申请头collector精确查询确认零行。接口草稿元数据保存不执行业务SQL，双账号实际运行仍需另验两份新申请及库存副作用；不提高扫描上限或把未读范围记为通过。

F02 Word/PDF需求草案已通过正式MCP单件保存：原暂存`locode-stage-mv63eu7r-b4758c8ab6e258`仅提交一次，completed/replayed=false，原生docId`7054182bb8504ec380cae5473a2f7cf3`，workspace1147/projectRevision120/generation1。完整原生正文严格等于审阅候选，32条requirements的checks均空；原五份需求/计划完整正文与draft、原16条requirements及未选树节点保持，目录仅新增一项，workspace管理行的摘要/更新时间随目录维护更新。60/60回读及独立复核43/43通过，见[阶段记录](field/f02-oil-requirements-native-draft-20261013.md)。正常IDE刷新自动恢复UserD登录，新文档全文58069字节与候选相等并显示已同步；[Browser记录](field/f02-native-requirement-browser-20261013.json)只证明此界面结果，不宣称完整网络零写。仅完成草案持久化，不是业务批准、计划登记或F02/B15整体通过。v2默认应用配置假设与v3会话未读Skill的两次prepare失败均保留，零stage/commit；v4通过正式skill_read而非绕过门禁。

审批接口的元数据迁移发现现行 Gateway 转换器会把已有图的独立 description 改成 API 名称。最窄修复保留已有描述（含空、null、缺省），新图仍以名称初始化；实际完整 DETAIL DTO 回归证明只迁移请求元数据时图全文不变。原代码6项中5项失败，修复后6/6；生产定向34/34、MCP完整983项/982通过/1既有跳过/0失败、公开包14/14及实际构建stdio2/2通过，类型、格式与构建通过。见[本轮检查](field/f06-gateway-description-checks-20261013.json)。这些是代码与构建入口检查，尚未保存或发布现场两接口，也未新增审批实例。

智谱官方独立搜索MCP已真实完成一次目录探测：initialize200、initialized202、可选GET405、tools/list200，共4交换、0检索调用。实际返回的唯一工具是`web_search_prime`；文档中的产品名称`webSearchPrime`不能当 wire 名称。执行器原名称断言失败保留为[原始记录](field/b07-zhipu-search-mcp-schema-probe-20261013.json)，不改写成整体验收通过。随后按真实schema独立检索一次，5交换/1次tools-call/HTTP200，返回唯一text JSON中一次内层JSON数组的7条title/link/content/refer记录；没有docs.bigmodel.cn行，平台本地域名过滤应得到empty，不能将上游筛选参数当成已遵守的证据。见[实际检索](field/b07-zhipu-search-mcp-single-call-20261013.json)。两端共用研究服务接线仍待完成，用户的Anthropic模型地址和格式保持。

用户随后提供新的 GLM 凭据及 `https://open.bigmodel.cn/api/anthropic`，已仅写入本机忽略文件并以 Anthropic 格式重启 3100/PID31256。09:24:15与09:44:00两次真实续轮均以end_turn完成，保留[首份完整可见结果](field/f02-user-anthropic-model-result-20261013.json)与[v3结果](field/f02-user-anthropic-model-v3-result-20261013.json)。原Word/PDF会话经正常历史入口恢复，没有重复上传。v3独立质量审计确认前轮7项残差中6项在文字层修复，016失败验收台账口径仍有1项P1部分修复；另有明确标注的单句人工候选，未冒充第四次模型输出或业务批准。32条款、21问题及8项未决blocker保持；本轮未批准草案已保存为独立原生需求文档；研究接线与F02/B15整体验收仍未完成。见[独立审计](field/f02-user-anthropic-model-v3-quality-audit-20261013.md)。原429、PDF解析失败与旧凭据授权历史均保留，不声称旧凭据已经撤销。

正式PDF构建依赖修复已部署，同一白皮书在两个公开附件入口共四次读取成功，损坏PDF两次失败且未污染后续读取；构建产物回归2/2、原WebAPI263/263保留。见[正式部署](field/agent-web-api-built-pdf-deployment-20261013.json)。可见模型报告220页/4553提取行、已读1–7页与完整工具返回正文分开记录；这份阿里低代码引擎白皮书只作外部参考，不作Locode实际能力证明。Anthropic模式下现有chat_zhipu_web_search选项不能形成原生搜索，独立研究现场继续待验。

CREATE原测试结果的独立只读恢复v2完成387/387；原progressStage回写前253/253，随后只提交该原暂存一次，379/379及原生全文回读通过，计划/workspace1145、应用projectRevision118分别核验。没有重跑测试或重建暂存，原超时与版本误判保留。见[恢复](field/f09-scoped-saved-create-recovery-result-v2-20261013.json)与[原暂存提交](field/f09-scoped-saved-create-progress-commit-result-v6-20261013.json)。旧计划基线的两项正式调用均写前拒绝，87/87、零新增暂存或提交，见[冲突反例](field/f09-scoped-plan-stale-baseline-result-v2-20261013.json)。

普通浏览器工作台已加载1145计划，审阅三个所选目标及全部五目标的登记闭包；独立只读保护基线267/267、真实暂存预览338/338。正常UI仅提交原stage `locode-stage-mv60q032-b3ebc3993aeb9` 一次，completed/replayed=false，单件计划revision1146、应用projectRevision119，完整网络窗口确认一次commit POST且10个响应均200，见[公有原提交](field/f09-business-progress-browser-original-commit-20261013.json)。随后[完整原生保护回读](field/f09-business-progress-browser-capture-after-perf-v3-20261013.json)667/667，100个只读步骤、仅一次原operation receipt GET；九工件、旧三文档、API用例/lastRun/发布、页面、数据库三层和全部行、统计及未选范围保持，执行器115源文件至终态未改。没有重建暂存、重跑用例或重放提交。16项分母及12项未分配要求保持；本次暂存将两API历史运行证据记为stale，不新增runtime pass，五目标仅saved/structural/criteria通过、published均unverified。这里只完成本次Browser静态进度回写，不升级F09/B15整体验收。

UserB独立登录状态保持。F06只读仓库查询18次GET、零业务写入，明确使用现有隔离验收仓库B15_F08_TEST_20261012。第二份完整预检14次GET后因helper把SUBMIT的requestBody误按params读取而中止，100项中99通过、零申请和审批写入，见[原始失败](field/f06-two-instance-readonly-preflight-v2-failed-20261013.json)。随后五个已发布API的只读合同读取8/8通过；完整图审查发现SAVE/DETAIL旧body参数需迁移canonical requestBody，SAVE仓库查询返回数组而条件误读objList。正在准备仅两接口正文元数据及一个条件的最小修正，尚未保存、发布或执行业务。见[完整合同审计](field/f06-five-published-api-contracts-audit-20261013.md)。另外三接口、审批版本和九张表继续保护；不新增旧参数兼容分支。

Browser原提交完整保护成功后，解除执行期115源文件冻结；审批回读只改为现有正式`/app/info/resources/services/{applicationId}`路径，保留分页与原授权校验。新MockMvc原生路由/开发拒绝3项与PAT29项实际执行32/32，MCP相关66/66、唯一全包977项/976通过/1跳过/0失败，类型/格式及vendor build通过；公共standalone build及14/14、真实built stdio2/2也通过。首次Maven默认skip日志保留，另用`-DskipTests=false`执行，不计跳过构建为测试。见[完整检查](field/f06-approval-native-resource-checks-20261013.json)。这里只修复回读代码并验证本地构建，未代替现场新实例、UserB双终态或重新发布npm。Browser后置保护另经纯journal独审131/131，九项保护负例拒绝，有限复核材料见[批4](field/helper-review-materials-batch4-20261013-manifest.json)和[批5](field/helper-review-materials-batch5-20261013-manifest.json)。

阶段成果提交`944e2b043`（计划进度Browser回写、PDF正式产物修复、精确统计读取、审批回读路径及完整检查/现场证据）已推送；随后fetch与origin/master为0/0。112个相关文件纳入，84个field文件的Git原生blob与本机原始字节相等；证据保留CRLF并启用识别CR行尾的正常空白检查，无修改原报告字节/摘要。提交前112文件及196个归档成员的当前真实凭据内存比对无命中，ignored配置和用户文档`document/clean-doc.md`未纳入。原`058d8c568`等历史阶段仍保留。F02草案保存及F06两接口修正继续进行，不改变B00–B15完整目标；editor-ui755/782、27既有失败保持，不以定向检查通过宣称整包通过。

### 新计划的原生验证接续

正式现场预检已保留三次只读中止：首次误取树摘要中的版本，v2 完整正文比较误拒两条 Java bean 通道的顶层省略/null差异；v3 的59项基线断言全部通过，正式 review 暴露生产验证器未识别 raw manifest 省略 parentId 的合法根节点。三次都没有 stage、commit 或用例执行。最窄根节点修复已通过定向48/48、MCP全包976项/975通过/1跳过/0失败以及构建、类型和格式检查，正在准备带完整原生snapshot的后续现场读取。当前浏览器文档未注册 WebMCP 工具，普通编辑器读取不能计为 Browser-origin verification。见 [原始失败与当前边界](field/f09-public-progress-native-plan-20261013.md)。

修复后的API只读预检129/129，完整原生snapshot确认34根节点均省略parentId；正式review/verify与单件计划保存279/279、revision1140、一次commit completed/replayed=false。16项来源已真实载入，source/API三目标静态层通过，两页面及12项未分配要求继续未验，零用例/模型/发布调用；旧正文、四工件及用例/lastRun、DB三层和未选范围保持。公共包build、14/14及已构建stdio2/2通过，全部完整日志已按白名单归档，当前源码未再发布。正在做页面依赖的下一批只读验证，见 [完整现场结果](field/f09-public-progress-native-plan-20261013.md#正式原生静态结果保存)。

页面批次只读144/144后正式保存306/306、revision1141，5目标完整闭包静态通过，16项完整分母中4项原生身份covered/12项未分配unresolved，runtime/published全部仍未验。下一批LIST保存用例的预检在实际wire名校验处停止，尚未执行用例或提交计划；修正有限helper并保留原失败，生产工具目录不变。

修正 wire 后的 LIST 预检14项断言通过，随后普通 testStats GET 被 PAT 以403 insufficient_scope拒绝；用例dispatch/计划commit均零。统计单例不属于 workspace manifest，不能改用 contents:batch。已补现有应用统计路由的精确 PAT GET，34/34定向测试通过；依规 core forced install、后台 forced package、前端 frozen install均成功，8080新PID29020，公司yaml完整摘要保持。普通reload自动恢复UserD，受保护代理200；新LIST预检150/150、统计GET两次200。LIST随后一次执行2/2、247项核验通过，原宿主进度stage单次commit completed/replayed=false、317/317、原生全文matched，计划revision1143。浏览器计划24178字符与页面静态保存全文一致，只计读取；无模型“开发计划进度”工作台正在实现，见 [现场记录](field/f09-public-progress-native-plan-20261013.md)。

用户已在8890独立登录UserB，正常刷新和公开currentUser响应确认UserB/Uscubjwi，见 [独立身份](field/f06-userb-independent-login-20261013.json)。F06双终态仍未执行，保留该审批会话。用户已授权两份仓库Word/PDF上传当前模型，并明确允许继续使用原GLM key；不再以轮换挂起3100，也不宣称凭据已经轮换。3100已完成类型检查、构建和263/263测试，以dist/server.cjs启动PID28384，健康和6个非模型GET通过，1480文件源码清单保持；[部署及原启动链处理记录](field/agent-web-api-3100-deployment-20261013.json)保留。Word/PDF已通过正常附加文件入口进入当前ShenBi Mini/glm-5.3会话，[截图](field/f02-word-pdf-attached-20261013.jpg)保留。

F02随后发送一次仅分析附件、不保存原生工件的真实模型消息，trace_3d762d9f-ca15-491d-82fd-857cd757ef66运行完成。Word读取成功并形成27项业务要求和5项非功能草案；打包后的PDF解析两次失败（DOMMatrix缺失，随后PDFParse构造器错误），模型明确保留PDF来源缺口。第一结果及完整可见草案见[实际模型结果](field/f02-word-pdf-model-first-result-20261013.json)与[截图](field/f02-word-pdf-model-first-result-20261013.jpg)。CDP缓冲截断，不能据此推断提供商请求数、费用或原生零写入；草案编号、交叉引用与来源质量正在独立审阅。正在修复WebAPI正式构建的PDF运行依赖，并以真实白皮书测试；上传和Word草案不作为F02/B07/B15整体通过。

CREATE只读预检158/158后单次执行原两个case，runId1791850599121，2通过/0失败、一次真实POST校验拒绝，metadata原CAS已saved，host返回原progressStage。后置完整保护快照读取计划file_read时出现45秒inbox超时，原总记录仍为incomplete（185断言均通过、1次测试dispatch、0计划commit），见[原始超时记录](field/f09-scoped-saved-create-result-v3-20261013.json)。只补做独立只读保护回读和原暂存审阅，不重跑测试、不重建暂存、不覆盖原失败。

第一次独立只读恢复取得workspace1144/plan1143，但helper错误要求应用实体projectRevision等于workspace revision，在90项中的版本断言停止，零测试/暂存/提交/模型调用；[恢复失败](field/f09-scoped-saved-create-recovery-result-20261013.json)独立保留。应用配置projectRevision与workspace revision为不同计数，正在核对原metadata单次提交带来的应用116→117维护字段变化并修正有限helper，不改生产版本合同或原证据。F06新的GET预检同样在写入前发现原输入缺少最新SAVE必填warehouseId，[13次GET的原始失败](field/f06-two-instance-readonly-preflight-failed-20261013.json)保留，正在补真实仓库选择；未创建申请或代替UserB审批。

Word草案独立审计已完成，保留原32条款并对照47个真实提取文本块；发现5处REQ错链、原文单据审核遗漏、待定规则混入确认验收及问题计数等9项缺陷，具体纠正见[质量审计](field/f02-word-requirements-quality-audit-20261013.md)。PDF正式构建已补消费端直接依赖并保持包外运行；原built产物的2项失败保留，修复后真实PDF/损坏PDF/损坏后重读2/2、原WebAPI263/263及构建通过，两工作区正式frozen install成功。见[打包PDF检查](field/agent-web-api-built-pdf-checks-20261013.json)；线上3100重启、实际模型PDF重读和草案纠正仍待下一步，不将离线built检查作为模型通过。

无模型开发计划进度工作台已实现并独立审查：bridge33/33、宿主相关15/15（含6项DOM交互）、Preview26/26；构建、Preview类型、插件边界及仓库格式检查通过。普通命令已能加载原生计划及完整5目标/16要求；Browser-origin审阅、验证和提交仍待现场执行。工作台在真正IndexedDB保存等待期间切换身份的回归确认0提交请求，未知回执仅保留原操作查询。见[当前源码检查](field/f09-business-progress-workbench-checks-20261013.json)；不将代码检查作为浏览器现场通过。

现有公共 `progress_stage` 只允许规划状态，不能输入 verification 或完成证明；保存用例的 `acceptancePlan` 又要求已经由真实宿主验证的原生目标、需求来源和依赖。浏览器 Agent 的 `bind_plan` 与 `TodoWrite verify` 可以通过正式宿主读取形成这些证据，但当前普通 UI 没有无模型的等价入口。新建计划后直接执行四条用例不能关闭此门槛，不能注入 QueryEngine 私有账本或借用旧样例计划的证明。

接续工作复用现有原生工件读取、校验和批量验证合同，增加可审阅的计划验证 stage，客户端只选择当前计划与明确的目标基线，不提供 proof；保存仍走已有 artifact stage/commit。验证只覆盖实际读取和登记检查的层次，发布、业务执行、审批终态及无法表达的要求保持独立未验。旧 F02/F03 三工件计划原样保留，新的独立需求与计划保留 F05/F09 完整义务。

公共 `mcp__locode_progress__review/verify` 已实现并通过当前源码检查。review 冻结计划五项版本条件及选定目标、来源、依赖的完整原生基线；verify 重新独立读取并生成可审阅的计划 stage，不接受客户端证明。提交保护明确为 `plan-only-cas`，静态检查时刻不冒充工件全闭包的原子保存或新鲜业务验收。MCP 全包 **970 项、969 通过、1 跳过、0 失败**；公共包 **14/14**、真实打包 CLI stdio **2/2**、bridge **21/21**、两处 MCP 类型检查与修改文件格式检查通过。SDK 方向配对使用原生 IO 夹具，现场部分另行记录；原工具目录期望、bridge 读取 fixture 与首次空文件选择的检查失败均保留。见 [代码检查](field/f09-public-progress-verification-checks-20261013.json)。本机 Skills 正式更新成功，包 **85/85**、doctor **11 current/0 conflicts**；见 [安装回读](field/f09-public-progress-skills-install-20261013.json)。本轮新源码未重新发布 npm，不改变用户已发布的 4.1.0 信息。

新独立需求/计划使用两个预审 UUID 和 B15 模块，原四目标、旧需求/两旧计划及数据库三层均完整保护。首次只读预检误走普通文档 GET，PAT 返回403，随后改用正式 native contents:batch；修正预检 **76/76**、零写入。首次创建预览误解 artifact_diff 内层应用封装，在任何 stage/commit 前停止；保留原记录后，v2 只读预览 **104/104**、52 次读取、零 stage/commit/测试/模型调用。见 [修正预检](field/f09-scoped-plan-preflight-v2-20261013.json)、[原预览失败](field/f09-scoped-plan-create-prepare-20261013.json) 与 [v2 预览](field/f09-scoped-plan-create-prepare-v2-20261013.json)。实际创建与 pending 初始化 **434/434**，三个 commit 各一次 completed、revision 1137/1138/1139、零重放，旧正文/用例/lastRun/DB及未选范围保持。浏览器普通编辑器完整8713字符与stdio最终正文相等；16项来源已声明，首次规划knownIds/rows仍空，正式验证待载入。见 [本轮完整记录](field/f09-public-progress-native-plan-20261013.md)。

新的普通浏览器刷新暴露 Test Center 首次挂载时读取早于 native bootstrap，导致目录为空、恢复用例报初始化失败；原失败 DOM 与截图保留于 [现场记录](field/f09-public-progress-ui-hmr-after-reload-20261013.json)。已修复当前应用/VFS的只读 readiness 及首次实际树读取，Test Center **13/13**、宿主 **76/76**、editor-ui类型检查通过；全包 **755/782，27失败** 与正式旧基线逐条相同，新增失败零、新增两项通过。Shell仍148条跨包类型诊断，AppShell仍17项失败，见 [定向检查](field/f09-cold-start-readiness-code-check-20261013.json) 与 [全包对照](field/f09-cold-start-editor-ui-full-check-20261013.json)。当前现场目录和两条历史用例恢复，单次普通刷新1个目标contents:batch/0统计PUT；首次reload请求缓冲截断不作为完整零写证明，见 [本轮现场](field/f09-cold-start-readiness-ui-20261013.json)。正式验证预检因误用不含版本的文件树摘要而在写入前停止，正在改用原生contents单件版本；不引用上一阶段成功替代本轮计划验收。

F10 首次真实撤权/恢复已执行，原生全量 **21→20→21**，各一次 completed commit，无自动重试。撤权后 published GET 仍成功，拒绝断言失败；优先补回 grant 后，角色/菜单、API/四条用例及 lastRun、本人数据全部与基线相等。现行后台在 API 无角色配置时允许应用 developer 调用，UserD 的身份可能使原负例不适用，正在核对完整授权，未修改这个现行合同。见 [实际结果](field/f10-list-permission-revocation-result-20261013.md)。F10/B15 不记通过。

Test Center 单件原生刷新修复已现场复验：clean LIST 首次加载和一次普通刷新各只有一次目标 contents:batch、零统计 PUT，直接显示两个已通过用例且无 busy/循环。一次显式“更新统计”仅一个 LIST PUT，完整原生统计集合中 LIST 0→2，另外 12 项保持。独立 stdio 前后回读两 API 的完整 fileRead/ref/raw、用例与 lastRun 一致。原循环、首次 busy 和 dirty 拒绝保留，LIST 已经由公开单件恢复保存本地备份后接受远端；见 [修复与实际结果](field/f09-native-refresh-repair-20261013.md)。这不替代当前计划可信证据、普通账号矩阵或整个 F09/B15。

F10 追加不含 UserD 的现有测试角色对照：guard 3→4、申请人 21→20，实际 published GET 返回业务403；优先恢复申请人20→21，再清 guard4→3，四次 commit 各一次 completed，零重放。完整五角色、菜单、两API草稿/发布及原四用例/lastRun、前后本人数据保持。脚本额外要求拒绝 data=null 而记录 incomplete；后台合法错误包装为 originMessage/object:null，已独立只读判读确认此单账号撤权恢复语义通过，原失败记录未覆盖，未重做写入。见 [实际结果与判读](field/f10-guard-revocation-result-20261013.md)；普通账号、Bubble 重发现、真实未知回执及其它 F10 分支仍待验。

## 2026-10-13 F09 保存用例与 B03 模块归属接续

修复阶段提交 `4e9bdd21f` 已推送，依规构建后启动暴露 `ApplicationDocumentManager → ProjectWriteTargetResolver → ResourceIdentityManager → ApplicationDocumentManager` 循环依赖；[首次失败](field/backend-native-contract-deployment-failed-20261013.json) 保留。仅在文档管理器统一校验器注入点增加 `@Lazy`，未开放全局循环开关，真实 bean 容器/事务代理启动回归 **2/2**，相关 11 类 **73 总计、70 通过、3 MySQL 跳过**。修复提交 `2b7860412` 已推送并同步 origin/master。第二次打包因失败进程仍占用 JAR 而停止，未启动或跳过后续步骤；[失败记录](field/backend-native-contract-package-failed-20261013.json) 保留。停止指向本仓库准确 JAR 的进程后，重新完成 core/reactor forced install、后台 forced package、前端 frozen install，8080 于 04:26:31+08 成功启动；MySQL/application.yaml 摘要保持，刷新后 UserD 登录与受保护代理正常，见 [成功部署](field/backend-native-contract-deployment-20261013.json)。跳过测试的部署构建不计测试通过；3100 未重启。

部署后原四条保存用例重验 **4/4 通过**：两个静态用例、LIST 已发布 GET 返回 UserD 本人一条草稿、CREATE quantity=0 的实际 POST 返回业务校验拒绝；负例标记前后均零。独立回读确认两个 API 的非测试字段、名称、模块与用例定义保持，lastRun 原生 CAS 保存。随后 Browser Test Center 却读取旧本地正文显示零用例，“刷新用例”没有 GET 原生 draft，还将旧正文零统计写回；原生四个用例仍完整且 passed。见 [F09 现场记录](field/f09-b15-testont01-20261013.md)、[重验](field/f09-saved-test-retest-20261013.json) 和 [UI 缺陷](field/f09-test-center-ui-diagnostic-20261013.json)。正在修复单件刷新及失败零统计写入门禁；不因 4/4 将 Test Center、计划验收或 F09/B15 整体记为通过。

阶段提交 `abfda11dc` 已推送并同步 origin/master；仅测试和证据变更，没有因此重启服务。F09 两接口四条用例已保存，LIST 原生名称和 workspace 完整路径已分别恢复并独立比对，所有非测试定义保持。首次真实执行为 **2 通过、2 失败**：LIST 被实际业务角色拒绝，CREATE 在合同读取前置被开发 PAT 路径拒绝，未发送业务 POST。原始失败和恢复步骤全部保留，见 [F09 记录](field/f09-b15-testont01-20261013.md)。

当前源码已经修复稀疏身份水合和测试保存原生正文保留，并增加精确单 ID 的 `/dde/info/published/{id}` 开发读取。published 默认和业务角色校验保持；没有开放 Bubble 的业务能力目录。独立审查补齐原生 ID/应用缺失时拒绝的门禁。最终 MCP 全量 **920 项、919 通过、1 跳过**，后端发布合同/身份/PAT/角色定向 **78/78**，类型检查和本地 MCP 构建通过，已经随上述提交部署并重验。UserD 已通过原生角色管理加入现有申请人角色；刷新后 UserA 保留，原角色 21 项授权快照未改变，运行菜单能打开 B15 本人列表并显示已有一条草稿。该结果不替代独立普通账号权限矩阵或完整计划验收。

B03 已经在同一 H2 资源下创建一个独立空设计文档，docId `f068997d8e364ed5b3e675bf0f0a1f06`，原生 application/module/docType 和完整空正文回读一致，DB 文档完整目录为两个；Browser 明确打开显示“此数据库暂无表”。没有建表、DML、新连接或全项目同步。首次脚本将原生 workspace 文档也要求摘要不变，因新增文件所需的 fileTree 更新而在最终断言停止；创建回执明确完成，随后只读核对，未重发。其余 19 份旧文档完整摘要、受保护旧 DB 正文、B15 未选树节点一致。见 [B03 实际结果](field/b03-empty-document-result-20261013.md)。普通文档 moduleId/归属 TS/Java 修复与 Stage5 LF 回归保留原记录；Browser 未选提示、真正生成及多库分支仍未验。

B04 已完成无模型的开发身份知识管理往返：新建本应用隔离知识库、只改名称保留文档、增量同步、缺失应用拒绝和错误作用域的直接 ID 拒绝均已独立回读。接续公开参与应用目录确认真实 TestOnt02 也可访问；它的知识 options 返回200且不暴露 TestOnt01 KB，真实错应用直接 KB/文档 ID GET 均404，回到原应用状态与正文完全保持。详情见 [B04 管理作用域记录](field/b04-management-scope-20261013.md)。没有新建第二应用、模型请求、业务会话或重启3100；真实跨租户资源、既有未归属记录、独立普通业务身份和模型引用仍未验，B04 总体未完成。

## 2026-10-13 F07 真实菜单/授权往返与 F08 transport 回归

修复提交 `f7a487b5f` 已推送，fetch 后与 origin/master ahead/behind 均零。按仓库规定完成 JDK17 core/reactor forced install、后台 forced package、57 工作区 frozen install；8080 于 03:03:25+08 启动，MySQL/application.yaml 摘要不变。刷新 IDE 自动恢复 UserD，受保护代理 HTTP200；[部署记录](field/backend-menu-permission-deployment-20261013.json) 保留跳过测试和未重启 3100 的边界。

当前源码 stdio 预检取得真实 5 个应用角色，选择申请人 `Rt1nu6k7tu`。第一次预览误选旧 P2 模块/API，审阅实际 F05 归属时发现，未提交；重新预览后只对 `B15UserD20261010Module` 绑定已发布 B15 列表页并置可见。一次提交/独立完整原生回读成功，其余 30 个菜单与目标未选字段保留，旧指纹 stage 拒绝、已完成 stage replayed=true 且原生快照不变。菜单变更使授权拓扑指纹更新，原权限预览在写入前停止并验证授权未变；基于新指纹再预览后，仅新增 M 菜单及实际 F05 LIST/CREATE 两项 A 权限，明确 null scope。一次提交后全部 21 项独立回读一致，原有 18 项保持，旧 stage 拒绝、完成重放无状态变化。第一次回读脚本因授权数组排序不同停止，保留原始回执后按完整内容集合验证，没有重发写入。完整过程及失败见 [F07 现场记录](field/f07-b15-testont01-20261013.md)。普通业务角色实际访问、真实未知网络回执及 Browser 新合同配对未验，F07/B15 不记整体通过。

F08 只读范围审计确认本次原评审范围没有要求新增“本人草稿编辑/撤销”，不为 HTTP 方法填充而生成业务动作；对应真实 PUT/DELETE 效果仍未覆盖，见 [审计](field/f08-execution-scope-audit-20261013.md)。发现已有四方法 transport fixture 未注册，现补 **15/15** 离线生产 Hono/executeRuntimeForm 回归：GET/DELETE query、POST/PUT body、当前 metadata 重验、缺参续轮、撤权/跨应用/跨用户零执行、未知三类写回执跨 router 重建不重发。与原 server-runtime-agent 专项合计 **52/52**；正式 Web API test 入口 **263/263，零跳过**，源码 tsc/格式/差异检查及独立复审通过。仅新增测试、夹具观测及注册，没有修改生产逻辑、调用模型或创建真实业务接口；不能代替现场模型续轮和业务写回读。

## 2026-10-13 B05/B10/B15 真实权限目录阻断与接续

上一阶段代码、Skills 与现场证据已提交并推送 `96089a5c585d5fb405f6366344825c9ac47d89ca`；随后 fetch 确认与 origin/master 的 ahead/behind 均为零。继续 F07 时，当前官方 4.1.0 的 `mcp__locode_permission__read_context` 未能完成；第一次调用曾误用未登记的短工具名，按 tools/list 的真实名字纠正后仍被拒，未执行菜单或权限写入。

[原生 PAT 诊断](field/f07-pat-access-diagnostics-20261013.json) 独立确认 `/sys/power/topUnitRole/Toftxj8v` 和 `/dde/optScope/application/TestOnt01` 的 GET 均为 HTTP403 / insufficient_scope；旧 permissionService 依赖这两个路径。Filter 源码还显示原子 role/application PUT 不在允许方法内，该 PUT 本轮没有尝试。`oilReviewer` 的旧角色名读取在业务层拒绝，工作流 roleCode 不能自动代替原生 RoleInfo；后续角色必须由新鲜目录取得。

正在将权限工具接到应用范围的原生角色目录，限定当前应用角色、当前租户通用角色及真实系统公共角色；数据范围 GET 与原子授权 PUT 只开放精确开发路径，保留原生身份、角色编辑权限、application/tenant、fingerprint 和 generation 门禁。PAT 本身绑定真实用户与广义 scopes，并不锁定客户端所选应用；应用、租户和目标角色的权限必须由后台真实记录校验。独立审计还发现原子授权仅检查 scope 全局存在，正在补齐 scope 所属模块的真实应用归属校验，并在任何权限写入前拒绝跨应用 scope。不会开放租户总目录、人员/角色主数据写入或 Bubble 业务路由。旧代码测试通过不能代替真实 PAT 连通；B05/B10/F07 的实际权限闭环仍待这项修复后复测。

菜单独立复核暴露同 generation 内旧 stage 覆盖后来编辑，以及未知提交回执后重新执行单件写入的问题。正在增加原生完整可编辑模块快照与一次事务 CAS，共享菜单服务冻结原 fingerprint/before/after，提交前持久记录 write-pending，未知回执只读恢复并独立核对完整结果。隐藏 `O` 模块保留在快照，`C/A` 及跨应用目标不允许菜单变更；不再生成不存在的隐藏菜单权限 API，实际菜单授权使用 `RolePower M`。已同步活动菜单 Skill 和合同；[F07 独立接续记录](field/f07-b15-testont01-20261013.md) 保留尚未部署/现场验证的边界。

统一 JDK17 Maven 回归 **80/80** 通过，包含真实 PAT Filter/MockMvc/H2 角色目录与 scope SQL、原子授权正反例、菜单完整隐藏快照/混合事务/失败回滚/冲突及项目行锁。第一次权限独立测试曾有 fixture 缺列/事务代理问题，随后并行菜单接口先于实现使一次 main compile 失败，这些失败未记通过；修复后上述统一运行成功。菜单最后一次 ID/Long 字符串校验调整发生在该次 class 编译后，正在连同新增精确菜单 PAT 规则作定向复测，当前部署尚未开始。菜单 Skills 包 **85/85**、正常本机 update exit0、doctor **11/11 current/0 conflicts**，见 [安装回读](field/skills-menu-contract-installation-20261013.json)；本地内容未重新发布到 npm。

最终 Java 定向复测 **33/33**（菜单 8、PAT Filter 25）通过，编译时间晚于最后源码调整；与未改变的其余受影响类合计覆盖 82 个 Java 用例，不把重复运行累加为新分母。共享菜单专项 19/19、持久 stage 7/7、原菜单 5/5 与上下文菜单 1/1、权限专项 14/14 均通过。MCP 全量最终 **874 项：873 通过、1 跳过、0 失败**，包 build/check 与 host capability parity **14/14** 通过。首轮全量的两项失败来自测试共享 fixture 被误加 `moduleType:C`，触发原生通用模块自动修复；恢复原 fixture 后原判定和生产工件逻辑未改，21/21 定向及全量复测通过。host parity 第一次误用 Node runner 导致 Vitest 初始化失败，改用实际 Vitest runner 后通过。尚未以这些代码检查宣称现场菜单/权限已通过。

## 2026-10-13 集成检查与本机 Skills 接续

独立审查的两处整数遗漏已修复：按真实后台过滤语法识别后缀/分组字段，保留文本匹配与无绑定标志；模拟数据关联补值后重验全部表、全部行，位于预览和任何数据写入前。新定向 **8/8**、MCP 类型检查和独立复审通过。最终构建后 MCP 全量 **851 项：850 通过、1 跳过、0 失败**；host capability parity **14/14** 通过。API/DB/flow 新 Skill 规则与共享工具保持一致，官方 npm 4.1.0 未重新发布。

现场 Skills CLI 暴露了另一接续缺口：旧实现完成整批后才登记摘要，mobile 目录重命名失败导致先前已更新的 API 被遗忘，下次新源码更新误报用户修改。正式实现保持整批来源/用户编辑预检，改为每个成功或已 current 项原子登记摘要；未触碰项保留，current 目录不重命名，状态写入失败回滚该项，双重故障明确报错并保留恢复文件。Skills 构建及全包 **85/85**、格式/语法检查通过。

本机旧 API 先与此前已授权版本的全部 **189** 个选定文件严格比对，仅排除本轮自己新增的三块 Long 说明，完整摘要一致；依此恢复唯一已登记 API 摘要，没有覆盖用户修改或 installed 文件。随后正式 CLI 成功更新 API 并持久登记，但 DB 目录仍因 Windows 重命名锁定失败；它的旧摘要保持有效。DB 全目录仍与原 managed digest 相同，且新旧路径集合一致、差异精确仅 SKILL.md 和 metadata-patterns.md 两份审阅文件，遂只对这两份作原子文件替换并验证完整新摘要，未移动目录或引入生产 force/fallback。最后正常 CLI update **exit 0**、doctor **11/11 current**、冲突为零。来源证据见 [部分安装恢复](field/skills-partial-install-recovery-20261013.json)、[受锁目录两文件更新](field/skills-locked-db-update-20261013.json) 及 [最终安装回读](field/skills-final-installation-20261013.json)；备份仅在本机 TEMP。

8080 部署、自动恢复 UserD 和受保护资源代理 HTTP200 的 [独立记录](field/backend-long-precision-deployment-20261013.json) 已保存。真实 Long CRUD 往返通过，GLM 轮换确认、3100 模型路径及独立审批人登录仍未获得；后续实际业务验收继续按原分母保留，B15 不标完成。

## 2026-10-13 B06/B15 精确 Long 身份修复与现场往返

Java HTTP 出口使用独立局部序列化器，将 unsafe Long 写成精确十进制字符串，覆盖 ResponseData 包装及 DDE raw/data；未改变默认 JSONFactory provider、数据库或业务 Map。直接经过真实 HTTP handler、raw/singleData 的新 Long **6/6** 和既有 Null **3/3** 回归通过；独立审查未发现本次 metadata/Gateway 主键出口旁路。MCP 对 typed integer/long/identity 的 query、row、PK 和审批回读校验精确值：integer signed32、long/identity signed64，unsafe Number 拒绝，合法字符串不经 Number 转换；DB/API Skills 已同步真实 wire 规则。首轮定向 **20/20** 与类型检查通过，随后独立审查发现过滤后缀和模拟关联补值两处遗漏，追加修复/检查另记。

重新部署已完成 JDK17 core/reactor forced install、backend forced package、57 工作区 frozen install，三者均 exit 0；8080 于 02:02:24+08 启动，JAR SHA-256 `147C66AFF984686B6070386BFFBD48B67E4832E61FEFF7492567346734FA8390`。loginConfig/heartbeat 为 200/code0，匿名 currentUser 为 401。`application.yaml` SHA-256 前后同为 `2E46FF5F8F23F11092E3CE4193CBA87442624C20591A45C51E94D56AA9D1E1A7`；MySQL 原样。刷新 5173 后自动恢复 UserD/TestOnt01，没有重启 3100。

当前源码 stdio 用一个新的独立 B15 测试行完成插入、原生/MCP 完整行比对、精确主键查询、unsafe number 拒绝、一次更新及一次删除；实际主键 `2109707230092963840` 全程精确，更新完整行一致，删除后按 ID/申请号/标记和原生 GET 均为零。见 [F04-H](field/f04-b15-testont01-20261012.md#f04-h-long-身份修复后的真实-crud-往返2026-10-13)。原 F04-G 舍入失败及恢复保持不变；精度往返通过不替代 Bubble 业务 PUT/DELETE 或审批验收。

Skills 包 **79/79**、host capability parity **14/14** 通过。第一次误把 Skills 重建与依赖其 dist 的 MCP 测试并行，MCP 收到 manifest ENOENT；待 Skills 完成后重新执行，MCP 全量 **847 项：846 通过、1 跳过、0 失败**。这是新增过滤/关联补值及安装中断修复前的结果，后续检查另记。

## 2026-10-13 B15 材料、审批合同和数据库行为接续

用户再次明确授权测试项目中所有与计划推进相关的操作，包括同步。继续使用 UserD / TestOnt01、原公司 MySQL 配置及独立 B15 工件；这项授权解除测试数据操作的范围疑虑，不能代替原生身份、版本或实际验收结果。

F02 已通过当前 3100 提取仓库真实 Word 和 PDF，并由生产来源服务独立核对内容、hash、分页和位置引用。Word 提取 3,269 字符、47 文本块；PDF 提取 102,534 字符、26 个分页块和 220 个解析器页标记，其中前三页没有提取文字。损坏、空提取、缺文件名、错误 hash/cursor/范围均分别保留结果，研究来源回归 **33/33** 通过。证据见 [材料读取记录](field/f02-material-read-20261013/README.md)。运行中的 3100 仍是此前进程；本轮没有调用模型或重启它。材料层结果不能证明浏览器会话持久恢复、需求生成、规范与竞品研究通过。

F06 已取得流程 `de59e0c34e0e` 的已发布原生版本 **2**，核对 review 节点固定审批人 UserB、通过实例状态 C/业务状态 approved、终止拒绝实例状态 F/业务状态 rejected。官方 4.1.0 的发布预览漏掉 flowVersion，现已修复共享发布服务并用当前源码 stdio 独立读回 version 2；Browser/MCP 共用合同的发布回归 **31/31** 通过。提交、通过、拒绝三个 API 经审阅，仅补齐外部 parameters/requestBody，逐件 CAS 保存、绑定摘要发布并独立回读（revision 1123–1125）；业务图、权限和真实 HTTP 响应结构保留。API Skill 及活动合同文档已纠正为描述真实 wire response。见 [F06 记录](field/f06-b15-testont01-20261012.md)。尚未执行新申请或审批，双账号终态不标通过。

F04 对唯一申请号执行一行插入和一次重复插入，H2 唯一索引报 23505，重复行未留下。随后 MCP 回读将 Snowflake 主键 `2109701955474575360` 舍入为 `2109701955474575400`，按舍入主键查询零行，守卫在删除前停止。已通过原生精确整数读回恢复主键，执行一次精确主键删除，并按主键、申请号和两条标记独立回读零行；测试数据清理完成，原失败保留。见 [F04 记录](field/f04-b15-testont01-20261012.md) 和 [精确清理证据](field/f04-exact-id-recovery-20261013.json)。唯一约束拒绝与无部分写入已有行为证据；MCP Long 身份往返仍失败，正在修复 HTTP 数值序列化和工具输入校验。

当前 MCP 全量 **841 项：840 通过、1 跳过、0 失败**，Skills 11 项合同检查通过；这些检查是在大整数修复前执行，修复后另记相应检查。未修改发布版本或 npm dist-tag；本地源码后续修复不能冒充官方 4.1.0 已包含。

## 2026-10-13 B15 后台部署与原生计算观察

提交 `e646bd1357746929974a38cfe419875881bf340d` 已推送并同步 origin/master。按照 AGENTS 停止原后台、JDK17 core/reactor 强制安装、后台强制重新打包及前端 frozen install 后启动 8080；当前部署 JAR SHA-256 为 `145DD13678BE27D770DFA7399B9A44996E871FB90CBF68238D0134AF9CCB7B96`。启动日志、登录配置和 heartbeat 正常，匿名 currentUser 被拒；刷新 5173 后保存 token 恢复 UserD，已授权 API 代理正常。`application.yaml` 没有改动。构建跳过测试，测试证据仍取上一节明确列出的回归。该部署不包含本轮尚未提交的大整数修复。

待办后台本人绑定已部署；3100 未部署新接线，UserD 活动待办的 Bubble 现场正例仍未验。开发用途 Locode PAT 对 `/flow/task/userTasks` 返回 403，符合外部 MCP 不暴露 Bubble 业务能力的范围；不据此扩展 token 路由或记为待办正例。

固定报价脚本新增 [受限 Java/GraalJS 观察](evaluation/native-script-observation-20261013.md)，复用生产 RunScriptOperation 和真实 Fastjson/BizModel，只在测试中限制 host 权限。两轮均保留 11×18=198 分母、原产物/gold/hash，第二轮纯数值许可后返回 32、抛异常 85、sandbox_unsupported 9、静态失败未执行 54、缺失 18；十次非法输入被返回的缺口保留。追加测试 **7 项：6 通过、1 首轮输出跳过**，不修改生产脚本权限。它不是完整 Gateway 或逐项业务拒绝验收，不重计历史分数/成本，也不改变显式 API pilot 与默认并发 3 的决定。

B15 继续进行。真实模型研究/会话路径仍需本机 GLM 凭据轮换已完成的确认，双账号审批与有效用户授权矩阵仍缺独立审批人登录态；当前先推进不依赖这些条件的大整数准确性修复、部署和精确往返复测。

## 2026-10-13 B15 待办真实入口接线与身份修复

复核上一阶段发现真实模型路径未注入查询服务，business 路径则以空 prompt 判断意图；此前直接调用 preparation helper 的测试没有覆盖这两条入口。现将默认 Locode 查询服务统一装配在工具准备函数，business turn 绑定其 messageId 对应的原始用户文本，续轮仅从最近原始用户待办查询和明确“再查一次／按流程分组”恢复，调用时仍重新鉴权和读取。profile、检索来源和助手文本不能触发待办工具；待办摘要不冒充可追溯图表的数据来源。

后台 `/flow/task/userTasks` 现在强制使用认证本人及已授权应用/租户，覆盖传入的 userCode/applicationId/topUnit。动态节点经可信机构/岗位匹配后返回查询本人，空岗位集合不匹配动态任务；岗位参数由可信 userUnits 重建。查询人投影不修改节点原分配；DDE 服务层的已授权参数化查询保留。前端继续严格过滤身份，稳定按 createTime/nodeInstId 分页，对跨页总数变化、本人活动任务损坏拒绝精确计数；取消信号覆盖应用鉴权和分页读取。

验证：web-api 完整 **248/248**、导航 **16/16**、实际 SSE/business 路由及意图专项 **4/4** 通过，API TypeScript、core browser-safe 和 package exports smoke 通过。JDK17 core/reactor 构建安装成功，Controller/查询条件 **8/8**、独立 H2 真实 SQL/UNION/分页 **15/15** 通过。旧全应用 H2 测试曾被已有版本迁移启动门禁阻断，此次 DAO 测试改为加载原 schema 的独立内存 H2，SQL 未 mock；失败启动不当成 SQL 测试通过。包构建与上述真实测试分别记录。

另一个早前 host parity 失败来自 ignored 的 locode-mcp dist 未重建，source 已共用同一工具定义；重建 MCP 包后 host parity **14/14**、metadata/开发任务 parity **9/9** 通过，没有修改期望值。当前代码尚未重启 3100，未发模型请求或创建审批实例，UserD 活动待办现场正例、UserB 独立审批、GLM 轮换后的真实研究仍未验。后台部署和新鲜 UserD 读回继续另记；B15 不标完成。

## 2026-10-13 B15 Bubble 本人待办只读查询

为补足 Bubble 仅能发现待办导航目标、无法直接回答“我有哪些待办”的缺口，在 `claude-lib` core 增加 `PersonalTaskQueryService` / `PersonalTaskSummary` 合同，并由 web-api 提供 Locode 实现和零参数只读工具。只有明确的本人待办查询意图才加入工具；用户、应用、租户、凭据和策略版本都由服务端会话绑定，调用时重新校验应用访问与策略摘要。服务只读取当前用户/应用的活动节点，二次过滤跨用户、跨应用和非活动记录、去重并输出有界摘要，不返回任务实例 ID；最多扫描 20 页，任务预览和流程类型摘要各最多 50 项，达到任一上限时显式标记截断，不把观察数当总数。业务办理仍走既有应用内运行时，不创建 Bubble MCP，也不增加审批/提交操作。

验证：web-api 全量 240 项通过；API TypeScript 检查、core browser-safe 检查通过；对应四个测试覆盖授权范围、伪造身份头丢弃、错误用户/应用/节点过滤、重复任务、策略变更拒绝、分页截断与模型参数注入拒绝。当前没有重启 3100 或发送模型请求，所以这是代码与合同级结果，不代表已部署的 Bubble 对 UserD 实际待办完成现场验收。现场正例仍需当前会话存在活动待办并由用户确认可见结果；UserB 独立审批和 GLM 搜索凭据轮换也仍待外部条件。

## 2026-10-13 B15 当前用户待办导航过滤回归

为应用内能力目录现有的 `/flow/task/userTasks` 导航候选增加定向回归：仅当前会话用户、当前应用、活动节点（`nodeType=C`）且绑定办理 API（`optApiId`）的记录可成为导航目标；其他用户、其他应用、已完成节点和缺少办理 API 的记录均被排除。目标测试 14/14、该测试文件 ESLint 与 Prettier 检查通过。applications 全量 TypeScript 检查仍被既有的应用布局/Vite 类型冲突及 vendor `claude-lib` 多处 `exactOptionalPropertyTypes` 错误阻断，失败项不涉及本次新增测试。该回归只证明代码过滤合同，不替代 UserD 有待办时的现场导航验收；当前 B15 待办正例与 UserB 独立审批会话仍未完成，未办理或修改业务数据。

## 2026-10-13 B07 智谱原生联网搜索适配

`locode-requirements` 已在 UserD/TestOnt01 的现场会话中正确加载；明确要求检索 GB 15603-2022 时，运行时返回 `unsupported`，说明当前 GLM-5.3 服务未执行原生联网搜索。第一次宽泛搜索曾返回不相关页面且伴有网络错误，已停止，不将该页面记为来源。独立官方资料确认智谱 Chat Completions 支持 `tools:[{type:"web_search",web_search:{search_query,search_result:true}}]`，响应来源位于 `choices[].message.tool_calls[].search_result`；已据此增加 Zhipu 专用模式、查询透传与来源解析，并在来源 Skill 增加打开候选页面后核对标题、发布方/产品方、版本和正文是否支撑具体主张的规则。实现依据：[智谱官方 SDK 示例](https://github.com/MetaGLM/zhipuai-sdk-python-v4/blob/main/README_CN.md)、[智谱官方联网搜索示例](https://docs.bigmodel.cn/cn/best-practice/case/ai-search-engine)。SDK 示例模型是 GLM-4；本机配置的 GLM-5.3 是否支持该接口参数，仍需真实请求确认。

代码级验证：模型/研究搜索 66 项通过，Web API 与 cwd TypeScript 检查通过，Skills 4.1.0 校验 11 项技能且测试 79 项通过，browser 边界检查和 package exports smoke 通过。vendor 全量测试 1,320 项中 1,319 项通过；唯一失败是未改动的 `locode-host-capability-parity.test.ts` 对 `mcp__locode_db__preview_publish_table_sql` 的 schema description 比对差异。该差异与本次搜索改动无关，保持单独记录，未通过改期望值掩盖。

真实联网验收尚未完成。筛选本地模型环境变量时曾意外将一个 provider key 输出到工具结果；用户已被告知需在本机轮换凭据。此后未发起智谱模型请求，也未重启 3100。`locode-www/.env.local` 的非密钥设置已切换到官方 Chat Completions 地址与专用搜索模式；文件为 ignored、未纳入提交。轮换后的 key 仅由用户在本机更新，完成后再重启并验证模型实际检索、返回官方来源及 trace/usage。

详细现场与代码证据：[B07 智谱联网搜索现场记录](field/b07-zhipu-native-search-20261013.md)。

## 2026-10-12 4.1.0 发布包验收

同事已发布 `@locode2/mcp@4.1.0` 与 `@locode2/skills@4.1.0`。官方 registry 回读确认两个包的 `latest`/`next` 均为 4.1.0；包内容、精确依赖、tarball integrity 和隔离安装证据见 [4.1.0 验证记录](../../../../locode-www/packages/locode-mcp/VALIDATION-4.1.0.md)。`release.json` 已标记 `published`，表示 npm 包已通过实际发布包验收，不代表宿主客户端和 B10 已全部完成。

同事负责 npm 发布；本轮未运行 `npm publish`、未改 dist-tag。官方 tarball 在仓库外精确安装通过综合 Workspace V2 验收 1/1、built stdio 回归 2/2；向导门禁测试 35/35 通过。Codex 本机配置现指向 `npx --yes @locode2/mcp@4.1.0 serve`，保留原有认证环境，未签发新令牌。 官方 `@locode2/skills@4.1.0` Codex 安装完成，doctor 确认 11/11 项 current。

使用已配置认证环境运行发布版 CLI 的 `doctor --application-id TestOnt01`，当前身份、租户及 Workspace V2 检查通过（revision 1104）。随后以发布版 stdio 在 TestOnt01 创建 Markdown 验收说明并独立回读：fileId `430d5d2d0ce1188a6d85bdc8c9142ab4`，path `/B10_20261012_MCP_4_1_0_配对验收.md`，docType `requirement`；commit revision 1105、projectRevision 57、`published:false`。Browser Runtime 使用同一 UserD/TestOnt01 上下文读取了同一 fileId/path/docType，source 经末尾换行规范化后的 SHA-256 与 stdio 一致：`b00a111d996d76afb192764dce237e26901bc5624a94593b7b871af0d01d9859`。Browser Runtime 回复声明的 528 字符与其页面中实际 source 文本不符；实际可见正文含一个末尾换行，共 478 字符，去掉该展示换行后为 477 字符，摘要与 stdio 完全相同。此处记录为模型长度报告偏差，不把错误长度当成内容不一致。

B10 仍未完成：4.1.0 真实双向工件读写、同一开发计划进度跨 Browser Runtime/stdio 读取、错误应用范围拒绝、过期 progress CAS 拒绝、重复提交幂等回执及未知 commit 回执恢复已有现场证据。计划 fileId `94a52276375a4f4e823013f271823e64`，最新 Browser Runtime 复读的 progress identity 为 generation 1、revision 1116，digest `51aa3574244bf9149485436116bdaed2a3825541ea46cfd2552a23bbea1b5768`；两个目标仍为 `in_progress`，各验收层均 `unverified` 且 evidence 为空。正文 checkpoint 为 revision 1114，代码合同与专项测试已确认它是 stage 前 read baseline，read 响应绑定独立读取的最新原生 snapshot，不是同步缺陷。不同有效用户授权矩阵仍未验；目标验收层保持未验证，因此不能标完成。此前 Browser/stdio 对 B15 计划正文和进度的只读配对也已通过。候选包证据已提交 `e01eed6607316bfb3884126f058c341a83962655`；4.1.0 发布包与本次配对证据见下方及验证文件。

### 2026-10-12 B10 Browser Runtime Markdown 保存与双向回读

- Browser Runtime 按 `paths:[{path,fileId,docType}]` 调用 4.1.0 工具合同；`artifact_validate` 和 `artifact_diff` 通过，`artifact_stage` 返回 `create`、实际 fileId `35283c2bb5224d248a18b49477587db5`。该 ID 由本地文件宿主分配并覆盖临时输入 ID。`artifact_commit` 成功；同一 stage 的再次调用返回 `replayed:true`，不是第二次创建。没有调用发布或项目级 pushLocal/flush。
- Browser Runtime 的精确文件树回读 `matched=1`，nodeId/remoteId 均为 `35283c2bb5224d248a18b49477587db5`，路径 `/B10_20261012_BrowserWrite_4_1_0.md`，Workspace V2 revision `1106`；应用上下文 projectRevision `58`。Browser Runtime `file_read` 与外部发布版 `@locode2/mcp@4.1.0` stdio `file_read` 均返回 `docType=requirement` 及相同完整 source；本地 UTF-8 校验长度 `128`、SHA-256 `746ad18ac14d678b8c04b6b1fb02a4d5ae557bffce32c684a70a313b142a0633`。文档级 revision 和 `published` 字段未由 `file_read` 返回；本次没有调用 publish。
- Browser 编辑器状态显示目标 Markdown 已同步到后台；`tableDesign` 仍显示“本地修改等待同步”。目标文件从本地 pending 到原生单工件 stage/commit，没有触碰该 `tableDesign` 草稿或其它文件。
- 现场双向工件读写、计划进度写入和跨入口回读通过；错误应用与过期基线均被写前拒绝，重复 commit 返回幂等回执且远端节点唯一。checkpoint revision 语义、不同有效用户授权矩阵和未知回执恢复仍待验，B10 继续进行。

### 2026-10-12 B10 计划进度跨入口与 CAS 负例

- TestOnt01 的隔离 B10 计划 `94a52276375a4f4e823013f271823e64` 经 Browser Runtime 与官方 `@locode2/mcp@4.1.0` stdio 分别读取。最终两侧进度 identity、digest、scope、两个目标状态和证据层一致：generation `1`、revision `1112`、digest `b917937a4b79914dfbadd875d5796fd933cd675016982bfc487e9d466cc65546`；目标都为 `in_progress`，证据层为 `unverified`、evidence 为空。Browser file read 确认 `docType=plan`，但 Web Runtime 没有本地哈希能力；stdio 对相同正文计算到 SHA-256 `57b9f2de95c1628580bd4411ed816231163265f3d717800382979ab6f186f4f2`。
- 计划 Markdown 内嵌 checkpoint 为 revision `1111`，比 progress sidecar identity 落后一版。Browser 与 stdio 均复现该关系，尚未确认这是历史基线设计还是同步缺陷，因此保持为待澄清，不把状态升级。
- 无效应用 ID 在读取前被认证应用参与列表检查拒绝；revision `1107` 的旧 progress CAS 在 stage 前被拒绝。一次 plan artifact stage 因进度提交已将基线推进至 `1111` 而收到 `WORKSPACE_STAGE_STALE`；依回执重新读取和 diff 后，以新鲜 revision 重暂存并提交，最终计划 revision `1112`、projectRevision `64`、`published=false`。未重放旧 stage。
- 后续 progress update 保持两个目标 `in_progress`；重复提交已提交 stage 返回 `replayed=true`，精确路径仍只有一个远端节点。未调用业务 API、数据库、权限、publish、项目级 flush；本地 `tableDesign` 等待同步草稿保持未触碰。后续仍需不同有效用户授权矩阵、checkpoint revision 语义和未知回执恢复，B10 不完成。

### 2026-10-12 B10 读取基线合同与 Browser Runtime 复读

- 检查 `businessProgressService.ts` 后确认：解析内嵌进度时绑定 application/document/generation，拒绝高于原生快照的 future revision；内嵌 JSON 保留 stage 前读取基线，返回值再绑定并行原生读取取得的最新 identity。新增专项回归覆盖内嵌 `10/8`、原生当前 `11/11`，断言读取返回 `11/11`；`businessProgressService.test.ts` 15/15 通过。
- 5173 Browser Runtime 在 UserD/TestOnt01 下只读调用 `progress_read` 与 `file_read`，未调用 diff/search/write/stage/commit/publish。返回 progress identity generation `1`、node/content revision `1114/1114`、digest `a24b8b8441405901f2bf5ec029ad383410cfd904c45365da219095366261d625`；两个目标均 `in_progress`，saved/structural/criteria/published/runtime 均 `unverified`，evidence 为空，scope 为 `b10-mcp-4-1-0-bidirectional-pairing`。
- 同次 file read 确认 `docType=plan`、计划 fileId 与 docId 相同；内嵌 checkpoint generation `1`、node/content revision `1113/1113`，scope、objective 和两个目标与 progress response 一致。Browser Runtime 无法独立计算 source 哈希；不把其约 `5.1k` 字符长度估算作为精确值。本次确认 revision 差一版是读取基线语义，不是同步缺陷。
- 截至本次现场回执恢复前，未验证项为有效用户授权矩阵和未知 commit 回执路径；后者已由下方 18:48 记录完成。两个计划目标保持 `in_progress`，无效应用、过期 CAS、已知成功回执重放及唯一节点结果仍各自限定在已有证据范围内。

### 2026-10-12 B10 未知 commit 回执 read-before-retry

- 使用官方 `@locode2/mcp@4.1.0` stdio、当前 UserD/TestOnt01 凭据，对新建隔离草稿 `/B10_20261012_UnknownCommitReceipt_Test.md` 注入一次受控响应丢失。仅代理本机 MCP 测试连接；上游 `POST /app/workspace/TestOnt01/commit` 已返回 `status=committed`，代理丢弃该响应后，MCP `artifact_commit` 向客户端报告未知结果。stage ID：`locode-stage-mv54pjyw-fa1019600b59d8`。
- `artifact_resolve_uncertain` 对该 Markdown stage 返回 `WORKSPACE_RESOLUTION_UNSUPPORTED`；没有发出 resolver POST。随后按 `artifact_commit` 工具合同用原 stageId 恢复：发布版服务只对原 operation receipt 发出 GET，没有再次 POST commit；读到原生 `committed` 回执后 stage 完成，revision `1115`。恢复进程代理统计为 receipt GET `1`、第二次 commit POST `0`、resolver POST `0`；合并首次故障注入，原生 commit POST 仅一次。
- 独立 stdio `file_search` / `file_read` 确认文件 ID `9f7559f9e5c14a3482319e09bcab8d8a`、路径、`docType=requirement` 和完整正文；source 长度 `188` 字符，SHA-256 `19d6c7139e08e55d71f115899900f788ff30ae4b75caf1b57eb047183c0987be`。5173 Browser Runtime 随后仅凭 fileId 独立 `file_read`，确认相同 ID、路径、docType 和正文；其约 `187` 字符报告为界面长度估算，未计算哈希。未发布、未触碰业务数据。不同有效用户授权矩阵仍待现场验证；计划目标和验收层保持 `in_progress/unverified`。

## 2026-10-12 目标恢复与 B15/F04 接续

### 2026-10-12 B10 计划 concern 更新与 revision 1116 复读

- 以 fresh progress read 的 generation `1`、node/content revision `1114/1114`、digest `a24b8b8441405901f2bf5ec029ad383410cfd904c45365da219095366261d625` 做 CAS；仅更新两条目标的 concern，未修改 status、checks、dependencies、evidence 或 scope。stage `locode-stage-mv551pja-61ad11fd07aea` commit 成功、`published=false`，计划文档 revision 到 `1116`。
- 随后 Browser Runtime 再次只读 `progress_read` 与 `file_read`：progress identity generation `1`、node/content revision `1116/1116`，digest `51aa3574244bf9149485436116bdaed2a3825541ea46cfd2552a23bbea1b5768`。内嵌 checkpoint revision `1114/1114` 是本次 stage 前 read baseline，符合已确认的读取合同。
- 两目标仍 `in_progress`，各自 checks 保持 2 项，evidence 为空，五层验收均 `unverified`。concern 现记录跨入口一致、checkpoint 读取基线、错误 app 与 stale CAS 写前拒绝、未知提交回执只读恢复且无 commit 重发；不同有效用户授权矩阵仍待验。B10 仍未完成。

## 2026-10-12 目标恢复与 B15/F04 接续

恢复的是同一份 B00–B15 实施目标，不改变顺序，也不暂停 B15。B15 的 F02/F03 三工件样例已按其原生计划完成独立读取；该样例明文限定不建表，因此总现场验收的 F04 另建 [独立验收计划](field/f04-b15-testont01-20261012.md)，不回写或扩大已完成样例。接续后完成 F04-A 只读预检、原生表草稿保存、单表指纹绑定发布、物理层独立回读，并将唯一 B15 表以最新远端正文合并后单件 CAS 保存回 `tableDesign`，再独立回读确认一致；F04 的设计文档持久化缺口已关闭，F04结构闭环通过。B15 总闭环未暂停、也未完成；F05–F10、B10 真实 Browser/stdio 同任务原生闭环及其它现场分支继续推进。

- 本阶段实现和评测提交 `8821fd9329f297077f84ecf8e6375b95d53a0795` 已推送，`origin/master` 同步到同一提交；用户个人未跟踪文件未纳入。
- Redis 原始 YAML 密文不能直接用于 AUTH。使用 `SecurityOptUtils.decodeSecurityString` 与 Lettuce 对配置做只读连接测试，cache DB 3 和 session DB 4 均返回 PONG；因此保留 session Redis 并将 cache Redis 显式开启。MySQL 开发库的 URL、账号和密码配置均未改。
- 按仓库重启流程用 JDK 17 安装 core/adaptor、打包后台并运行 `pnpm install --frozen-lockfile`；构建命令跳过测试，不作为测试通过证据。后台已在 8080 启动，IDE/编辑器 5173、ShenBi Agent 3100、应用运行平台 8890 均可访问；当前工作台仍显示 UserD/TestOnt01，页面没有跳转到登录页。
- F04-A 只读快照确认应用 generation 1 / projectRevision 51、唯一关联内置文件库 `TestOnt01:H2`、唯一 `tableDesign` 文档；建表前目标不在完整 19 表逻辑目录，查询无元数据映射。随后在已选中的 tableDesign 编辑器创建并保存 8 列目标草稿。设计阶段曾提出 REQUEST_NO 唯一索引及 `STATUS=草稿` 的数据库默认值；发布前核对后去掉了 DB default，唯一索引也未在原生保存草稿中形成，不能把设计推导当成已实现约束。
- F04-D 新鲜预览 fingerprint `98910d5158bcf38226057e3aa51ec2d1e882d9eee823d586479e5adb45416b58`、`metadataBefore=null`，只含目标表 CREATE。按 MCP 合同以同一 fingerprint 进行一次确认发布，回执 `status=published`、仅 1 条 `CREATE TABLE B15_20261010_REQUEST`；随后物理层回读精确确认 `TESTONT01.PUBLIC.B15_20261010_REQUEST` 和 8 列。没有写业务行、旧表、权限或其它工件。`REQUEST_NO` 当前没有数据库唯一索引；CHECK、触发器、运行行为仍未验。
- UI 曾显示 `tableDesign`“本地修改等待同步”；由于文件面板 `pushLocal` 会对整个项目调用 `flushPendingChanges(projectId)`，没有触发它。随后已按独立 F04 方案用最新远端正文经单文件 stage/commit 保存目标表，并通过远端 `file_read` 独立确认文档内容一致（见 F04 追加记录）。编辑器当前本地提示是否已刷新尚未复验，不能用该提示覆盖服务器回读证据。B10 的真实 Browser/stdio 同任务原生闭环及 B15 F05–F10/其它现场行为仍待验。
- 本轮阶段提交 `936592891`（MCP tableDesign 输入契约修复）及 `652df3243`（F04 原生闭环进度）已推送，`master` 与 `origin/master` 一致；远端并行提交 `57b7abde5` 已整合。未跟踪文件 `document/clean-doc.md` 未纳入提交。

## 2026-10-12 B10 MCP 发布指纹输入合同收紧

F04 实际发布尝试中发现：物理表发布服务已经要求调用方传入 SQL 预览 fingerprint，并会在执行 DDL 前重新预览、拒绝缺失或变化的指纹；但 MCP 工具的输入 schema 没有把该前置条件表达为硬约束，容易让模型发出必然失败的确认调用。现已同步收紧工具描述、条件 schema 与 README：`confirmPublish=true` 时必须提供非空 fingerprint；仅预览仍可省略。补充校验测试覆盖预览、缺失/空指纹拒绝和有效指纹接受。该改进属于 ShenBi 开发 MCP 能力，不引入 Bubble MCP。

## 2026-10-12 F04 REQUEST_NO 唯一索引现场验收

依照 [F04 独立验收记录](field/f04-b15-testont01-20261012.md)，已通过 MCP 官方发布版对 `B15_20261010_REQUEST` 单独预览并发布 REQUEST_NO 唯一索引，再从 H2 物理层独立回读确认索引名、唯一标志和列均正确。没有额外业务行写入。现场还揭示发布工具此前未区分草稿 `tableId` 与 metadata `tableId`，误传 metadata ID 会得到空预览；现已在 MCP 源码工具说明、输入字段描述和错误提示中明确该边界，并通过回归测试。该修正尚未进入 npm 新版本。

本轮本地 MCP 专项全测 835 项（834 通过、1 跳过）、type-check、Prettier 检查通过。后台构建先因终端选用 JDK 8 失败，显式切换本次 PowerShell 构建环境至 JDK 17 后 core/reactor install、后台 package 成功并重启 8080；无源代码或 `application.yaml` 的数据库连接配置改动。5173、3100、8890 与 8080 均保持监听，4.1.0 MCP 对 TestOnt01 上下文与数据库资源读取成功。

- 验证：MCP 包全量测试 830 项，829 通过、0 失败、1 项因 Windows 符号链接权限跳过；包类型检查、专项输入校验测试和 Prettier 检查通过。
- 本次改进仅提升调用合同的前置校验与模型输入准确性；不代表外部 stdio MCP 与 Browser Runtime 已完成真实同任务原生验收。B10/B15 仍按计划继续。

## 2026-10-12 B15 F05/F08 继续准备

- 新增 [F05 独立验收计划](field/f05-b15-testont01-20261012.md)，将页面/API 闭环与原 F02/F03 三工件样例分开，不改写其范围。只读回读确认需求 revision 1102 包含可复用的 REQ-001/003/004/005/007；计划文档的既有范围止于原三工件。ShenBi 宿主已按精确 `skill://` URI 读取 API authoring/test 与页面 schema/patterns。目标表主键专项核验误路由为资源级 `read_context`，返回20表目录页后立即中断后续分析；没有查询业务行或写入。API/页面 delegate 及普通创建入口仍未确认，ID 安全生成也未通过；未创建 F05 工件。
- Agent Bubble 另开新会话后，基于当前配置回答了库存、入库、出库、操作日志查询及图表等功能；随后给出只读“库存查询列表”入口，点击后实际导航至 TestOnt01 页面 `07dd55f77e7ace52c29472`。本轮没有执行查询或写入。该结果是 F08 问答/导航部分通过，不代表本人查询、待办、参数补齐、办理或图表数据源已验。
- 随后在业务助手请求 UserD 授权范围内的库存状态汇总与饼图。实际查询来源为只读 DDE `GET /dde/run/71d44e8c091c`（别名 `/dde/gateway/TestOnt01/inventory/item/list`，`inventory_item`，metadata tableId `CSF2JzKiTsSVqDf0kLkr4w`），无筛选、pageNo=1/pageSize=200，返回 total=0；Agent 未展示明细，也未调用写接口。该空结果不能验证统计覆盖完整性。
- Bubble 将请求的饼图改为柱状图，称“图表卡片已生成”；但页面实际可访问结果只有来源/条件说明和空表格，截图没有可见柱状图或饼图，AX 结构也未暴露图形数据点/ChartSpec。因此图表要求未通过，且功能介绍声称支持饼图与这次运行中的“当前不支持饼图”存在冲突。未补造状态数值。
- 为避免把“无库存”误解为整个应用无可分析数据，另测试只读产品列表统计：来源为 `product`（tableId `O0zeZz8BS32YaNwmy5Lomw`）、DDE `GET /dde/run/cba90b96f6cb`，别名 `/dde/gateway/TestOnt01/basic/product/list`，无筛选、page 1/200；接口 `totalRows=0`，没有截断。助手仍只显示空表格并声称柱状图卡片已生成，未出现可见图表或可回读 ChartSpec。该次不查询记录明细，不涉及写入；F08 图表仍未通过。
- 随后查询当前UserD本人待办的汇总，Bubble 明确回复当前应用没有可验证的待办查询能力；按请求未改查出库单、历史记录或其他用户数据，也未办理。
- B15 仍在进行：F04 物理表与 tableDesign 单件保存/原生回读通过，`REQUEST_NO` 唯一约束和业务运行行为仍待验；F05 的 LIST/CREATE API 与列表/嵌入式表单页面已分别保存、发布并独立回读，现场本人 GET、输入拒绝、唯一测试 POST/回查及页面加载/筛选/表单校验通过；F06 仍缺不同于 UserD 的审批账号；F08 问答/导航通过、查询返回0条，图表未通过，待办/参数补齐/办理仍待验；F09 的 Browser/stdio MCP 同计划原生回读待验；F10 尚未完成。
- F05 较早的只读工具搜索未发现专用 API/page writer；后续按已读 Skills 使用普通 Gateway authoring、PageSchema 模板和通用 `artifacts` 单件保存流程，已创建并验收目标工件。该结果补充了当时的工具发现，不把“未发现专用 writer”误写成“没有普通创建/保存路径”。

## 2026-10-12 F08 零结果图表呈现与回复一致性

- 现场两个只读统计查询（库存、产品）都返回 `totalRows=0`。Bubble 回复称已生成柱状图，但当前页面只有分析来源/条件和空表格；代码也会在零行时跳过图表渲染，造成回复与可见结果不一致。
- 调整分析卡：当来源绑定有效的柱状/条形/折线图 ChartSpec、但查询确实返回零行时，显示明确的“查询未返回记录，未绘制图表”空状态，仍展示同一查询的空表格；有数据时沿用真实行绘图。中英文文案已同步。该空态不补零、不创建假数据，也不声称展示了图形。
- 验证：`AgentAnalysisCard.test.tsx` 3/3通过；运行中的8890 Vite页面热更新后，库存与产品两张分析卡均显示新的空图表说明，既有实际接口、过滤条件和0行结果仍可见；UserD/TestOnt01会话恢复正常。此项修复的是零结果状态表达，不代表非空统计图、真实 ChartSpec 回读或F08业务图表闭环通过。
- 下一步：继续B15其他未完成闭环及B10 Browser/stdio同一开发任务原生读写对齐；当前现场的库存和产品数据均为空，不能用来验证非空图形，也不扩大查询数据范围。

## 2026-10-12 F04 本地与服务端设计文档差异复核

- 通过 IDE 的“查看 JSON”读取当前可见本地 `tableDesign` 内容（未读取 IndexedDB、未点击复制/保存/发布）：`resourceId=TestOnt01:H2`，`scannedAt=2026-10-12T04:44:42.041Z`；其中图结构包含原有19表及 `B15_20261010_REQUEST`，目标图节点 id 为 `f6fe4012-e98c-48d7-b0e9-196a0739cf0a`、草稿 id 为 `GqoLZqlqSbmX4pKIMx6Ygg`、8列，草稿发布状态 `N`。
- 与同一 tableDesign 的本轮原生 GET 对照：后台 `docId=f57f68e259323e623ad0b5e256174a1f`、`docType=tableDesign`、`applicationId=TestOnt01`，服务器文档修订时间为 2026-10-09；其完整图表清单为19张且不含任何 B15 表，7条关系也不涉及该表。故本地草稿与后台文档存在明确差异，F04 远端设计文档持久化仍未通过。
- 代码审查确认 MCP artifact stage/commit 会生成仅包含所选工件的 workspace commit，并携带 baseRevision/projectGeneration；该路径不调用 IDE `flushPendingChanges`。但这会用完整 `tableDesign` 文档正文更新远端，不能只凭“单工件提交”推断不会覆盖已有设计。提交前仍须比较当前服务器文档的非目标表/关系与本地快照，或从最新服务器内容做受版本保护的合并。本轮没有 stage、commit、flush 或同步，也没有更改物理数据库。
- 后续尝试按精确 docId 通过 IDE Agent 只读回读后台正文；工具搜索没有形成 fileId/docId 级读取调用，误路由到 `mcp__locode_db__read_context({resourceId:"TestOnt01:H2"})`，只返回 `scope=catalog-page`、`catalogTableCount=20`。该结果不是指定 `tableDesign` 正文，也不证明19个非目标表内容一致。没有读取业务行或写入；Agent 返回资源级结果后立即中断后续分析。F04 继续等待精确文档读取与受 CAS 保护的合并路径。

## 2026-10-12 B15 UserD/TestOnt01 文档与模块原生验收

现场样例 B15 的 F02/F03 最小链路已完成原生保存与独立回读：

- 需求文档 `requirements/B15_20261010_UserD_requirements.md`，应用 `TestOnt01`，`docType=requirement`，`fileId/docId=c7c9f24f671844f5b90eacc6637c1be2`，`contentRevision/nodeRevision=1102`。完整正文与来源一致，sourceId 为 `research_2df339f7-a099-4a2c-9504-0dd4aee75007`，内嵌 SHA-256 `0463f7a2f36d89393c41a11c03047f69310febcc431c213c5cb011707c11f9bd` 精确匹配。
- 独立模块 `B15UserD20261010Module` 已原生读取确认，应用 `TestOnt01`、`moduleType=O`、父模块 `mv1o463b`。
- 开发计划 `/B15_20261010_UserD_plan.md`，`docType=plan`，`fileId/docId=280ebef092a84b48ba6b95e05e46ff0f`，`contentRevision/nodeRevision=1103`；应用、路径、类型和完整正文通过独立 GET 回读。commit revision 为 1103，`published=false`。
- 需求和计划各自单件 stage/commit；计划 stageId 为 `locode-stage-mv4pfs7f-38c35a05adca4`。没有触发全局 flush、Manifest 刷新或提交其它 outbox。
- 本轮只验证需求、模块和计划身份/正文，不涉及建表、页面、API、流程、权限、发布或办理；F03 本体分支跳过。审批人、Word/PDF/互联网材料和统计口径仍未验。上述现场样例完成不代表 B15 最终闭环或整个计划完成。

## 2026-10-12 B10 范围澄清

用户澄清：MCP 是 ShenBi Agent（Locode 开发助手）的外部能力接入；不要求 Agent Bubble 的业务问答、导航、查询、待办、办理或统计能力拥有对应 MCP 工具目录。Bubble 继续由应用内 AgentBubble / web-api / Java 运行链路提供服务。若 Bubble 继续消费 DDE 的 MCP 格式业务 API 描述，该 HTTP 描述仍是内部运行时发现依赖，不等于对外 MCP Server。

B10 原先写成独立 `locode-business-mcp-server` 并复用 Bubble 工具网关，超出本次 MCP 范围；此前 12/12 的 business MCP 夹具结果保留为历史测试记录，不计入修订后的 B10 完成标准。当前修订目标为 Browser ShenBi Runtime 与外部 stdio MCP 对同一开发任务的端到端等价。standalone business MCP 没有产品内调用方，已移除其 server/bin/exports/tests，保留 Bubble 的应用内 web-api 运行时。范围修订时的 MCP 回归与 package exports 结果保留为当时记录；当前同任务夹具和完整回归结果见下节。

## 2026-10-12 B10 ShenBi 开发任务跨入口夹具

- 新增 `locode-www/vendor/claude-lib/packages/locode-mcp/test/locodeShenbiTaskParity.test.ts`，以两份隔离且相同的模拟服务 fixture，经 Browser Runtime 宿主工具池和 MCP Server linked SDK 协议执行同一个 ShenBi 开发任务：按 sourceId/hash 读取需求来源、读取应用/模块、读取指定计划及 revision、暂存并提交同一 `docType=plan` 文件，再经 file_read 按 fileId 回读。
- 两入口返回的来源、上下文、进度、stage、commit 和 file_read 结果逐项相等；均保留 applicationId、计划 ID、generation、node/content revision 和完整正文。计划中 `freshAcceptanceVerified=false`，该夹具不声称实际运行验收，也不替代公司环境原生回读。
- 回归结果：MCP 包 829 项，828 通过、0 失败、1 项因 Windows 符号链接权限不可用跳过；浏览器实际宿主能力池 14/14；已构建的 `@locode2/mcp` stdio CLI 子进程 2/2（64KB Validate/Diff/Stage 和不暴露 Bubble business persona）。
- 该同任务夹具使用 SDK linked transport，而不是已构建 CLI 子进程连接公司后端；CLI 子进程测试也尚未对同一个端到端任务进行配对。Browser 页面测试执行器与 stdio 服务端测试执行器仍有不同宿主接线。故 B10 现在只完成协议/合同级固定夹具，真实同任务原生保存回读、验收证据和授权正反例仍待现场验证；B15 继续进行。

## 2026-10-12 远端同步与公司环境恢复

- 将 ShenBi/Bubble 与 MCP 的范围澄清提交为 `bbb946255` 并推送到 `origin/master`；推送前将本地 `master` 重放到当时远端的10个新提交之上，随后恢复其余未提交实施工作，没有纳入本阶段提交。
- 同步后按仓库要求使用 JDK 17 安装 core/adaptor、打包 API，并执行 `pnpm install --frozen-lockfile`；构建和安装成功，Maven 参数跳过测试，不计作测试通过。
- `application.yaml` 未修改，MySQL 开发库连接成功。该文件的 cache Redis 明确关闭、session Redis 开启；配置中的 Redis TCP 端点可达，因此本地启动参数显式打开 cache Redis，满足新版认证服务的 Bean 依赖。没有关闭 session Redis。
- 8080 后端和 5173 IDE、3100 ShenBi Agent、8890 应用运行平台已启动；IDE 刷新后自动恢复 UserD/TestOnt01 会话，工作台目录加载正常。HTTP 检查：Agent health、IDE 和运行平台均返回 200；后端以 TestOnt01 工作台的已登录请求完成复核。此记录不代表 B10/B15 业务验收完成。
- 当时的下一步是核对 B15 需求和计划原生身份；该现场样例已于本文件上方记录为完成。B10 仍需 Browser Runtime 与 stdio MCP 的同任务端到端验收。避免刷新全部待同步工件或重放旧审批实例。

## 2026-10-12 复工与现场接续

用户已于2026-10-12明确恢复持续实施，并确认直接使用 `locode-background-apis/src/main/resources/application.yaml` 指向的公司环境数据库。

- 后端按用户要求先停止旧实例，再以 Java 17 打包并从 `locode-background-apis/target/locode-background-apis-1.0-SNAPSHOT.jar` 启动，使用 application.yaml、端口8080。Maven离线打包成功，`-DskipTests`，不作为测试通过证据；通过 `PLATFORM_FLOW_TIMED_TASKS_ENABLED=false` 避免在共享公司环境重复运行流程定时任务。
- 前端拓扑已按用户确认：5173为乐扣/神笔IDE同一服务，3100为ShenBi Agent，8890为应用运行平台。误启动的5174已关闭；未另建IDE服务。后端重启后刷新当前5173页面，自动恢复为UserD（测试开发/组织管理员），TestOnt01编辑工作台完成加载。
- 本轮代码回归：AgentBubble 19/19、目标隔离stage 8/8通过；相关4个文件Prettier检查通过。`@shenbi/applications` 与 `@shenbi/locode-shell` 的workspace type-check仍被vendor/claude-lib严格类型错误阻断；修复本轮新增的`activeSessionId`作用域错误后，applications错误输出中已无AgentBubble自身错误。不得把失败的全包type-check记为通过。
- B15 F02需求文件已在IDE中找回，内容仍标为“本地修改等待同步”。尚未获得后端完整source、原生fileId/docId/docType/version与需求来源hash；本轮不重复创建、不做全项目同步或刷新，以免触发其它待同步草稿。正通过当前UserD会话先核对这份文件，再继续独立模块和docType=plan计划。
- 本轮现场范围继续限于需求文档、独立模块和原生开发计划三个新工件；本体跳过。不建表、不创建页面/API/流程、不发布、不授权、不办理、不碰旧VE/P2或旧审批实例。每个对象仅在独立原生回读后记录完成。

## 2026-10-10 用户要求暂停的接续点（历史记录）

2026-10-10用户因外出明确要求暂停；该时点暂停状态已被2026-10-12的恢复指令取代。以下要点保留为暂停时状态，不代表本轮的最新结果。

- B00～B14的计划、实现、专项验证与并发决定已记录；API专用子代理保持显式试点，默认并发3、不扩大上限，尚无同质量效率提升证据。
- B15已修复应用关联DB发现；完整MCP838通过/1跳过、Skills分发专项16通过，修复时候选仓库外stdio2/2、综合1/1通过。后续目标隔离源码已有修改但未完成验证，旧候选不代替新代码验收。
- 当前UserD/TestOnt01身份、唯一DB与设计文档已有原生证据；正式门户业务目录58接口完整分页、11导航已取得，见 [业务目录观察](field/userd-testont01-20261010/f01-business-discovery.json)。早期“业务目录未取得”段落只保留为当时历史。
- 新需求Write显示创建，但来源hash、完整backend source、ID/版本与模块绑定仍未通过；模块与原生计划尚无完成证据。首轮失败及操作拒绝见 [F02/F03原始观察](field/userd-testont01-20261010/f02-f03-initial-observations.json)。
- 待续修复：显式目标stage前置全项目同步/刷新隔离；旧业务会话权限冲突后的显式新建入口；Requirements真实保存/提取指引及原生plan创建合同。
- 暂停时重新核对：5173/8890/5000/8080端口当时未监听，原浏览器标签/后台回读任务句柄已不可见。15:09的辅助只读任务没有取得终态证据，不能判通过或自动重启。不重放旧业务实例、不扩大授权。

暂停期间不启动服务、模型试跑或现场写入；仅表示当时的状态，不再限制当前已明确恢复的工作。

当前B01–B15按用户已确认的当期mustscope计为 **15/15批次完成**（B00不纳入分母）：产品合同、正式回归、代表性现场及保守试点决定已收口；不表示历史strict all-required任务全部通过或代码工作量比例。B07公司网络339/340/整体false、官方acceptance unverified/fullF06Acceptance=false、样例未覆盖条款及其他原false保持；原固定任务与历史失败分母不重计，不宣称效率改善或每个工具均已现场双入口执行。

| 批次 | 状态                                                                                                        | 当前交付与未完成边界                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---- | ----------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B00  | 完成                                                                                                        | 计划、进度、现状能力清单已保存；开始时 git status --short 为空                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| B01  | 代码与专项验证完成                                                                                          | 新需求 Skill、11技能包注册分发、原始输入独立试跑通过；实际格式提取和网络服务接线归B07                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| B02  | 代码与专项验证完成                                                                                          | 总入口按需开发路由、可选本体、模块前置和权限验收参考已交付；完整开发行为闭环归B15                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| B03  | 完成（当期数据库目标与真实来源闭环） | [共享草稿创建96/96](field/b03-live-source-create-v2-20261013.json)、[两列候选87/87](field/b03-live-source-candidate-readonly-v2-20261013.json)与[选定f068单件保存96/96](field/b03-live-source-save-v2-20261013.json)实际完成；真实tableId/fingerprint和ID/NAME来源，原stage只commit一次、1151/app129/gen1、unpublished，native/publicstdio全文匹配。19份可读原生正文含所选f068，18份未选旧正文及dirtyf57保持，另testStats仅summary；无DDL/DML/sync/outbox。正式多库/同名表回归与此前Browser选择/错误提案拒绝保持；新f068未单独Browser正文回读，不冒称自主模型生成成功。 |
| B04  | 完成（当期必要范围） | 管理创建/更新/增量同步与全文回读、两真实应用目录隔离及直接KB/文档ID404通过；新独立页保存发布、普通UserB[首轮6/6](field/b04-userb-knowledge-first-answer-20261013.json)与[刷新续轮5/5](field/b04-userb-knowledge-resume-20261013.json)，真实应用/知识文件/会话引用保持。未归属保留、租户/直接文件ID及恢复后归属由正式回归覆盖；真实跨租户/历史未归属现场样本、SSE全文与完整刷新网络未取得，保留限制，不扩大本轮验收。 |
| B05  | 完成（当期必要范围） | [菜单/角色原生往返](field/f07-b15-testont01-20261013.md)单次提交、30菜单/18原授权保护、全量回读、旧指纹拒绝和完成幂等通过；[撤权恢复](field/f10-guard-readonly-adjudication-20261013.json)及UserD实际允许、普通UserB [LIST](field/f10-userb-normal-browser-list-denial-20261013.json)/[CREATE](field/f10-userb-normal-browser-create-denial-20261013.json)真实业务403通过。跨调用身份、未知回执和恢复有正式共用服务回归；外部UserB PAT与权限专属未知网络故障未现场验证，保留覆盖边界，不冒称现场。 |
| B06  | 代码与对齐检查通过，现场精确 Long 往返通过                                                                  | 共享 registry/schema/effects 和 ShenBi 开发门禁；发布服务返回原生 flowVersion，Browser/MCP 发布回归31项。Java精确 HTTP Long 6项及Null3项通过；MCP32/64位范围、原生查询语法/关联补值及审批精确回读已修复。新隔离行19位主键原生/MCP一致、查询/单次更新/删除/零回读通过，原舍入失败保留；最新全量检查见本页                                                                                                                                                                                                                                                   |
| B07  | 完成（当期产品能力与安全负例）；公司网络正向配对待外部条件 | 研究取消修复97/97、WebAPI266/266及公开PDF分发已检查部署；Browser官方fetch/hash正例、stdio Word1/1与PDF26/26全文/hash、来源隔离负例通过。公开包14/14、原stdio2/2、真实PDF1/1保持。原[v7](field/f02-b07-stdio-research-readonly-result-v7-20261013.json)339/340/整体false不改，唯一官方fetch因DNS198.18.0.47安全拒绝；无合法已配置Node代理可复用，同URL正向配对单列外部条件，不伪造passed或新增网络功能凑验收。原v3～v6失败、empty与9read载荷缺口保留。 |
| B08  | 完成（当期计划与进度合同） | 原生5目标/16要求计划经Browser预览338/338、单次原stage保存1146及stdio完整保护667/667；[fresh built stdio重启恢复16/16](field/b08-b10-plan-restart-stdio-readonly-v1-20261013.json)完整source/identity/原保存投影一致，零写入/模型。12未分配、两API runtime stale、其余三目标runtime unverified及全部publication unverified保持；过期CAS、幂等和未知receipt只读恢复已有证据。业务目标验收归B09/B15，不把合同完成计为全部目标完成。 |
| B09  | 完成（当期验收执行器代表性能力） | 页面/API/DB及Test Center小闭环、保存用例4/4、单件原生刷新/显式stats保护已有真实证据；普通UserB双终态正常页面HTTP200/code0后，正式built CLI [v4原生回读1175/1175](field/f06-patfix-new-requests-terminal-readback-v4-20261013.json)独立确认instance/node/审批者/业务状态及全部已声明范围保护，fullPostProtectionVerified=true、零新审批/业务/模型调用。v2/v3原失败保持；未提供登记acceptancePlan，官方acceptance仍unverified、fullF06Acceptance=false，不冒称附计划ledger或全部油料需求验收。 |
| B10  | 完成（当期ShenBi开发能力对齐与本地分发） | 共用registry/schema/effects与权限/版本/恢复正式门禁，Browser计划1146和[fresh builtstdio16/16](field/b08-b10-plan-restart-stdio-readonly-v1-20261013.json)、来源全文、[F06真实双终态1175/1175](field/f06-patfix-new-requests-terminal-readback-v4-20261013.json)及[B03正确native保存96/96](field/b03-live-source-save-v2-20261013.json)形成当期代表性闭环。仅ShenBi开发能力，无Bubble MCP；B07同URL公司网络正例仍未通过，新f068Browser单独正文未field，非每工具现场双写。同事已发布原npm4.1.0，本轮新修复仅本地CLI构建/部署verified、未再npm发布，外部客户获取新修复仍需实施人员正式发布。 |
| B11  | 修复后代码与专项集成验证完成                                                                                | typed APIprofile、fresh原生依赖、CAS、父代理接线；追加统一原生extProps.params、共享描述符验证和生成映射；当前API20、managed16、MCP metadata/context31、Skills79项通过；保留3并发/一层嵌套，修复后收益尚无新实测                                                                                                                                                                                                                                                                                                                                            |
| B12  | 完成（当期试点与恢复决定） | 真实typed API委派接口覆盖父runtime压缩/重建、未完成状态及upstream/generation变更拒绝，正式managed回归22/22，见[检查](field/mandatory-native-contract-and-recovery-checks-20261013.json)。保留API显式pilot、默认并发3，不推广、不宣称效率改善。原失败/完整usage及11×18原生观察32返回/85异常/9unsupported/54静态未执行/18缺失、10次非法输入返回保留，不计完整Gateway语义通过；大样本/多模型评测后置，不阻塞当前决定。 |
| B13  | 当前扩展决定完成                                                                                            | 当前质量/成本/速度未达推广门槛，保留显式API pilot，不推广其它领域profile；根据已观测重复参考读取和输入错误做窄修复，后续新固定样本证明收益才能扩展                                                                                                                                                                                                                                                                                                                                                                                                         |
| B14  | 1/2/3实测与当前扩容决定完成                                                                                 | 三组源码稳定、终帧完整，整批429.4/273.6/172.2秒、35/34/35请求，但有效结构交付仅2/3、1/3、2/3；Worker观察90例发现8次非法输入接受。保留默认3/一层嵌套，不扩至3以上，不宣称效率或准确率收益                                                                                                                                                                                                                                                                                                                                                                   |
| B15  | 完成（用户调整后的当期mustscope） | 两产品、ShenBi MCP及Skills的产品合同、正式回归、代表性页面/API/权限/知识/问答/导航/统计、原生计划接续、[F06双终态1175/1175](field/f06-patfix-new-requests-terminal-readback-v4-20261013.json)与[B03正确来源保存96/96](field/b03-live-source-save-v2-20261013.json)收束。原strict all-required未全通过：B07339/340/整体false，公司网络正例待外部条件；计划acceptance仍unverified/fullF06Acceptance=false、12REQ未分配；F08补参续轮/撤权重发现/活动待办导航/业务PUT DELETE未新增现场，正式回归及实际POST仅支撑当期。新f068Browser正文未单独取证、本体采用及样例语义未全验；所有历史失败/false保持，无Bubble MCP、不扩profile/并发、不宣称效率收益。 |

## 2026-10-10 启动

用户批准本地详细计划和逐批持续实施。依据当前代码将需求分析/总入口、多数据库选择和应用知识库归属分配到不重叠文件范围并行实施；主代理负责计划、MCP权限服务和集成检查。

## 2026-10-12 F05-B LIST API 草稿保存与独立回读

- 在 UserD / `TestOnt01` / `Toftxj8v` 使用当前配置的官方 `@locode2/mcp@4.1.0` stdio。现场 `doctor` 确认认证、租户与 Workspace V2 有效；新鲜原生应用记录 generation `1`、projectIdentity `1DBvOfOKQgy8pnMmUL93cg`、projectRevision `71`，Workspace revision `1117`。唯一测试资源为 `TestOnt01:H2`；精确 metadata 回读确认表 `B15_20261010_REQUEST`、metadataTableId `oJ5INmeMaK-q_IwkS2fN-g`、八列及 ID=W/N、REQUEST_NO=U/N；模块为 `B15UserD20261010Module`。
- API typed delegate 此前只调用一次并返回平台内部错误，按其合同没有重试或改写原 pilot 结论；随后依据 `locode-api` 普通 authoring workflow 通过 MCP `artifacts` transport 继续。新鲜目录与精确 file search 确认目标 ID/path 为空闲。首轮 `artifact_diff` 返回 `operation=unknown`、`changed=null`、`baseReadback=unavailable`；未将其误判为 create，先用精确 ID 检索和目录树独立确认不存在该 ID/路径，且父目录在 revision 1117 下只有目录节点。
- `artifact_validate` 返回 `ok=true`、issues 为空、合同审查 findings 为空。单件 `artifact_stage` 明确 operation=`create`，stageId `locode-stage-mv58pdv3-8b0449ccc9a83`，只包含 LIST API `cb2129821714604b7189e6a95c196f91`、path `/B15_20261010_UserD/B15_20261012_REQUEST_LIST.api.json`、module `B15UserD20261010Module`。`artifact_commit` 返回 `completed`、`replayed=false`、revision `1118`、projectRevision `72`、generation `1`、`published=false`。
- 独立 `file_tree_list` 回读 nodeId/remoteId 均为该 API ID、父节点为隔离目录，Workspace revision `1118`；原生 `file_read` 回读 module、GET route、metadataTableId、只读 effect 和三节点图。回读正文与提交提案在剥离后端补入的默认字段后语义 JSON 完全一致，规范化正文 SHA-256 `5977eab93d5ab6eca4b6dfd3da3a486dd28109065187a8e928b941625218da8`。
- 本次没有调用 `artifact_publish`、`gateway_run`、业务数据读取/写入或 IDE 项目级 outbox flush。浏览器里同一 API 仍有本地待同步副本；未触碰其余待同步操作、失败项或 `/tableDesign.db.json` 冲突。运行验收仍待后续 F05-D。下一步依赖已确认的服务器生成规则创建 CREATE API，并以其实际 ID 接入列表/新建页面。

已有能力不重复开发；旧五域评测中的15目标/R01～R12及其未验边界属于既有证据，不移作本计划的完成分母，不自动重放业务样本。当前未做业务数据修改、角色授权或发布操作。

启动后的实际检查和剩余边界见下方及 [第一批验证记录](verification-2026-10-10.md)。计划制定不计测试通过。

## 2026-10-10 第一批交付与第二批接线

需求 Skill 及总入口内容、数据库选择、应用知识隔离已完成代码与专项验证。独立需求试跑仅给原始材料和技能，保留R01～R03，未将未核验竞品功能或不可读规范纳入已确认需求。

角色权限MCP已使用既有原生服务；读取完整M/A快照、fingerprint及scope目录，暂存不写后台，提交保留未选授权并回读。回执未知保留stage且重试只GET；应用generation前后核对，避免reset/import后同值权限误认原操作完成。文件、内存与IndexedDB清理均保留未知写入证据。

共用能力元数据从既有registry/schema派生，stdio目录与浏览器effects共享来源。MCP包完整回归722项：721通过、1项因Windows无符号链接权限跳过；Agent运行时完整94文件、1129项通过。全工作区递归check遇既有logic-flow/editor-ui依赖环，受影响9个Agent包类型/构建、浏览器边界与包含新增Locode Node/browser导出的检查均通过。

当前接续点：核对真实浏览器工具池中的DB同名覆盖，继续B06/B07/B08。B07先复用现有服务器提取器补浏览器PDF；B08从共享业务projection开始，再接平台plan版本化保存与MCP工具。未修改业务数据、角色授权或发布应用；没有将保存/静态检查当作运行验收。

## 2026-10-10 共享资料、进度与验收接线

B06已删除浏览器同名DB写工具，保留两个明确host-only的选择/文档发现工具；DB预览和写入统一走原生服务。保存测试执行也统一为同一工具名和合同，菜单权限使用既有原生fingerprint/CAS服务。实际host工具池遍历门禁包含后续新增canonical工具。

B07新增extract/fetch/search/read共享工具。来源记录绑定应用、租户、实际会话与正文哈希，长文分页，损坏/空PDF或Word明确失败；Node授权平台文件读取复用既有登录和native ACL。浏览器复用相同附件提取器与代理抓取器。来源恢复复用现有agentMetadata/IndexedDB或host注入storage，不另建数据库；未配置provider仍明确不可用。搜索继续复用已配置模型的真实web_search事件，普通模型文本不能冒充检索结果。

B08平台plan内保存一份业务projection，Markdown可读摘要保留手写说明；完整目标、需求、依赖、已保存/结构/发布/运行层、历史证据分别记录。公开stage不能注入完成状态或验收证据。编辑器显式绑定已读取的plan基线后，既有session checkpoint通过同一artifact stage/commit更新计划；本地冻结写入意图和会话历史不迁移。重启恢复共有义务与历史记录，旧通过不升级为新验收；冲突停止同步，未知操作保留stage，只GET核对且不重放。明确谓词纠正沿既有审计保留，不能通过裸删检查缩小验收。

B09发现并正在修复两项实际执行风险：lastRun写回改变工件版本，完整draft无条件PUT也会覆盖并发编辑。统一验证只排除确证的tests[].lastRun元数据，仍绑定完整实现/用例定义；结果保存改用原生workspace CAS。API用例必须有本轮实际native调用目标、真实HTTP结果及断言。页面简化预览不是应用引擎，保持运行未验证，继续寻找真实执行接线。

B10旧范围曾使用独立business MCP入口，测试夹具经真实SDK连接、HTTP适配器和Bubble共享工具网关，覆盖问答/导航、本人数据、查询图表、参数更新和单次提交、未知回执/撤权/跨用户跨应用。该实现与测试现在仅作为历史证据；2026-10-12 用户澄清后，B10 改为 ShenBi 开发任务在 Browser Runtime 与外部 stdio MCP 之间的端到端对齐，Bubble 业务功能通过应用内运行时单独验收。

当前未执行真实业务调用、角色授权或应用发布。以上代码/夹具验证不替代最终真实平台和模型成本评测；B11～B15仍按原计划推进。

## 2026-10-10 本地收束与实测决定

B14三个固定并发组全部完成，保留原始模型请求、父子usage、产物、静态判定及独立Worker观察。模型会话结束不代表目标交付：1档labor、2档goods、3档service的最终描述超出原生256 UTF-16限制；1档labor的返回配置键还带有尾随空格。2档labor三次提交分别因原生name/module/routeUrl缺失或错绑被写前拒绝，没有产物，不能当预算耗尽或成功交付。

三组均未达到3/3结构交付，且5份可观察产物的90个用例中有8次非法输入被接受。整批耗时下降不能与有效成果减少分开解释；不计算加速收益，不扩大并发，不推广其它领域profile，API仍仅显式pilot。原生Java/Nashorn/API语义、真实副作用和跨账号审批未验，详见 [模型评测](evaluation/README.md)。

本地广域检查、精确安装包和独立审阅已收束，详细记录见 [验证记录](verification-2026-10-10.md)。下一步依照 [现场闭环准备](field-acceptance.md) 的F01～F10，需要指定隔离应用、租户、数据库资源/设计文档及申请人/审批人测试账号。当前浏览器应用不自动成为测试写入目标；现场未执行，计划整体不标完成。

## 2026-10-10 继续审计后的原生API合同修正

本轮属于实质进展：找到并修正typed writer把参数描述符比对到`extProps.parameters`的错误。工单内部`contract.parameters`保留，持久API只使用原生`extProps.params`；旧误字段无论单独还是与正确字段并存都写前拒绝，不做兼容映射。工单输入复用既有metadata校验，OpenAPI name/in-only、body paramIn和非字符串statusCode在native读取/child启动前拒绝。新增非空query沿canonical校验、native序列化和metadata读取仍一致，避免空数组假覆盖。

三份手写API参考补齐optDesc的256 UTF-16规则、精确绑定字段、聚焦修复及最后版本validate/diff、返回值精确键。共享评测器新增完整params/requestBody/responses/effect检查；旧assessor原字节保存、原报告/产物/gold未变，配对与并发目录仅追加metadata更正。旧固定工单参数列表均为空，不能据此证明非空参数保留；新规则未重跑模型，不宣称收益。

当前专项API20、managed16、MCP metadata/context31、评测离线18、Skills79项以及相关类型/格式/契约漂移检查通过；新候选`b15-native-contract-fix-20261010`真实仓库外stdio2/2、综合1/1通过。此前1316/827广域结果保留为修正前证据，不升级为本次全树重跑。

现场只读审计发现已登记的TestOnt01/Toftxj8v、UserA/UserB和check-1003候选；旧许可有明确边界、旧两审批实例不能重放，本机目标当前不可用。当前IAB登录/应用/草稿状态只部分观察，F01及后续未通过。下一步缺的是B15当前隔离范围与新鲜原生证据，无需重复提供已知账号名称；详见 [现场准备](field-acceptance.md)。

## 2026-10-10 首轮需求现场暴露的目标隔离问题

使用已确认UserD/TestOnt01继续F02文本、F03跳过本体任务，需求文件Write显示创建，但来源hash、完整native回读、模块/计划仍未验证。指定新Markdown的stage前置全项目flush被旧接口校验阻断；后续误选文件操作提交已拒绝，操作者停止该轮。正在修正目标同步就绪检查、只读刷新和Requirements真实持久化路由，保留原始失败及 [逐项观察](field/userd-testont01-20261010/f02-f03-initial-observations.json)。这一修复产生新的源码变化，前一分发候选保留为当时验证，不能替代修复后的收束检查。B15继续现场验收，不标完成。

正式8890门户自动恢复同一UserD；本轮native业务目录50+8项完整分页，共58接口和11导航，当前运行菜单与正式助手页AgentBubble已回读。旧10月8日会话因权限/定义变化被拒绝，未据此宣称问答或办理成功；继续核新会话入口。见 [新鲜业务目录](field/userd-testont01-20261010/f01-business-discovery.json)。

## 2026-10-10 当前UserD现场发现与DB应用目录修正

用户已指定直接使用当前UserD/TestOnt01。新的 [F01原生观察](field/userd-testont01-20261010/f01-observations.json)通过`auth/currentUser`独立确认UserD / Uuxbgvbt，应用为TestOnt01 / Toftxj8v；应用版本、唯一关联数据库TestOnt01:H2及唯一tableDesign文档均有本轮GET证据。第一轮租户目录拒绝及lastUpdator错误推断保留为历史，不将其改写为成功身份验证。

DB资源发现已改为应用关联资源目录；第二轮ShenBi UI发现一个绑定资源和一个设计文档成功。完整MCP839项为838通过、0失败、1 Windows symlink跳过；Skills分发专项16/16、11技能4.0.0分发校验、MCP类型/编译及受影响格式通过。新候选`b15-application-db-20261010`仓库外stdio2/2、综合1/1、2548文件source/dist/manifest/lock与冻结一致，旧候选另存为历史；详见 [验证记录](verification-2026-10-10.md)。

业务persona的当前授权目录尚未取得，F01整体仍未通过。当前独立需求、计划与模块生成仍在执行，未完成本轮原生对象独立回读，F02/F03不记完成；Word/PDF/网络资料、物理数据库及页面/API/流程/权限/业务行为、双账号审批与跨入口接续仍按 [现场准备](field-acceptance.md) 验证。UI两轮耗时仅为近似观察，不是匹配的效率比较；B15整体仍未通过。

## 2026-10-12 恢复B15主线与图表空数据提示

按用户要求继续执行原实施计划，B15保持主线，不因恢复/更新总目标而暂停。B10目标已限定为 ShenBi 开发助手的 Browser Runtime 与外部 stdio MCP 对齐；Bubble业务不纳入外部MCP。`implementation-plan.md`、能力矩阵与现场清单均保持此边界。

F08图表空状态补充“有查询记录但分类/数值字段无法组成可绘制数据点”的提示，并保留下方同一结果表格；零行结果继续显示未绘图提示。`AgentAnalysisCard.test.tsx` 定向测试3项全部通过，代码已提交并推送（`7ee28f0e1`）。UserD 在8890发起只读本人待办能力核验，助手回报当前授权目录未发现可验证的待办接口；未查询其他记录或办理业务。该结果是能力不可用，不是“待办数量为零”的接口结果。以上只证明UI分支与一次能力发现，不代表非空图表、Bubble整体验收或业务数据查询通过。

F04核验仍受单文件远端正文读取入口限制。IDE内置Read读取的 `/tableDesign.db.json` 明确是本地草稿：V2 unified，资源 `TestOnt01:H2`，扫描时间 `2026-10-12T04:44:42.041Z`，含20张表并包含 `B15_20261010_REQUEST`；该文件不含docId、fileId或revision，且不是远端原生回读。远端文档目录此前GET只证明docId `f57f68e259323e623ad0b5e256174a1f`、fileId `6b3e1f22f4a65cfebb6df27c9969faeb` 与 `lastUpdateTime=2026-10-09 08:38:11`；只读文件工具未在当前IDE工具池激活，数据库 `read_context` 返回资源catalog而非正文。未保存、同步或发布该20表本地草稿，继续寻找可信远端单文件读取/差异与CAS路径；不做全项目flush。

## 2026-10-12 B10 凭据与 B15 计划边界复核

按用户刚确认的范围，5173 Locode MCP 向导为 Codex 创建了90天专用令牌，并将完整 MCP 配置复制到本机剪贴板。向导显示配置已复制、历史令牌数为1、有效期至2027-01-10；没有读取或记录令牌明文。此步骤只完成凭据签发和剪贴板复制；本机 Codex MCP 配置尚未写入，Browser Runtime 与 stdio 的同任务配对及版本/权限/原生回读仍未验，不能计为 B10 通过。

本轮 IDE 内置 Read 命中的 B15 需求与计划为本地工作区快照。它们将当前样例限定为需求、模块和计划，不创建页面、API 或流程；页面/API/流程属于另行计划的后续分支，不能由顶层工作流清单推断为本轮允许写入。`tableDesign.db.json` 中的 B15 表同样只有本地 draft 源，不含物理源；`ID` 主键定义未记录 identity、autoIncrement、sequence 或默认生成机制。此前 F04 物理发布回读与该草稿快照是不同证据，现阶段不执行 F05 POST，不把本地快照当成远端正文。未调用数据库、artifact、页面/API writer 或同步/发布工具；没有新增业务数据或权限变更。

## 2026-10-12 B10 替代凭据安装与只读连通验证

- 前一枚90天 PAT 曾意外出现在一次工具结果中，随即在 Locode 向导撤销，并将用户级 Codex 配置恢复为安装前文件。按用户随后明确授权，向导重新签发同范围90天替代凭据；通过绑定 `127.0.0.1` 的一次性本地桥接写入 `C:\Users\codef\.codex\config.toml`。安装前校验配置未变并生成备份；成功后关闭桥接、关闭临时标签并清空浏览器剪贴板/临时内存变量。未将任何凭据写入仓库或进度记录。
- `codex mcp list` 识别 `locode` 为 enabled。`@locode2/mcp@4.0.0 doctor --application-id TestOnt01` 返回当前用户已认证、租户访问已验证、TestOnt01 工作区访问已验证（mode=v2、revision=1103）。本项是实际 stdio MCP 认证/工作区连通证据，不读取业务行，也没有调用工件写入、同步或发布工具。
- B10 仍未完成：未将同一个开发任务分别经 Browser Runtime 和当前 stdio server 执行并原生回读，跨入口版本/权限/验收证据仍缺。一次 CLI 对话式回读探测因本机 Codex CLI 账户不支持其默认模型而未形成结果，未用该次失败作 MCP 可用性判断；下一步继续完成只读文件工具发现与同任务对照。

## 2026-10-12 B10 stdio 子进程同任务回归与现场目录超时

- 将固定 ShenBi 开发任务测试从 SDK `InMemoryTransport` 改为真实 `StdioClientTransport` 子进程，子进程运行 `createLocodeMcpServer` + `StdioServerTransport`；Browser Runtime 与 stdio 仍使用相同来源、应用上下文、计划版本及单一 Markdown 草稿夹具。首次运行发现内存对象中的 `undefined` 属性经 MCP JSON 传输后会被省略；测试现按真实 JSON 可观察结果比较，来源、上下文、计划、stage、commit、read-back 六项相同。专项命令 `pnpm exec node --import tsx --test packages/locode-mcp/test/locodeShenbiTaskParity.test.ts`：1/1 通过。该夹具使用隔离模拟服务，只补传输层证据，不证明公司环境真实文档保存或验收。
- 使用已安装的外部 stdio MCP 完成 JSON-RPC 握手并列出66项工具；`file_search` 对 TestOnt01 的 `tableDesign` 返回唯一文件 `f57f68e259323e623ad0b5e256174a1f`。后续正文调用遇到应用目录刷新超时（`Unable to verify application TestOnt01 ... directory could not be refreshed`），未能取得可用于合并的最新完整正文；本轮没有触发 `artifact_diff`、stage、commit、同步或发布。
- F04 远端设计文档保存仍未通过。续接条件依旧是稳定回读最新 server 正文、严格验证差异只包含目标表的 `tables`/`graph.tableIds`/`graph.tables` 三项追加，并由 workspace generation/revision CAS 约束；未满足前不写入。B10 真实公司任务的原生保存/回读、跨入口版本/权限反例仍未通过；不把 stdio 模拟夹具或认证连通标成现场闭环。

## 2026-10-12 修复 MCP tableDesign 工件输入契约

- 随后一次新鲜 stdio `file_read` 成功取得 TestOnt01 远端 `tableDesign` 正文：修订时间 `2026-10-09 08:38:11`，19张表，不含 `B15_20261010_REQUEST`。用该正文构建目标表三处精确追加的只读差异预览时，当前已安装的 `@locode2/mcp@4.0.0` 在写入前拒绝 `fileType=db`，报错称工件类型只允许 page/mobile/api/flow/md/react-page。没有触发 stage、commit、workspace flush、物理DDL或业务数据写入。
- 修正仓库 MCP 工具层之前对外声明支持 `db`、运行时却在 `readArtifacts` 中拒绝的契约错位：仅允许携带已有稳定 `fileId` 且显式 `docType=tableDesign` 的 `db` JSON 文档；validate/stage 要求先读取 `locode-db` Skill；schema 收紧到实际处理的工件类型，工具说明补充其仅编辑设计文档、不发布物理DDL。新增 handler 与 schema 正反例测试。
- 验证：`pnpm --filter @local/claude-code-agent-locode-mcp test` 833项（832通过、1跳过、0失败）；`pnpm exec tsc -p packages/locode-mcp/tsconfig.json --noEmit` 通过；Locode主前端工作区 Prettier 检查及 `git diff --check` 通过。该修复未发布或安装到当前 `@locode2/mcp@4.0.0`，其旧运行时仍会拒绝 `db`；后续通过仓库源码 stdio 入口继续现场复验，见下节。此处验证时未触碰本地待同步草稿或物理数据库。

## 2026-10-12 F04 设计文档单件 CAS 保存与原生回读

- 通过仓库修复后的 stdio MCP 入口，以本机已授权 PAT 连接当前 `TestOnt01`；同一 MCP 会话先读取 `locode` 与 `locode-db` Skill。重新 `file_search` 后对稳定文档引用 `fileId=f57f68e259323e623ad0b5e256174a1f` 做新鲜 `file_read`：唯一 `tableDesign`、`docType=tableDesign`、路径 `tableDesign.db.json`、资源 `TestOnt01:H2`、version 2、19 张表，目标表不存在。workspace node id 为 `6b3e1f22f4a65cfebb6df27c9969faeb`。
- 基于刚读出的完整服务器正文合并本地目标表对象；原生 `artifact_diff` 返回 `baseReadback=observed`、变化数 3，且仅有 `$.graph.tableIds[19]`、`$.graph.tables[19]`、`$.tables[19]` 三项 added。非目标表、关系及其它正文没有 diff。`baseDigest=f3ed58f5cf0e1c34d9592044e4ea30b9089a8b38778e98eaa9a1fd87a54bd39f`，`proposedDigest=a3cab4f7286dbe049d931bc7b448cff99fd6f564eacb31734cac0d3645b9954c`。`artifact_validate` 返回 `ok=true`、issues 为空。
- 单工件 `artifact_stage` 后提交 `artifact_commit` 成功：stage/operation/transaction id=`locode-stage-mv4x40h5-fcc6be133aaa78`，workspace generation=`1`、projectRevision=`56`，服务器 revision、nodeRevision、contentRevision 均到 `1104`；回执 `status=completed`、`published=false`，只更新 `fileType=db` 的 `tableDesign.db.json`。该提交流程未触发 IDE 项目级 `flushPendingChanges`，未发布物理 DDL。
- 随后重新调用原生 `file_read` 独立 GET；完整正文规范化 SHA-256 与提案一致（`a3cab4f7286dbe049d931bc7b448cff99fd6f564eacb31734cac0d3645b9954c`），`tables`、`graph.tableIds`、`graph.tables` 均为20项并包含 `B15_20261010_REQUEST`。F04 设计文档远端持久化通过；与此前物理数据库结构回读共同满足本轮结构验收。该次没有业务行读写、DDL、API/page/flow 创建、权限变更或业务办理。`@locode2/mcp@4.0.0` 尚未更新，本次现场闭环使用仓库源码 stdio 进程，不能据此宣称 npm 发布已完成。F04 未验证 REQUEST_NO 唯一索引、CHECK/trigger、运行行为或并发 DDL 隔离；B15 后续闭环仍继续。

## 2026-10-12 F05-A 单表主键生成规则闭环

- UserD/TestOnt01 原生只读复核确认业务模块 `B15UserD20261010Module`（O，父 `mv1o463b`）、唯一 C 型默认 API 模块 `TestOnt01_common`、F05 需求和原计划身份。原计划只限制其 F02/F03 样例不创建 API/page；用户随后在本对话明确授权按独立 F05 计划继续，因此保留原样例计划不改，以 `field/f05-b15-testont01-20261012.md` 承接扩展。三个 F05 API/page 名称搜索均无命中。当前 generation/projectRevision 尚未由该轮 `context_get`/`file_read` 返回；不作为写入基线。
- 对 `TestOnt01:H2` 的 `B15_20261010_REQUEST` 精确读取 metadata、draft 与 physical 层。目标 `ID` 是唯一 BIGINT/long 主键，最初三层均无 autoIncrement/identity/default/sequence/生成器证据；physical read 精确命中 `TESTONT01.PUBLIC.B15_20261010_REQUEST`，未读取业务行。
- 仓库后端 `MetaObjectServiceImpl` 的 W 规则和 `locode-db` metadata-column-behavior 合同表明 `autoCreateRule=W` 在新建对象时由平台 Snowflake 生成 long；`autoCreateCondition=N` 仅在缺值时生成。先行 preview 的 diff 仅两项：ID rule `null→W`、condition `null→N`，其余元数据不变。用户已授权计划相关操作后，确认写入恰好一次，回执 `confirmed=true, completedCount=1`；原生 metadata 层独立回读确认 W/N 持久化、ID 仍是 long/BIGINT primary key，另外 7 列未变。无物理 DDL、业务行、publish、权限或全项目 flush。
- F05 的主键规则前置阻断已解除，但真实 API 运行时自动生成尚未证明，所以不执行 POST。API/page writer 路由已从权威 Skills 确认：`mcp__locode_page__delegate` 可用；`mcp__locode_api__delegate` 是显式 profile pilot；`artifact_stage` 是生成后的通用保存步骤。下一步取得最新 application generation/projectRevision 与完整 API/page 目标路径，再进入 F05-B。

## 2026-10-12 F05-B 前置合同与服务端编号规则

- 原生 `progress.read` 对 B15 计划返回 generation `1`、node/content revision `1103`、`initialized=false`，仅为 B15 计划文档维度；应用级 generation/projectRevision 未由可用只读工具暴露。原生 `artifact_stage` 会冻结发起时 project generation，若返回 generation changed 或 commit uncertain，按原合同审查/读取原回执，禁止把旧内容换新版本重发。
- TestOnt01 中三个目标名未占用。B15 模块下没有现成同域 API/page/flow/文件夹，确认独立业务目录 `/B15_20261010_UserD/`；API 目标分别为 `/B15_20261010_UserD/B15_20261012_REQUEST_LIST.api.json` 与 `/B15_20261010_UserD/B15_20261012_REQUEST_CREATE.api.json`，列表页目标 `/B15_20261010_UserD/申请列表.page.json`，模块绑定 `B15UserD20261010Module`。
- `REQUEST_NO` 服务端生成采用元数据 UUID 规则 U/N。单列预览 diff 仅 `autoCreateRule:null→U` 与 `autoCreateCondition:null→N`；按用户授权单次写入并独立回读确认，VARCHAR(64) 字段生成 32 位 UUID。后端 `MetaObjectServiceImpl.makeObjectValueByGenerator` 证明新建对象在字段为空时执行 UUID/Snowflake 生成。原 MAX+1/nextValue 初稿已弃用，没有进入工件。ID 的 W/N 与其它六列未改变；未 DDL、未读业务行。
- `file_tree_list` 精确检查 `/B15_20261010_UserD` 未存在；单目录 validate/stage/commit 成功，仅创建该目录。stage `locode-file-op-stage-mv56xz4p-f80f570e9b1e08` baseRevision 1116，commit `status=completed`、revision 1117，独立树回读看到目录 node `f2bd609224f34db79f0270488a1f47b9` 和 workspace revision 1117。提交后的原生应用记录为 generation `1`、projectRevision `71`、projectIdentity `1DBvOfOKQgy8pnMmUL93cg`；这是应用级快照，不混用 B15 plan revision 1103。未 publish/flush/读写业务行。
- 页面/API 的生成路线按 typed API pilot + page delegate，父进程继续负责 artifact validate/diff/stage/commit 与独立读取；本段只记录前置合同，工件创建和运行验收仍进行中。

## 2026-10-12 F05-B API 草稿阶段 checkpoint

- `field/f05-b15-testont01-20261012.md` 记录 F05 独立验收分支。LIST API ID `cb2129821714604b7189e6a95c196f91` 与 CREATE API ID `8ceccd42e7909bb65543792f2257f61f` 均绑定模块 `B15UserD20261010Module`，位于 `/B15_20261010_UserD/`；各自原生保存与正文回读已完成，CREATE API 发布预览确认仍为 `unpublished`。generation `1`、projectIdentity `1DBvOfOKQgy8pnMmUL93cg`，最新 CREATE API 保存后的 projectRevision `73`、Workspace revision `1119`。
- 页面还未创建，API 草稿尚未做 `gateway_run`。F05-D 的负向验证、无部分写入检查、一次成功 POST 与回查仍待完成；未发布 API、未触发 IDE 项目 outbox flush，也未触碰其它待同步项或 tableDesign 冲突。

## 2026-10-12 F05 PageSchema、发布与现场运行闭环

- 页面目标在新鲜 `file_search`/目录树中确认空闲。沿用 PageSchema 标准 CRUD 模板，增加一个不挂菜单的列表页 `申请列表`（ID `37dc6bdc74b4d1920121d4d37e50642e`，path `/B15_20261010_UserD/申请列表.page.json`）和其嵌入式表单页 `申请表单`（ID `77a5c826bf2f0a039a12700b37ad6db8`，path `/B15_20261010_UserD/申请表单.page.json`）。列表只做本人查询、草稿状态筛选、分页/排序与新建；表单只提交 `itemName`、`quantity`、`purpose`，服务端归属/编号/时间/初始状态不让用户填写。列表通过 Model.fileId 绑定实际表单页 ID。
- 本地 `validate-page-json.mjs` 首轮发现生成器保留了 `resetForm("search-form")` 但没有搜索表单；补上状态筛选 Form、真实表单引用及必填/空白/长度/数量规则后，两页本地 validator 均通过。官方 `@locode2/mcp@4.1.0` `artifact_validate` 两页 `ok=true`/issues=0；`test_validate_page_static` 页面 2/2、`test_validate_api_static` API 2/2均 `ok=true`、issues=0。PageSchema audit 的 `PAGE_ENTRY_CONTRACT` 指出页面没有外部 `paramsSchema`；这两页是无外部参数的静态入口/表单，按规则没有臆造参数。`artifact_diff` 对新页面返回 unknown/unavailable 后，用精确 ID 检索和完整父目录树证明目标未占用，再继续 stage。
- 表单 stage `locode-stage-mv5ahhay-5be0fd2279c0b8`、列表 stage `locode-stage-mv5ajl47-80fc9c1b8c076` 各自只含一个 `create` 页面；commit 均 `completed`，Workspace revision 依次到 1120/1121、应用 projectRevision 73→74→75。独立 tree 与 `file_read` 确认 ID/path/module/parentId，回读与提案语义一致：表单规范化摘要 `d077476fe261ad4f591fc735000c2bec4a4e9530daf04dc467467175b5e27b18`，列表 `9b47d52469f3c36e2d31d72317bb98e9d03c0c90e362ca003e207893cf22983c`。
- 为完成真实 App Runtime 页面加载，按用户对计划内操作的授权发布 LIST/CREATE API 与表单/列表页。发布时读取到应用 generation `1`、projectIdentity `1DBvOfOKQgy8pnMmUL93cg`；先前缺 `context_get` 的第一次 LIST 确认调用被写前拒绝，没有副作用，之后每次确认均在同一 MCP 会话先读项目上下文并使用最新预览的精确 digest。最终四件均 `published`，`writeAttempted` 回执被观察，`draftDigest=publishedDigest`：LIST `650607b22aa4bb0ea387631d602b6271dd6096adeb8c9f11c847dfd7e931275f`/contentRevision1118；CREATE `5763344950735046ddbab3efdf07c8247583506e119525ddfe962fd48e493a0a`/1119；表单 `15713377979ecec23f7f5a95a8ccffa6704869de80635a18b5af80f68a616c0b`/1120；列表 `6182b21a75a88dad2921dcedf0ba34e018d2dd7bb5bb7f80814c66d0e3f63d4b`/1121。最后四次只读 publish 状态复核仍全部已发布；workspace revision 1121、projectRevision 79。
- API 运行：草稿 LIST GET `200/businessCode=0`，初始 totalRows=0。负例 missing itemName、空白 itemName、101 字符 itemName、空白 purpose、quantity="1"、0、-1、1000、1.5 均返回业务校验错误；每次随后用 UserD 的 LIST API 回查均 totalRows=0。一次 201 字符 purpose 负例调用无及时回执；未重放，随后只读 GET 仍 totalRows=0，因此仅记录为“无新增数据”，不声称该次校验响应通过。随后唯一有效 POST `B15-F05-20261012-TEST-001`、quantity=1 执行一次，回执 HTTP 200/businessCode 0；返回 UserD `Uuxbgvbt`、server status `草稿`、ID `2109640759128080400` 与 32 位 requestNo `21b57ace9c8b4cb6a75e902fe4e55e22`。独立 LIST GET 返回相同业务字段且 `totalRows=1`。发布版 LIST 再收到虚构且不存在的 `applicantId=B15-F05-OTHER-USER-NOT-REAL` 参数，仍只返回当前会话 UserD 的这条记录，证明归属过滤来自服务端身份而非客户端参数。
- 8890 正式运行页 `#/app/TestOnt01/page/37dc6bdc74b4d1920121d4d37e50642e` 首次在未发布时明确拒绝访问；发布后新标签实载成功，首屏 GET 展示唯一申请、总数 1。状态 Select 选“草稿”后筛选仍为 1 条，清空恢复“全部状态”；空表单提交显示三项必填错误。填写三字段后取消，列表仍只有同一条记录，没有第二次 POST。有效表单提交未再触发，避免超出计划的一次成功业务 POST。未增加菜单入口、流程/权限，不触碰旧 outbox、tableDesign 冲突或全项目 flush。
- F05-D 的本轮页面加载、本人 GET、验证拒绝、唯一 POST 和本行回查均有通过证据；F05 页面/API 小闭环验收通过。较早的 F05 前置说明“尚未创建”是当时状态，由本节后续原生事实更正。整个 B15 最终验收仍进行中。

## 2026-10-12 F05 列表页自适应修正

- 重新检查已发布列表页时发现固定 `viewport.mode=fixed,width=1200` 超过8890应用内容区1080px，截图可见左侧内容被裁切。将列表页视口改为 `viewport:{mode:"content",widthMode:"fill"}`；保持字段、API、菜单及业务数据不变。
- 单件更新 stage `locode-stage-mv5bj7ll-76b1cd63b18c4` 的 `artifact_diff` 明确 `operation=update`、`changed=true`、`baseReadback=observed`。Workspace commit 从 revision 1121 到 1122，提交时 projectRevision `79→80`；独立 `file_read` 与提案语义相等，canonical JSON SHA-256 `2ef252887811a4829184df3f09c6248b2ee5312d05b7da3de1d36c049ccc41e1`。本地 PageSchema validator 和 Test Center `test_validate_page_static` 均再次通过。
- 新鲜 `artifact_publish` 状态为 `published`、`writeAttempted=false`、`nextAction=none`，`draftDigest=publishedDigest=89e0bc978798f93c9ae629c07f405b18c83bff196c7797d9dc0676b63db7a115`，content revision `1122`；独立 `file_tree_list` 确认 generation `1`、projectIdentity `1DBvOfOKQgy8pnMmUL93cg`、projectRevision `81`、workspace revision `1122`，隔离目录仍只有两个 page 和两个 API。
- 8890 重载后浏览器实测外层主内容区 x=200/宽1080px，页面内层 x=216/宽1048px，列表表格宽950px并完整落在内容区；唯一记录仍显示、totalRows=1。此次仅修正页面布局，没有再次 POST、同步 outbox 或改业务数据。

## 2026-10-12 F08 单次草稿办理与统计图表

- 在 `TestOnt01` / `Toftxj8v` 的 UserD（`Uuxbgvbt`）会话内继续验收 Agent Bubble。单次草稿保存先因关系路径错误失败；失败后只读确认本人当日列表为空。随后仅发布目标关系 `p2_request_lines`（`request_id → request_id`），没有同步全局 tableDesign 或项目 outbox；再次只调用一次保存草稿，接口返回 `OK`，父单状态 `draft`，一条明细。本人申请页和 Bubble 查询分别独立回读唯一同一申请，均为 1 条。
- 只读调用应用内已发布的“我的每日申请量（P0统计）”，GET `/dde/run/a9079625d46f992f9cd2de`。接口实际过滤 `scope=current-user`，SQL 以 `__session_user.userCode` 绑定申请人；日期为 `[2026-10-12,2026-10-13)`、`reviewState=all`、`Asia/Shanghai`，统计 `sum(quantity)`，单位升。返回 1 组、`truncated=false`、值 1；Bubble 以真实 `dimensionValue/value` 返回生成柱状图卡片，浏览器画面已确认图表实际可见。
- F08 参数补齐/单次 POST、本人读回、按页面/能力来源回答应用业务范围、导航卡片（按实测页面 ID 生成并打开）及统计图表通过。应用能力目录没有已授权待办/任务列表，也没有本人草稿更新/撤销能力；撤权后重新发现仍未验。当前目录把审批接口限定给 UserB，等待其独立登录；没有审批、发货、扣库存。F08 与 B15 均不提前标完成。细节见 [F08现场记录](field/f08-b15-testont01-20261012.md)。

## 2026-10-12 F06 审批账号与已发布接口预检

- 5173 用户管理只读目录确认在职 UserB（`Uscubjwi`，测试审批人）具有“本体验收审批人”及“OA测试-审批人”角色；未重置凭据或尝试切换账号。Bubble 发布目录确认 UserD 的草稿提交 API 仅接收本人 `requestId`，新建流程但不扣库存；通过/驳回均使用平台真实 `nodeInstId` 并绑定 UserB、禁止自审，驳回后不可修改/重提。接口为 POST，不属于 PUT/DELETE。
- 流程目录只读描述流程标识 `de59e0c34e0e`、待办节点 `review/N`。提交能力所绑定流程/节点版本、通过/驳回业务状态枚举和完整响应 schema 未披露；没有调用接口、办理审批或读取旧审批实例。F08 草稿仍未审批。
- F06 应独立建立两条申请分别通过和驳回；需要 UserB 的独立登录态。收到该会话后，先只读核对本人的实际待办与 `nodeInstId`，再按固定 UserB 身份分别办理，并读回流程节点与业务状态。详见 [F06预检记录](field/f06-b15-testont01-20261012.md)。
