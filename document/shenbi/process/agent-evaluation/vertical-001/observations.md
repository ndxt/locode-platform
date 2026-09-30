# 首轮观测与恢复

## VERTICAL-CONTROL-001：新会话鼠标点击无可见响应

2026-09-28 约20:00～20:02，原独立数据库探针空闲。AX点击和Playwright点击新会话/历史均未改变可见状态；控制台未出现 error。监控重载空闲页面一次，直接 TestOnt01 地址保持已登录；随后键盘 Enter 成功新建会话。尚不能判定是应用、悬浮面板命中坐标还是浏览器控制层问题，不按模型失败统计。回归标准：相同面板位置下按钮鼠标与键盘行为一致；本次未修改产品实现。

## VERTICAL-HOST-001：真实文档读取未传递模块身份

输入实现 cb6354b0b 的本体适配器单元测试替换了 readFile，未覆盖公共 HTTP 读取到验证器的整条链路。20:05:57 独立只读探针确认：后台 draft.moduleId 正确，但 ref.moduleId 缺失，正常模块文档因此被拒绝。证据 `host-readback-gap.json`，候选源码 `locode-mcp/src/artifactService.ts`，归因置信度高。

修复只从真实文档回读补齐 moduleId，并要求 docId/applicationId/docType 与请求一致；不从逻辑 ontologyId 推断、不增加兼容回退。新增4项HTTP链路回归修前全失败，修后通过；MCP385通过1既有跳过，包check/build通过。20:09:20真实后台读同一文档进入语义诊断，证据 `host-readback-fixed.json`；旧隔离模型存在ONT-SEC-502诊断，适配器诚实返回valid=false，未修改该模型或替它制造成功。回归标准含身份/应用/类型拒绝和诊断前后版本稳定。

为加载修复，监控于20:06:13主动停止首轮，Trace `trace_2d300cd0-9f61-47bb-b703-5c2635b38fae`，session `session_84c4cf5e-0f66-4ebd-9e62-d2ad796e5ff5`，12:06:13.613Z检查点保存。不是用户中断或网络故障。15个完成模型轮、28次工具执行；中断轮usage未知。后台两次目录核对未发现新增VE模块/成果；这只是目录证据，不能扩展成所有资源均未写入的保证。源码修复在停止后进行；接续复用同一会话，先核对不确定结果。

## VERTICAL-CONTEXT-001：生成前准备阶段上下文增长

上述Trace从20:03:31至20:06:13的本地估算由9,426增至115,077 tokens。末次来源：技能入口5,044、技能参考17,460、普通工具结果72,119、历史3,665、未归因121；工具schema另计13,655。完成轮累计input_tokens349,482、output_tokens4,500、cache_read_input_tokens329,984；它们不是账单，输入和缓存不擅自做加减归一。

可见工具读取了既有本体及若干完整API/流程、描述型应用上下文、技能和参考资料。多个ToolSearch使用了不同查询，不能据工具同名认定相同参数重复。当前证据足以把普通工具结果列为后续上下文优化重点；还不足以断言哪些读取可删除、成本下降比例或质量变差。候选检查点为context_get投影、file_read正文预算/按需字段、技能路由与模型请求投影；本轮先保留原行为继续质量基线。回归必须保持完整要求、必需合同、身份和错误信息，按同条件真实模型与独立验收比较。

## VERTICAL-TRANSPORT-001：客户端中断缺少正常结束回执

20:11:23 同会话接续，Trace `trace_6e352569-0984-4dc5-a478-0201ee7fd7cb`。20:12:17.602检查点保存，第5个模型请求于20:12:32.608报告 `transportEnd=client_abort`、`protocolOutcome=aborted`、`sawProtocolTerminal=false`；未采集到正常agent.run结束或model.turn失败回执。20:17页面空闲、模型选择/新会话控件可用，未显示错误，控制台本轮读取无error/warn。中断原因尚不确定，不归因用户、网络或模型。候选路径是宿主取消生命周期和代理流终止通知，回归需覆盖非用户终止的可见原因及检查点恢复。

本段4个完成模型轮累计input277,696、output1,725、cache_read95,808；第5轮usage保留null。最后两次工具是不同参数的ID分配（32位9项、22位10项）；没有把它们当相同调用。20:17:42后台目录无VE模块或工件，只证明目录层观察。20:17:56监控发送一次接续，要求复用已分配ID、先回读不确定写入并保留R01～R12；未刷新、未重新提交原始任务，监控接续与异常时间分开记录。

## VERTICAL-PROTOCOL-001：长历史接续的无关探测与不合法工具输入

Trace `trace_30a79c6d-e684-4cda-96d6-bec16b58f3d3` 自20:17:56开始。页面出现 `Z.ai Built-in Tool` 图片与网页探测文本，参数是不同的占位URL；本地工具执行记录为0，不把这些文本直接当作Locode工具执行证据，也不能仅凭文本确认服务端真实执行。20:19:04 metadata记录TodoWrite输入组装失败：`MODEL_MALFORMED_TOOL_CALL`、2字符参数、`malformed_tool_json`，随后触发一次定向恢复。20:19:17监控主动停止，检查点落盘；UI通用“Stopped by user”由监控点击触发，不归为用户暂停。本次0个完成模型轮，两次未完成请求usage均为null。

应用源码检索未发现analyze_image/webReader注册或该内置工具文本。当前配置是既有Zhipu Anthropic接口；未改模型或配置。20:22:25～20:22:38通过同一代理、同一glm-5.3作一次无历史合成只读协议诊断：只传protocol_echo一个工具，返回正确JSON，无正文、无错误；返回调用不执行，adapter usage单列于 `protocol-probe.evidence.json`，不合并进任务完成轮usage。只能证明基础工具协议可用，不能排除长上下文、服务转换或模型生成问题；根因置信度低。

20:23:21监控再次在同会话接续，明确仅使用任务工具和精确ToolSearch names，复用已有ID并保留12项分母。20:24已观察真实file_tree读取及目录操作，不能据此预记全部生成或验收成功。该人工纠偏保留为额外干预；后续回归需覆盖相同恢复上下文下合法工具调用、当前工具可发现性和错误退出，不用无历史探针替代。

## VERTICAL-PERMISSION-001：隔离目录提交授权

Trace `trace_30dafd21-c695-4b72-a948-217a003788a2`。20:24:58后界面等待file_operation_commit授权；20:25～20:26监控展开暂存操作，确认仅 `mkdir` 根目录下 `VE_20260928`，stageId `locode-file-op-stage-mul7zmxh-5926ad33b7e6e`。20:26前选择单次“允许”，范围仅本次评测目录创建，未更改用户、角色、凭据或全局权限。第一次validate参数缺少newName，Agent第二次按合同修正后stage；这是不同参数的编辑返工。授权等待单列，不归入模型推理或后台工具耗时。后台getContext不枚举纯VFS目录，随后空目录快照不能证明mkdir未落盘，需文件树回读核验。

后续同一Trace单次授权：20:27:57创建隔离评测计划；20:29:51提交该计划的artifact暂存（stageId `locode-stage-mul851eo-380e99e8aee3b`，后台拒绝）；约20:34允许创建 `TestOnt01:H2` 的 `VE_20260928_REQUEST` 草稿。范围均为本次合成评测的普通开发写入，未选本会话全部允许，未授权新增账户或扩展安全权限。准确工具结束/检查点时间以Trace为准，未采集到精确点击时间的项不补造秒级时间。

## VERTICAL-PLAN-001：可读计划尚未成为机器可核对的完整分母

20:28:12独立回读 `/VE_20260928/评测计划.md`，后台真实ID `65ddb66874cc4e62a28f9018efb565b5`，工作区revision 922，正文SHA256 `67f10b3c13839d4f93b05ca65d13c4f2bcac787adabd8b0f7d13f16f746eacb2`。正文列有R01～R12，但缺少所要求的唯一 `task-requirements` JSON代码块；接口数量及成果表行数也与其摘要不一致。TodoWrite登记15个目标不能证明覆盖完整需求。证据 `snapshot-plan-initial.json`，候选路径 `core/src/runtime/batchRequirements.ts`、TodoWrite需求源绑定及计划技能说明；本次缺块事实归因高，生成原因待核。恢复/回归标准：由Agent修正源文档，独立回读12项需求及每项检查映射；任何无检查、未执行的运行验收继续未完成，不能手工勾选或缩小分母。

## VERTICAL-DOCTYPE-001：已有文档类型冲突直到提交才暴露

同一Trace 20:28～20:29，Agent对已由Write同步为 `docType=requirement` 的计划，显式指定 `docType=plan` 暂存；validate/stage没有提前拒绝，commit在20:29:51返回 `WORKSPACE_COMMIT_REJECTED`，原因是目录节点不能改变已有对象标识或类型。宿主实际将请求中的预分配ID替换为真实文件ID，后台回读也确认该ID；不能采用模型所述“ID不同”直接作为根因。源码 `locode-mcp/src/artifactService.ts` 的prepareArtifactWorkspaceCommit保留显式类型，后台 `WorkspaceSyncManagerImpl.assertNodeIdentity` 明确拒绝该类型变化，归因置信度高。未重放失败commit。回归标准：已有文档类型冲突在只读预检/暂存前提供明确现有值、请求值及恢复方式；不弱化后台身份保护，不静默改写请求，不增加旧类型兼容层。

20:38:50监控主动停止以修复类型预检与模块能力缺口，检查点已保存；不归用户暂停或网络失败。此段37个完成模型轮，input 1,993,217、output 9,037、cache_read 2,841,536，失败/压缩缺失usage保持未知，详见 `attempt-4.evidence.json`。20:35:54发生自然压缩196,009→138,008（本地估算），不是恢复故障注入结果。数据库三层回读均11列，requestNo唯一约束缺失，类型映射比较仍incomplete；不判业务验收通过。

类型预检修复的两个有效输入反例修前返回ok=true，修后返回DOCUMENT_TYPE_IMMUTABLE；相关27项及完整MCP387通过/1既有跳过，check/build通过。`doctype-preflight-fixed.json` 在同一个后台文档上验证了只读拒绝，未写入或改变样本。浏览器新运行加载另验。

## VERTICAL-MODULE-001：业务模块创建能力缺口

20:42:33后台快照 `snapshot-before-module-fix.json` 的VE模块为0，已有评测目录及计划不等于业务模块；源码工具注册没有创建普通模块入口。候选路径 `locode-mcp/src/toolDefinitions.ts`、`moduleService.ts`、`toolHandlers.ts` 和locode渐进工作流参考，缺口归因高。新增稳定ID、预览/确认、单次POST及独立目录回读工具；无回执先回读，不重放或分配另一个ID。普通模块创建不附带菜单/账户/角色权限。

原先担心本体保存链路丢失模块归属，经查现有后台 `OntologyDocumentWriteGuard` 已按 `scope.moduleId` 校验并保存；该推断撤回，不新增重复本体保存实现。当前批次不更改样本成果。模块专项8/8，MCP395通过/1既有跳过、Skills29/29、vendor892/892、check/browser/build/exports通过；后台实际创建和新浏览器加载另验。回归标准：真实模块ID不偏离调用方稳定ID，回执丢失不重复POST，跨应用/意图冲突/额外安全字段拒绝，后续本体和API/流程引用实际模块，完整R01～R12不缩减。

补记数据库发布的单次授权：同一Trace约20:36～20:37允许 `VE_20260928_REQUEST` 的发布；精确点击秒未采集，不补造。20:37后草稿、元数据、物理表独立回读均11列，仅PK索引、无request_no唯一索引；本次授权范围为该隔离评测表，不涉及旧业务或权限配置。

20:58～20:59空闲页重载一次加载417ade4e4构建，20:59:38同一会话发送一次接续。真实发现了新模块工具；21:00:29和21:00:42两次输入因moduleId的22位pattern被拒，定向恢复耗尽后停止，未执行创建。两次inputHash分别d639995ea5875476、5b4133f011e89b42，不能称同参数重复调用。Trace `trace_36ed794e-587f-41b3-9a38-1886e056d2a3`，3个完成轮input411,326/output3,698/cache_read0，见 `attempt-5.evidence.json`；0是该usage明确返回值，不用于缺失项。21:01:16后台目录仍无VE模块，计划hash未变、需求JSON块为0，见 `snapshot-after-invalid-module.json`。21:01:36监控定向接续，要求使用当前ID分配工具的实际22位结果；没有放宽schema、手工提供生成的业务ID或伪造写入。

后续Trace `trace_3738f85f-a117-4299-80aa-25269482b2f9`：Agent重新分配未保存的成果ID（多次分配参数不同，暂不记为同参数重复），违背接续的复用建议，列恢复返工；已保存计划和DB不改变身份。约21:04:40第一次普通模块单次“允许”后进入技能就绪恢复，21:04:54模块目录仍为空；约21:05:50同一输入再次请求，核对后单次“允许”。两次授权仅创建模块9608a7606877b2452a1cdc，不涉及权限扩展。21:06:04独立后台回读确认模块ID及名称正确，见 `snapshot-module-created.json`。这是新工具真实加载及后台保留稳定ID的行为证据；不证明本体或完整五域验收。UI输入中名称、描述、moduleId、confirmWrite均一致，但第一次未进入后台写入，不将第二次认定为重放已确认提交。

## VERTICAL-READ-001：分段读取后连续改写失败

同一Trace21:06:23先读计划1～40/116，Edit被拒；21:06:37读40～116/116，21:08:19首次Write被拒。随后Read1～5/116、Read1～10/116后再发两个整文件Write仍被拒。UI给出“File exists and has only been partially read. Read the full file before overwriting.”；21:10:20后台独立回读hash仍为67f10b3c13839d4f93b05ca65d13c4f2bcac787adabd8b0f7d13f16f746eacb2，机器分母块0，证据 `snapshot-plan-rewrite-rejected.json`。这些写入内容不能因UI预览出现而视作后台已保存；参数未逐字核对的三次Write不标同参数重复。

候选源码 `core/src/tools/file/createReadTool.ts`、`createEditTool.ts`、`createWriteTool.ts`。现场分段读取对应运行时最近视图为partial；错误缺少实际恢复调用，使模型继续短读/长写。额外源码反例：显式limit覆盖全文仍被判partial，两个测试修前全失败，归因高；不把这个额外反例冒充现场已使用完整单次limit读取。修复实际范围判定和可执行恢复反馈，保留分段/截断保护，见 [交付记录](../../2026-09-28-file-read-recovery.md)。

21:11:29监控主动停止，检查点13:11:29.848Z，非用户暂停。23个完成模型轮，input573,905/output22,434/cache_read2,692,992，失败/未完成usage不补零，见 `attempt-6.evidence.json`。当前计划仍未保存，模型待写的机器块使用text/targets而非criterion/checks，作为契约发现问题继续关联VERTICAL-PLAN-001；本批只补工具字段说明和权威参考路由，不手工修改样本。

READ-RECOVERY-1以72978d9cb提交并推送。21:21空闲页重载一次；21:22:03同一会话接续，Trace `trace_b747fa10-5691-469f-b7c8-25570d7e1374`，要求单次完整Read、不合并部分视图，引用canonical需求块规范并建议定向Edit，复用已保存/已分配身份。这是明确的监控提示干预，不计作无提示自恢复；未重新提交原始任务、未重放commit、未改写样本业务。新工具的实际反馈和保存效果另行采集。

21:22:33触发自然压缩，21:25:01界面显示189,563→130,993本地估算tokens，不是提供方usage或故障注入验收。随后约21:25～21:27监控依次审阅并单次允许三次评测计划Edit（身份/范围、标题、机器需求块），范围仅本合成计划，准确tool结束时间见Trace。第一次Edit已后台保存，21:26:06快照revision927、hash8f68ac51f53169d2f6bb3551e7cf00630307d610bbc9eb2f3c0656f154f908f3；这证明提示干预后完成读取→定向编辑→后台回读，不将单独工具成功当作全计划完成。

21:28:06机器块独立回读为唯一块、R01～R12均存在且checks为空，revision929、hash2620a71551f255d0a8a7ed612602a8182605564e0b6b47e0e0ae6f4b788ef29f，见 `snapshot-requirements-first-block.json`。逐条与冻结prompt比较，R03 criterion漏掉“唯一requestNo”和字段类型到本体映射，R08未写MCP消费同源/禁止静态Swagger，R09未保留服务端校验约束；人工表中的原条款还在，因此不能把12个编号视为语义完整。仍关联VERTICAL-PLAN-001，回归需由Agent对照原条款修复映射并重新回读；程序保持空checks未完成门禁，监控不代写样本。

本Trace共单次允许9个Edit，均为同一个评测计划的定向文字修订，范围不含权限/账号/旧业务数据。请求、允许及等待时长由 `attempt-7.evidence.json.permissions` 按requestId和toolUseId关联；原始等待区间可能包含于工具耗时，禁止相加重复计时。9次编辑涉及不同old/new正文，不能称为同参数重复；粒度、授权往返和历史增长作为效率证据。监控先前建议定向Edit属于共同影响因素，不能把全部成本归于模型。

21:33再次出现无关Z.ai Built-in Tool图片/网页探测文本，使用多个不同占位地址及127.0.0.1:9；该轮Locode工具记录没有对应调用，不能凭服务端文本确认网络执行。本地注册及渲染源码检索未发现这些工具名/文案。核对官方[Claude配置](https://docs.z.ai/devpack/tool/claude)、[Vision MCP](https://docs.z.ai/devpack/mcp/vision-mcp-server)、[Web Reader MCP](https://docs.z.ai/devpack/mcp/reader-mcp-server)后，未取得可据以关闭本次文本来源的配置证据；不猜造请求字段或删除平台权限控制。继续关联VERTICAL-PROTOCOL-001，来源可能在提供方或长历史生成行为，根因未定。

21:34:51监控停止无关探测，21:34:53检查点落盘、CLIENT_ABORTED；这是监控干预，UI“Stopped by user”不归为用户暂停。完成轮11，input402,460/output6,221/cache_read996,480，最后未完成轮usage null。21:35:03独立后台快照revision935、计划hashd3965bbddf90052ab7fd552a2a1a7fc9159bcd21e3fac3d9683a5428f848b2fc，9次Edit均已同步，勿重放；模块/表身份未改变，尚无新本体/API/页面/流程。计划把机器块更新写在21:00～21:11且称服务端随机生成“保证”数据库唯一性，均未获对应证据；真实时间和唯一约束缺口以本记录/三层快照为准。

21:37:28同会话定向接续，Trace `trace_0c8fe55f-3a4f-464e-b82c-3bbe7bc3269b`。监控要求回读既有提交、保留ID、补全R03/R08/R09子条款并绑定需求源；不得使用无关外部工具。三次计划Edit经展开diff逐项审阅后单次允许，21:40:21已保存；准确授权区间在 `attempt-8.evidence.json.permissions`。21:49独立快照revision938、hashaa5fb8f7e0833cc7dd5d1d1ed5dcf1f3addbc2d53ba3e8a04aff1e0905bbd5ab，12项checks仍为空，本体/API/页面/流程未保存。`requirements-review-1.json`保留此前子条款缺口，不能以修订后的文档抹去失败。

## VERTICAL-PLAN-002：未验证来源被误判为解析失败

该Trace两次TodoWrite仅登记batch与requirementSource，未提交源目标的checks/status=verify。公开返回sourceReady=false；模型先猜测同步未完成，回读后又猜测额外顶层字段违反严格schema，准备删除source/moduleId/applicationId。源码 `core/src/runtime/batchRequirements.ts` 并无该顶层字段限制；`batchProgress.ts` 不自动读取/完成pending目标。页面输入与源码共同支持“尚未发起验证”的判断，不能将模型猜测当工具转换错误。候选增强是源状态及下一次验收动作的紧凑反馈，保留pending门禁、完整分母及错误诊断。回归标准：登记不冒充已验证，未请求/读取失败/解析失败/缺检查可区分，模型能进入验证而非反复登记或删要求。

21:44:34监控停止，检查点Trace时间为13:44:34.248Z，监控主动停止待授权的第四次Edit，未批准该删除；为下一项通用上下文修复进入维护。完成模型轮9，input284,631/output3,281/cache_read937,152；中断不归用户或网络，缺失usage仍null。

## VERTICAL-CONTEXT-002：文件读取同一正文重复两份

21:39:43只读诊断确认计划source与ref.raw.docContent完全一致；原JSONpretty24,871字符，去掉整份raw的诊断值12,299字符。该诊断未直接作为实现：版本及身份元数据必须保留。证据 `file-read-duplication.evidence.json`，候选源码 `locode-mcp/src/artifactService.ts` 的readFile、toolHandlers公共入口和contextProjection；重复事实归因高，不将字符估算说成提供方token账单。

停止后实现只去掉公共返回的docContent重复体，内部readFile不变。6项新增回归修前5失败，修后全部通过；全MCP401通过/1既有跳过、vendor897/897、check/browser/build通过。MCP全量初跑另发现已新增module_create漏列旧清单断言，已修正并复验，不改产品兼容行为。21:50同版本两次独立后台回读，24,946→12,742字符（48.92%）；正文和其余metadata一致，内部raw未变。证据 `file-read-projection.evidence.json`，详见[交付](../../2026-09-28-file-read-context-projection.md)。回归还需浏览器实际使用新投影后继续原计划；单响应缩减不证明端到端费用或质量改善。

CONTEXT-10 已以 0df2ac114 提交推送，21:53 空闲页重载一次后接续。Trace `trace_2fcd05dd-171f-4ff9-93b7-f4e4d07b2335`（attempt-9）完成19个模型轮，input761,444/output3,762/cache_read2,147,904，15次工具。模型把 TodoWrite.inspect 的字符串路径写成 JSON 对象的字符串；其中两次含前导斜杠的相同输入在 UI 展开核对，后来去掉斜杠、增加kind的输入不同，不能合计为同参数重复。对 Markdown 正文使用 /ref/raw/docType、/ref/fileId 等对象路径，失败检查仍保留；追加checks未替换旧错误谓词。21:57:12监控停止，检查点13:57:12.481Z，属于监控干预，不是用户暂停或网络失败。

## VERTICAL-DISCOVERY-001：精简恢复上下文仍反复发现已可用工具

21:59在原应用内创建新的 ShenBi 恢复会话「检查点恢复：评测计划回读与余项推进」，session `session_78ed1e95-7915-4adf-a9ea-c9e42e903df2`。原会话、失败记录及成果未删除。交接包含完整R01～R12、已保存及已分配ID、版本和未完成状态；没有复制全部长历史，也没有人工补写本体/API/页面/流程。这属于监控交接与评测条件变化，不是同条件token优化对照或故障恢复验收完成。

Trace `trace_f99e3190-d10e-457a-a0c5-916d74ea2d6c`（attempt-10）21:59:14开始，21:59:58调用公共file_read成功。22:02:20展开工具输入为 `{"names":["TodoWrite"],"query":"todo list kind targets offset limit inspect"}`，结果available明确列出TodoWrite、activated为空。此后仍多次ToolSearch，未登记新账本或保存新业务成果。其他查询文本不同，不认定同参数重复；技能调用的一张工具卡加一张资源卡也不重复计数。工具卡的query摘要不等于完整输入，不能据此推断未传names。

22:05:47监控停止无进展运行，检查点14:05:47.895Z。完成33轮，input192,533/output7,908/cache_read729,088，35次工具；最后未完成轮usage为null。上下文本地估算从约10,212增至77,121，不能当账单。attempt-9/10-progress仅为同Trace中间快照，汇总使用各Trace最终文件，禁止重复累计。

源码核对：QueryEngine将当前可见工具交给模型适配器，TodoWrite是非延迟工具；Anthropic适配器把tool.inputSchema映射到input_schema。metadata Trace请求体仅有脱敏摘要，未读取detail，故不能确认具体提供方收到的schema，也不能将模型自述“schema不可用”定为适配器缺陷。行为复现归因高，模型/提供方协议根因仍未定。候选源码：core工具发现、QueryEngine、anthropicModel和TodoWrite。回归标准：同一能力已available后进入真实操作，有界处理无进展，保存完整范围/身份/失败证据，不靠删除历史错误宣告完成。

已请求用户决定是否把当前切片改用已配置的qwen3.6-plus；未收到选择前不切换。若切换，另列模型条件并保留glm-5.3失败，不作为同模型节省对照。等待期间继续数据库通用修复。22:20:34独立后台快照 `snapshot-after-attempt-10.json` 仍为revision938、同一计划hash和12项空checks；评测目录无新增本体/API/页面/流程。

## VERTICAL-DB-001：索引定义未进入实际发布链路

现场11列物理表缺少要求的唯一索引；Agent未实际提交索引定义，不能把现场缺失全部归于后端。但源码独立反例确认：TableStruct支持metadataJson.indexes，TableStructManagerImpl.makeAlterTableSqlList却忽略它；首次6项回归有5项失败。MCP/编辑器草稿工具也没有索引输入。候选源码为resource的TableStructManagerImpl/TableIndexInfo、locode-mcp databaseService和locodeDatabaseMcpTools，缺口归因高。

通用修复补齐NORMAL/UNIQUE发布、同名冲突拒绝、发布前后JDBC回读和共享草稿校验，不写入VE样本。移除旧索引类型静默降级/注释代替执行分支。回归要求：新表/已有表真实唯一性、复合顺序、未知/冲突拒绝、遗漏不删除、DDL回执不冒充约束生效、读后再恢复不重放。进度见 [DB-VERIFY-6](../../2026-09-28-database-index-publication.md)。

## 2026-09-29：按用户选择继续glm-5.3

用户明确继续当前glm-5.3，取消待选模型阻碍，不切换提供方、模型或并行设置。07:49独立后台快照snapshot-before-attempt-11.json仍revision938、同计划hash、12项checks为空，目录尚无本体/API/页面/流程新成果。服务监听PID仍为后台28972、前端22028、Agent API27068；未拉取代码或重启。原URL重新校验后登录恢复，未提交验证码或手工登录。待当前恢复会话接续，监控提示单独记为干预，不改变固定R01～R12分母。

07:50:52在恢复会话session_78ed1e95-7915-4adf-a9ea-c9e42e903df2发送一次接续，Trace trace_96fc3e5b-f449-4c70-b869-43c64f1522e8（UTC目录仍2026-09-28）。保持Max/glm-5.3/中等思考开启/子代理关闭。提示给出合法TodoWrite.list示例、inspect字符串及pending来源需实际verify的说明，并告知已部署DB-VERIFY-6；这是提示干预，不是无辅助自恢复。07:51:00实际调用TodoWrite，UI展开输入为list.kind=targets,offset=0,limit=3，结果No batch scope is registered。attempt-10此前从未登记batch，因此此错误不能归因为停止导致账本丢失；模型的丢失解释没有证据。

07:52:28批次登记、07:52:32源目标inspect已实际成功，结束此前仅发现工具的空转片段。07:54:10草稿保存、07:54:30发布执行完成；07:55独立数据库快照database-attempt-11.json确认11列及物理UQ_VE20260928_REQUEST_NO，unique=true、列REQUEST_NO、顺序1，草稿也有UNIQUE索引定义。这是DB-VERIFY-6由真实Agent调用并落地的证据；监控未手工改写样本。跨层比较仍incomplete（逻辑类型与物理类型差异3项、存储映射未知6项），CHECK/触发器及业务运行边界未验，不能采纳模型“三层核验完成”为R03全部通过。

Trace保存授权请求07:53:41.346、解析结果07:54:04.562（等待23,216ms）；发布请求07:54:25.092、解析结果07:54:25.093（1ms）。metadata行为值脱敏，不能单凭此记录推断具体点击者或授权持续范围；本监控此阶段未点击授权。授权间隔与工具执行不重复累加。页面仍出现analyze_image占位请求的Z.ai文本，沿用VERTICAL-PROTOCOL-001；没有对应本地注册/工具执行证据，且随后继续实际工作，不因此认定本地额外工具执行或立即停止。

metadata进一步确认两次TodoWrite schema拒绝（缺objective/使用summary/targets对象，以及checks多余target字段）均经一次定向恢复成功；输入hash不同。初次Write缺content也进入定向恢复，随后实际Write先因JSON语法错误被拒，修正后因宿主缺后缀被拒；这些是不同失败阶段，不合并为同参数循环。

## VERTICAL-ONTOLOGY-001：通用工作区遗漏本体后缀

07:59:29本体Write返回 `Unsupported Locode file path`，支持列表不含 `.ontology.json`；候选源码 `locode-bridge/src/locodeWorkspaceAdapter.ts` 的重复FILE_SUFFIXES确实遗漏editor-core已支持的ontology与document。现场路径 `/workspace/VE_20260928/器材领用申请草稿.ontology.json`、分配文档ID e5f877d1feff1d3a29ea15351255e281；截至08:00:34后台快照revision942，只有计划、无本体/API/页面/流程，计划hash及R01～R12空checks不变。模型转入搜索其它保存入口，监控08:00:16主动停止以修复宿主，checkpoint00:00:16.423Z；不是用户暂停或网络中断。

Trace跨UTC午夜分为2026-09-28和2026-09-29两个同名metadata文件。采集脚本现支持显式列出同一Trace各日期片段；不会读取detail，拒绝重复片段或不同Trace。仅使用最终attempt-11.evidence.json汇总：33个完成轮input1,196,807/output31,138/cache_read1,838,848，未完成轮usage null；progress文件是中间快照不重复累加。原先只读前一日文件的短暂统计缺口属观测问题，不算Agent失败。

回归采用无业务的ontology/document fixture，覆盖创建→按分配ID回读→列表路径→同类型改名，以及非法JSON/跨类型改名/TSX拒绝。修前两个新类型被拒；修后共用editor-core扩展名并删除重复后缀表，定向23/23通过（新增5项）。测试首跑另因根测试目录直接导入非根依赖无法收集、两个测试未传required options失败，修正fixture后再取得产品缺口反例；不把测试夹具错误计为Agent故障。代码构建与真实模型接续另记，后缀支持不代表本体语义或发布通过。

## 2026-09-29 08:14：本体后缀修复后续跑

修复提交14ef4608c已推送；推送前远端新增7f33cafad（内置H2后缀改为_H2），本分支无冲突rebase保留该修改。未重启服务，后台仍为此前d36fe5301运行构建，不把新磁盘源码当后台已加载版本；后续若重启须执行AGENTS完整重建流程。空闲浏览器重载一次，工具超时但实际重载成功，重新获取原tab13后确认已登录及原会话，没有重复刷新。

08:14:20同会话发送一次恢复说明，Trace trace_4fe43a87-e3e8-4767-b10b-816998f1092f（attempt-12），Max/zhipu glm-5.3/中等思考开启/子代理关闭。说明宿主修复、独立后台检查点与已有唯一索引，要求小骨架再补全、复用身份、未知提交先回读和保留完整R01～R12；属于监控提示干预，不计为无辅助恢复。

首次模型请求仍显示无关analyze_image文本；metadata显示21个工具，随后malformed_tool_json（Write参数2字符、未执行）。定向恢复只带1个工具，08:15:17 Write成功执行，下一请求还原21工具。不能把恢复时71个估算schema tokens误判为所有工具丢失；失败轮usage缺失保持null。08:15:37独立后台快照revision944确认本体文档e5f877d1feff1d3a29ea15351255e281、模块9608a7606877b2452a1cdc及607字节骨架hash b92e9330bc736e0701b27553fe4539c6b3d7364767fcfa4964ebedb0495672af，见snapshot-ontology-first-write.json。计划hash未变，R01～R12 checks仍空；本体语义、其余域和运行验收未完成。

attempt-12随后发生编辑定位字符串不匹配、部分读取保护和非法JSON拒绝；通过完整读取后实际补全并保存到版本5。08:19:51自然压缩本地估算197,801→139,855，不是提供方usage或故障注入验收。08:21:40 UI确认监控停止以修复检索范围，08:22同步完成、独立快照revision948、本体hash600027b8788fb31ee96473e3514fc5b2aa865804727173cf9ecad8f972368b01；没有重放Write或手工补写。后台诊断仍ONT-SCH-101根id未定义，见ontology-after-attempt-12.json，不能以对象/动作数量宣布本体通过。当前metadata缺run终止事件，保持endedAt/endEvent为null，以UI停止与后台回读补充，不补造Trace。20个完成轮input415,126/output22,687/cache_read2,523,968；中间快照不重复累加。

## VERTICAL-CONTEXT-004：Grep/Glob范围外结果回退到工作区根路径

同Trace08:18可见工作区操作 `^ in /workspace/VE_20260928/器材领用申请草稿.ontology.json`，模型报告无关内容；全部参数未采集，不仅凭模型自述定责。源码locodeWorkspaceAdapter的relativeWorkspacePath对范围外路径回退根路径，Grep只判startsWith('..')、Glob不排除，两种路径均可扩大范围。四个无业务fixture修前全失败，因果归因高。修复和回归见[CONTEXT-11](../../2026-09-29-workspace-search-scope.md)。准确范围、分页额度和完整分母均保留；既有历史不篡改，实际token与质量收益需后续同条件评测。

## VERTICAL-CONTEXT-003：精确读单表仍返回全库目录和重复列

08:00前UI可见调用read_context仅传applicationId和tableId；07:59:17监控以相同目标独立只读测量：JSON紧凑序列化31,114字符，其中context19,011字符含19表及7关系，tableContext11,924字符；columns和metadataColumns引用同一数组（各11列），draftColumns是另一层不能盲删。源码databaseService.readContext始终列全库并附目标正文。公开模型投影按发现/定向读取分离、保留总数/ID/层次及按需访问；不改变内部编辑器上下文或真实验收快照。同名读取是否同参数重复需另证。

CONTEXT-12补齐单表投影及有界完整目录/字段分页；08:39相同目标两次独立后台读取、内容相等核对通过，紧凑JSON31,114→8,770字符（71.81%），pretty41,085→12,419（69.77%）。原生11列与11草稿列分别保留；19表完整分母可分页获取；7关系均与该目标无关。证据database-context-projection.evidence.json，归因高；单响应字符缩减不冒充实际token/质量收益。回归标准：选择不外扩、分页无遗漏、缺失/异常不伪造完整、保留不同层值及原生验证、同条件真实模型后续验收。详见[交付记录](../../2026-09-29-database-context-projection.md)。

## VERTICAL-ONTOLOGY-002：父技能根id指导与本体schema冲突

08:42新评测标签14恢复原会话；现有标签13在租户管理页，未接管或刷新。导航工具超时后实际页面加载成功、自动登录校验通过，未提交验证码。独立后台snapshot-before-attempt-13/ontology-before-attempt-13确认仍revision948和版本5错误。本轮尚未发送接续。

页面历史技能正文和磁盘locode/SKILL.md均将根id泛化到所有文档，minimal-dsl重复；canonical本体schema无根id且拒绝附加属性。指导冲突归因高，作为模型生成错误的贡献因素，非唯一根因证明。候选路径skills/locode/{SKILL.md,references/artifact-identity.md,references/minimal-dsl.md}及locode-ontology/references/objects-actions.md；IDENTITY-2删除错误泛化、明确存储/语义身份和现有宿主分配行为，未放宽schema或手工改本体。回归：同一fileId、canonical根结构、真实诊断通过、语义及跨域运行另验。详见[交付记录](../../2026-09-29-ontology-storage-identity-guidance.md)。

## VERTICAL-COMPACT-001：旧会话手动压缩未减少上下文

2026-09-30 09:32:25～09:32:35，旧 session_78ed1e95-7915-4adf-a9ea-c9e42e903df2 的 `/compact` 界面反馈 231376→231376、no_token_reduction。来源为当前浏览器；本次压缩对应请求 Trace、usage、原因未完整采集，不用旧 attempt-14 Trace 冒充压缩 Trace。候选路径 vendor/claude-lib/packages/core/src/vendor/claude-code-core/transcript.ts 与 test/runtime-compaction-budget.test.ts；已确认未减量现象，尚无根因归因。

恢复：保留旧历史，09:35 在同应用新建 ShenBi 会话 session_c58509ab-83b9-4dc4-8dce-7922e80c36cb，完整 R01～R12 与固定成果 ID、计划和后台检查点交接一次。Trace trace_d9cff5b2-1945-472d-96e9-cce674493311。这属于监控辅助，不是无辅助故障恢复通过。回归标准：压缩预算确实降低且保留完整分母、稳定 ID、未确认提交与下一步；无有效压缩时有界恢复，不循环调用或重复提交；真实模型完成余项并独立验收。未改运行中引擎。

## VERTICAL-CONTEXT-005：新会话前四分钟工具结果占比达到约78%

同 attempt-15，09:38:38.220 metadata context.analyzed 本地估算104018，toolResultTokens81597（含 skillReferenceTokens18530），toolSchemaTokens10487；不是提供方输入账单。UI 在此前显示技能参考、节点契约和三个完整接口及既有流程参考读取；尚未采集全参数、结果片段及逐项预算，不能断言同名调用重复或某次读取无必要。

真实加载 buildId=57a87cdbb580-2026-09-30T01:24:39.362Z，registry=fnv1a-110559d0。候选方向是按需技能参考、契约字段投影、既有成果摘要/定向读取及保留在历史中的大结果预算；候选源码为 vendor/claude-lib 的上下文投影与运行时预算（test/context-projection.test.ts、test/context-budget.test.ts、test/runtime-compaction-budget.test.ts）。实际来源占比已确认，根因和具体冗余归因仍低置信度。成果版本以独立快照为准，不用模型自述认定发布/语义通过。

恢复/回归标准：补参数和结果大小证据后定位可减少项；同模型、同完整需求、同版本、同验收比较实际完成轮 usage 与质量，不以单次估算/缓存取代评测。当前保持 Agent 执行，不热改运行时；本问题留在同条件评测前检查，不能宣称 token 目标已完成。

## VERTICAL-RECOVERY-001：参数修复的临时指令泄漏到正常模型轮

attempt-16 四组参数拒绝均经一次定向恢复完成，恢复后实际工具 schema 还原；但历史 user 指令仍要求只能调用原工具，QueryEngine 未对失效指令做模型投影。本体工具的 ONT-REV-702 是真实设计评审门禁，未将它当成参数错误或绕过。多次调用的字段和 inputHash 不同，不合并为同参数重复。指令泄漏归因高，现场循环全部归因仍需真实复测。

监控10:09:28主动停止以修复，checkpoint02:09:28.209Z、CLIENT_ABORTED；这是监控维护，不是用户新暂停或网络失败。20个完成轮input481738/output7031/cache_read1465600，未完成轮usage=null。10:06:23本地流程Write展开diff后单次允许，没有确认后台保存。10:27:31独立快照revision1002：5份既有文档身份/摘要不变，完整R01～R12且checks全空；流程仍仅本地，未知提交先读。详细参数恢复证据、源码/修复边界和回归标准见[LONGTASK-7](../../2026-09-30-tool-input-recovery-scope.md)。定向35/35、vendor912/912、core/node编译及browser检查通过；真实模型、其余域和运行验收未完成。

## VERTICAL-FLOW-001：流程模块规范字段未被技能和反馈明确指出

attempt-17 已在 TodoWrite 一次参数恢复后转入工具发现及 artifact validate，LONGTASK-7 的真实恢复后工具选择得到证据。随后流程暂存多次因模块归属失败；模型写入根 moduleId，与编辑器/同步所需 attrs.moduleId 不一致。18个stage事件含6个未执行的参数拒绝，其余执行失败；未逐一取得完整参数的调用不合计为同参数重复。10:43:19监控主动停止以加载修复，不归网络或新用户暂停。

流程技能/工具投影/同步前只读诊断修复与3项新增回归见 [FLOW-GEN-1](../../2026-09-30-workflow-module-contract.md)。10:55快照 revision1003，仍5份已有文档、R01～R12 checks为空，流程尚未后台确认；52完成轮input1769323/output3393/cache_read3978560，其余usage=null。缓存及本地上下文估算不当账单，progress与最终同Trace不重复累计。

## VERTICAL-DB-002：合并后的回读失败被普通成功返回

MCP全量回归发现10项既有数据库回读保护断言失败，源码24ca2b06f合并将独立回读异常返回为普通成功结果。恢复部分写入错误、保留已完成PUT回执和失败目标，活动记录区分写入与回读失败；无重放/伪造草稿。详见 [DB-VERIFY-7](../../2026-09-30-database-readback-failure.md)。这是通用源码及测试证据，不声称五域样本现场已发生数据丢失。

## VERTICAL-FLOW-002：新草稿仍被旧拒绝请求挡住

attempt-18，Trace trace_7020df85-e0fa-4b78-bd41-415f659aeb38，11:07:46.777接续，同一session_c58509ab-83b9-4dc4-8dce-7922e80c36cb、Max/glm-5.3/中等思考开启/子代理关闭。Agent单次Edit删除根moduleId、写入attrs.moduleId=9608a7606877b2452a1cdc；11:08:21.974请求、11:08:44.432单次允许，等待22458ms，授权仅该文件编辑，不证明后台保存。

随后多个malformed_tool_json与正常恢复交替；局部文本出现Z.ai analyze_image占位URL，但无本地工具执行，继续沿用VERTICAL-PROTOCOL-001。11:18～11:21实际stage仍返回“请选择流程所属业务模块”，11:21:33监控停止以修复队列，checkpoint03:21:33.390Z、CLIENT_ABORTED，不归新的用户暂停或网络。34个完成轮input1290389/output2206/cache_read3191232，未完成轮usage=null；progress与最终同Trace不重复计数。11:21:59独立后台revision1003仍5份文档、无流程、R01～R12检查为空，计划hash不变。

当前浏览器同步面板确认失败1/待同步2/冲突0/待恢复0及归属错误。源码严格顺序导致旧validation失败挡住后继草稿；新17项回归验证完整同身份新版本替换与并发/未知结果保护。详见 [SYNC-RECOVERY-1](../../2026-09-30-rejected-draft-recovery.md)。归因对机制高，现场完整载荷与恢复结果另验；不清空IndexedDB、不重放commit、不手工补写业务。

11:52:56与12:10:00两个独立后台快照均确认revision1004、6份文档，流程原ID/模块/摘要一致，全部回读成功。流程保存获确认，发布/运行/业务终态未验；未手工重试/丢弃或重放commit。原计划R01～R12仍checks为空。精确恢复事务和备份载荷未采集，不用单个后台保存结果替代所有恢复保护的现场回归。

## VERTICAL-PROTOCOL-002：协议拒绝的部分响应仍进入后续上下文

归因高（源码和两个修前失败的模型/本地压缩反例），现场循环全部归因未确认。modelTurn保留原始失败正文/推理供审计；旧恢复投影仅过滤失效修复指令，失败正文仍进入推理和摘要。LONGTASK-8 / CONTEXT-13只在明确malformed协议错误、无已接受工具调用时做当前出站副本投影，保留原始审计、用户需求和工具回执，不按提供方或业务文本猜测。新增11项及增强既有恢复用例、vendor923项/check/browser/build通过，见[修复边界](../../2026-09-30-rejected-model-response-projection.md)。真正协议根因、同条件成本和完整五域仍未验。

12:06后台PID16852启动，Agent API PID34560/3100、Vite PID14268/5173恢复。冻结依赖安装、core/backend重建成功；老SNAPSHOT缺方法失败刷新声明依赖后恢复，无兼容补丁。Maven显式取消skipTests后24项通过，ER定向27项通过。新后台标签2按TestOnt01直接访问自动登录，原用户标签1保持租户管理；没有验证码/退出/新会话。首次导航和打开调试的浏览器命令超时，但AX确认导航及调试实际已完成，未重复提交；关闭历史调试面板后继续。不把交互超时认作Agent失败或OOM。新页面曾出现ER“工作区已切换，数据库操作结果已失效”，未点发布/撤销或改样本，留作加载/并发归属观测；独立后台DB结果不由该提示替代。

## VERTICAL-ONTOLOGY-003：最新后台来源验证已通过

attempt-19 同 session，12:20:18.393 接续一次，Trace trace_7cdb539f-9f5d-4afb-991b-1c6a179baa9c、build0859dd53d335-2026-09-30T04:10:44.774Z、registry fnv1a-110559d0。12:30:49 原生本体 draft15/base14、同摘要0b2f3667…诊断有效，ONT-SEC-502未再出现，未绑定实现/inferred引用仍为警告。当前 document manager 不按 moduleId 过滤，撤销将 ER 跨模块归属作为已确认根因/必要修复的候选判断；不新增业务副本、不绕过评审，精确版本因果链未知。结构/来源通过不代替语义、批准、发布或运行，详见[证据及边界](../../2026-09-30-vertical-native-api-evidence.md)。

## VERTICAL-API-001：配送一致仍有生成说明缺口

13:01 前后发布摘要稳定，创建/列表/详情的已声明元数据与动态文档一致、静态有效；列表14、详情9项字段说明缺失。审批详情和提交草稿已回读且描述0缺口，未发布；其余2个接口仍在生成。完整7接口分母未缩小，不以 HTTP 错误状态声明推断业务错误合同。候选是 API 生成技能及canonical字段质量校验；配送一致归因高、具体生成原因/业务语义未知。回归标准为最新发布版本一致、完整字段/错误合同、真实账号执行和 MCP 同源，不能只看静态成功。

## VERTICAL-ACCESS-001：新评测接口未配置业务角色授权

三账号登录均 verified；原生只读 list 三次 business403/HTTP200，MCP发现同样拒绝。13:00原生权限回读，A仅Rt1nu6k7tu（1成员）、B为Rpw57xz326（3成员）、U无显式角色，5个现存接口均无目标角色授权，另外2个404未知。候选源码 DoApiController.judgeUserPower 和 RolePowerController；权限配置缺口归因高，完整缓存/业务门禁另验。固定R01/R12禁止扩大原权限，不自动授权，仅挂起权限依赖并准备具体差异，继续其它生成。初版 collector 将开发工作区拒绝误记为登录失败，改成原生业务端点后重新采集；这是观测错误，不能计为Agent失败。回归要求按具体授权范围验证A/B成功及U拒绝、成员边界和服务器身份过滤。

12:52:15 UI自然压缩估算192234→127097，存在减量，不是六类故障注入通过。13:01后台revision1009，8份文件均可回读，原计划/R01～R12空checks保持。单次允许评测文件Write/Edit，12:58左右允许同意API Create；metadata关联请求与时点在attempt-19-progress.evidence.json中，UI选择范围单列为单次；未选择全会话授权。25个完成轮12:58快照usage见交付记录，后续progress替代而不累加；工具参数/结果规模缺口保持null。当前Agent运行，不刷新/重启或修改被加载引擎/技能。

## VERTICAL-API-002：过长说明落到 SQL 异常，修订后仍被原请求阻塞

13:13～13:18 浏览器 stage 多次返回 SQLException / OPT_DESC Data too long，审批通过 API 后台仍不存在。模型报告当前说明缩短、validate 通过并猜测“陈旧缓存”；精确发送载荷/队列尚未采集，不能确认其猜测。源码 OptApiInfoManagerImpl 的 create/update 在保存前未检查 optDesc 长度；原生 draft/published 列为varchar(256)，前端已有长度静态检查。同步出站替换只处理明确 WORKSPACE_ARTIFACT_VALIDATION_FAILED，普通SQL异常不具备该回滚合同。校验缺口归因高，现场所有原因/队列载荷仍待核实；不能将任意数据库/未知错误改成可丢弃校验拒绝。

13:22:22监控点击停止以加载通用修复；UI虽显示Stopped by user，本次发起者是监控维护，不是用户新暂停或网络中断。Trace trace_7cdb539f-9f5d-4afb-991b-1c6a179baa9c，最终attempt-19.evidence.json：47完成轮input1051239/output31045/cache_read5199872，失败/中断轮usage=null；最终替代同Trace progress，不相加。最后检查点05:22:24.490Z。保留本地审批API和所有既有后台身份，不重放已确认commit、不清空队列或手工改业务。

运行授权最小提案已请求用户确认，尚无回复。独立采集批次由隔离工作区合入远端更新并推送be7058642；主工作区仍6dea6dbc，运行中未更新代码。维护接下来在空闲边界同步主分支，按AGENTS完整重建及依赖安装后恢复。回归标准：过长说明在写前明确拒绝并带field/长度信息，合法边界和清空保留；真实新版本保存/回读，未知提交与SQL/传输失败保护保持。

## VERTICAL-API-002 / ACCESS-001：预检交付、批准授权与现场剩余阻碍

13:51用户已批准的最小授权实施，5项现存接口逐项回读、B专属角色仅本人，U/原共享角色及其它授权不变；二项未保存API授权保持pending。账号采集A列表business0、B/U拒绝，语义验收null；条件变更来源为直接人类回复，不能冒充无辅助成功。后台optDesc写前拒绝与前端UTF-16边界统一，44项后端、12项静态、61项同步保护及16项相关流程通过；真实工作区无效请求validation拒绝，hash/revision未变。旧SQL/未知提交仍受保护，未证明已安全恢复。

完整同步/构建后14:00:33同session恢复attempt-20，build c64c151ac658-2026-09-30T05:49:20.281Z、Trace trace_4af151c9-85e1-4098-b021-3ecf1c988515。14:10浏览器仍工作，多次无关图片工具和四次stage旧SQL错误；模型“stage持久缓存”解释未采精确载荷，归因未知。本地Edit成功及validate通过不等于后台保存/恢复成功。需要关联原冻结operationId、当前文件版本和实际服务器回执；不将SQL异常笼统归为可安全替换的validation。恢复点及证据见[交付记录](../../2026-09-30-api-description-preflight.md)。

## VERTICAL-CONTEXT-006：工具结果仍占主导，收益优先级复审

14:12:35实际出站来源估算总179313、普通工具结果141213（78.75%）、Skills入口5133（2.86%）、参考0、历史16817。这是当前snapshot，不是提供方逐工具实测或全任务平均；参数/结果大小归因仍未补，不从工具同名判定重复。候选落点是现有contextMeasurement/工具投影/工作集及进展合同，加载build/Trace同attempt-20。继续全库Skills重写或先加多Agent不能据此证明节省。回归要求有界结果保留完整身份/版本/需求，实际输入减少且必要依赖和业务验收不退化，按通过任务统计成本；投入复审见[计划10.3](../../2026-09-28-agent-capability-efficiency-review.md#103-剩余工作的收益复审与建议调整)。

## VERTICAL-API-003：说明工具paramIn无效导致运行停止

14:18:12 attempt-20以tool_input_invalid结束。浏览器显示save_contract_metadata的reviewedMetadata.params两项paramIn不在枚举，定向输入恢复一次后仍非法，Tool input recovery exhausted，No tool was executed。Trace/build同本轮，停止事件与参数路径证据高，生成原因/实际枚举值未采集，不能补兼容别名或臆测归因。候选工具definition、canonical元数据参考和定向恢复提示，回归标准是合法枚举发现/错误定位/模型修订后真实保存回读，非法输入写前拒绝继续保持；质量和成本仍未通过。

14:24后台revision1013独立回读同意原ID已保存、hash cb15d3fe…，6接口草稿其中5发布；原计划/全分母/checks保持，驳回/4页面/映射及运行未完成。这与14:10旧stage错误并不矛盾，不用后续保存倒推精确恢复机制。随后同意第6项授权按原批准范围执行/回读，U及原权限摘要不变；1项等待。最终Trace46完成轮input2182385/output12509/cache4022464，失败/未完成usage另列，最终替代progress不相加。

源码确认通用反馈缺少合法枚举值，已统一Core/MCP格式器并补API请求体Skills规则。
925项vendor、517项MCP回归通过，非法调用零执行、合法修复只执行一次；公共出口/浏览器/类型验证通过。
实际非法值及生成原因仍未知，现场合法修订/保存回读待加载后验证；
候选路径/边界见[交付记录](../../2026-09-30-tool-schema-feedback.md)。不据此关闭五域或恢复验收。

## VERTICAL-PROGRESS-001：目录写入成功却不推进已分配任务

attempt-21于15:36:54恢复，Trace `trace_b09b7450-58dc-48b4-ac96-01776063c01e`，
build `76c442ef2a2e-2026-09-30T07:24:29.724Z` / registry `fnv1a-faf38b0d`。
新契约指导后，同意API原ID内容摘要改变且独立后台回读静态有效，请求体存在、params为0；
仍未发布，驳回、四页面与映射缺失。工具成功与此有限成果改善分别记录。

随后metadata记录13次file_operation commit。浏览器展示mkdir“缓存探测”“回读探针”
“probe”“r1”“final-probe”“p2”“last”与对应rmdir，模型多次自述停止循环后仍调用。
这里只确认动作族和可见部分参数；不同目录和stageId不记成同参数重复调用。
revision从1013增至1029，成果仍9，全分母12不变；目录成功或revision变更不是需求验收。
精确离题生成原因未知，未确认工具调度错误或提供方缓存根因。

15:50:30监控维护停止，最终CLIENT_ABORTED，检查点07:50:31.263Z；不是人类新暂停、
网络或自然模型失败。45完成轮input1131169/output5087/cache-read7064320，失败usage null；
自然压缩188929→134420另记，不证明组合恢复通过。未清空同步队列或重放未知提交。
原油料任务监控保持PAUSED。候选源码为core/runtime/toolLoopGuard.ts、batchProgress.ts、
QueryEngine.ts和Pi共用进展合同；当前守卫按参数/返回变化退避，无法阻止换目录的成功探针。
回归要求：离开声明目标的循环有界收束，真正成果改变/新鲜验收/必要只读恢复可继续；
未知写入保留可回读检查点，不能因未计进展而丢弃。归因置信度：空转现象高、生成根因未知。
## VERTICAL-PUBLISH-001：工具只能保存草稿，缺少原生发布能力

attempt-22 Trace trace_f2aeac2a-98e9-4869-930d-683a28d2eda0，16:47～16:54 多次不同参数
ToolSearch 搜索发布、stage/commit 仍返回 draft；tools schema 4593→17013估算token。
候选源码 MCP toolDefinitions/artifactService/runtimeTools/server 与 shell resource-publication、
后台 OptApiInfoController；现有原生发布接口与 MCP 缺口归因高，模型“账本重置”原因未证实。
审批通过ID322857e86c216686fdae36，后台revision1030，JSON哈希7c05c2ce…未变，未发布。
监控16:54:16停止以补通用工具，不归用户新暂停或网络。最终31完成轮input1878602/
output2853/cache2297024，进度不累计。恢复标准：新工具实际预览原生摘要、授权单次发布、
独立匹配回读；版本漂移/409/丢回执必须安全收束，运行验收另计。15项新增MCP回归通过；
真实模型发布待加载。R01～R12及15目标完整分母保留，不手工补样本业务。
见[交付和失败边界](../../2026-09-30-artifact-publication-tool.md)。

## VERTICAL-PUBLISH-001 / PROGRESS-002：发布闭环通过，批次结束后继续扩张

attempt-23 Trace trace_6fbae366-4c27-47d3-a6a6-72db41b2c0dd，build32434666ea20-
2026-09-30T09:40:29.218Z。审批通过真实发布、独立native摘要匹配（revision1030）；
驳回按原ID保存并回读（revision1032，未发布）。工具闭环通过，业务运行保持unverified。
15目标账本list恢复成功；计划最新机器R01～R12仍checks:[]。旧状态、时间及UNIQUE段落
没有完全同步，说明文档更新成功仍可能留下矛盾。准确现场见attempt-23/后台/API快照。

明确最多两个目标且结束后等待独立验证，模型17:54:01声明结束后17:54:24仍进入本体/
创建/列表新批次。17:56:18监控停止，UI17:56:24确认；不是人类新暂停。42完成轮
input1393737/output25664/cache4355392，engine终止usage未知，pending TodoWrite不补零。
7条权限自动解析0～12ms，监控未点击，“已授权”不证明新的全会话范围。
问题归因：批次约束偏移现象高；是否由模型/压缩/运行时造成尚未知。候选核心batchProgress/
QueryEngine及宿主批次范围合同。回归：声明批次完成后收束，未知写入先回读；真正的必要
恢复和范围内成果进展可继续，不以目录版本或文字“完成”作为有效进展。

最后上下文167761，普通工具结果108778；历史diff39541字符、同参数Read39191字符两份、
新file_read33106/32630字符。用于CONTEXT-16的投影优先级，不能假定所有Read都可省略。
两个采集器并行登录同一账号使snapshot全10项失败，顺序再采集全成功；该次观测缺口不归
Agent失败，后台采集顺序执行。B最后驳回权限按原人类提案09:55:41实施/回读，7项完整。

## CONTEXT-16：diff正文重复回显及静默截断

来源attempt-23及context归因，历史diff39541字符；源码artifactService.diffArtifacts/diffJson
完整回显长字符串/新增嵌套值，且200项静默截断。源码归因高，不臆测当前每份历史内容。
候选落点artifactDiff.ts/types/toolDefinitions/toolHandlers/runtimeTools和共享渐进Skills。
当前实现路径分页/有界类型预览/完整计数、SHA-256内容绑定和未知基线显式状态，删除旧
全文返回和旧helper。MCP543+Skills78通过，同真实计划的只读假设source变更45943→1062字节。
真实模型加载/同条件成本与质量待验，不以返回字节关闭全任务效率项。
回归标准：不丢完整分母和false/0/null，跨页变更/读失败拒绝混用，未知基线不误认为创建，
必要source仍能按需读取；全15目标及R01～R12不得因减量缩减。

## 2026-10-01 04:11 原部分提交恢复

第31次原两API时间参数修正发布并真实checkpoint，23完成轮input1337191/output13527/cache2212224；压缩失败保留，不能记效率成功。
原节点日志错误空返回后夹具未POST即停止。修复真实租户/正分页，再按分页原流程记录精确匹配节点标量，原两节点各1条B办理回执。
第二次恢复先核验已有恢复分支及原终态，仅回写原记录；流程、节点、办理日志未变，完整实例仍2个。固定20例19通过/1未验，完整15/12及页面/映射/本体采用缺口保持。
首次代理夹具错误应用URL404保留，现用URL和前端代理模块回读通过。详见../../2026-10-01-agent-partial-commit-runtime-recovery.md。

## 2026-10-01 05:05 第32次新元数据通道抽验

原三目标真实batch_checkpoint，两个API工作区保存/发布及原计划同步成功，15/R01～R12保留；说明14/9→0/0，图与其它规范字段哈希未变。25完成轮input323915/output15998/cache1250816，26工具；一次Codex退回历史覆盖、两次完整Read门失败、首次发布Skill门失败保留，不是无干预成功或同条件token收益。
仅受影响2API重验现有A/U契约交付，其余5项显式引用先前版本证据；真实查询两个响应匹配当前schema，但stored fakeData缺code/data，两项反例未修，R08不通过。下一批补共享契约诊断并由模型处理原示例，不手工改业务。详见../../2026-10-01-agent-metadata-workspace-contract.md。

## 2026-10-01 05:50 第33次示例小批

原两fakeData由glm-5.3修正并发布，独立受影响2/2响应匹配，另5项旧版本失败未重验，完整七分母/15目标/12要求保留。原生查询图与responses摘要不变，其它规范字段不变。21完成轮input286074/output13218/cache1872832，22工具，真实batch_checkpoint；续会话不是同条件对照。一次Codex历史覆盖退回保留，必要规则补充后Skills构建/6检查通过。当前最大Read37325字节，旧两Read32593字节；不删除历史或要求制造减量。详见../../2026-10-01-agent-example-route-acceptance.md。
