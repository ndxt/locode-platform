# Locode Agent 宿主边界

工作模式显示为“助手 / 计划”（Assistant / Plan），内部值仍为 `assistant / design`。
专用计划轮批准 ExitPlanMode 后，由引擎保存工具结果并正常结束；Panel 完整消费运行流，
保存和收尾期间沿用既有 running 限制模式切换，不主动关闭流或自动进入开发。
本轮模式来自既有输入元信息，不据历史模式或旧工具结果推断结束。

子代理原生快照先同步投影到小队与终态卡，显示状态不等待 IndexedDB，也不表示落盘已确认。
宿主将同一 child 的活动快照合并为最新一份待写，最多保留一个正在执行的持久化写入；
终态优先于其他 child 的待写活动快照，终态后的迟到活动不能重新打开原运行。
Max/Mini 均使用当前 session 的 `subscribeSubagents()`；原 stream/Trace/权限事件保留，
不为同一 token 再写一份子代理快照。存储失败保留诊断，不伪造成功或迁移历史记录。

子代理目录和运行回执公开协调器实际解析的默认/有效轮数与执行期限，显式覆盖另列。
Agent、后台通知、List/Wait 复用同一有界结果投影，保留实际状态、错误、文件活动与阻塞信息；
API/Page 专用委派在原工单回执中嵌入该投影，不改变 submitted、nativeSaved 或父级验收含义。
大字段省略时给出字段名，可在同一活动根任务内通过 AgentWait 的 result_field 沿 Unicode
码点分页读取原摘要或结构字段 JSON 文本；未提供字段不补为空数组，也不重新派发子任务。
执行期限不包含权限等待，不能当作整个任务的墙钟承诺；filesChanged 不表示原生保存成功。

API 专用 writer 绑定固定目标、请求响应合同和原子写入基线。最后接受的文件版本须与
实际工作区一致；上下文读取、validate/diff 和修复次数不再作为交付打卡门槛。诊断按需返回，
所选 nodeKinds 用于提供合同资料，不限制增加真实注册的必要节点。此能力不授予原生发布或业务执行。

HTTP API create 工单的已认证上下文还交付内部编译的 `authoringSkeleton` 与 digest，固定目标身份、
模块/路由和完整请求响应/effect元数据，业务节点、连线与结束输出继续待实现。
普通接口创建和修改沿用工作区/工件工具与准确的 Skill 节点合同；非 HTTP 的共享子模块 `S`
使用原生文档元数据，不伪造 HTTP 方法来进入 writer。新骨架不会
替换edit原图，也不会把 HTTP 方法当作effect依据。内部writer的native freshness、CAS及父代理最终验收保持；
上下文只提供准确的Skill URI目录，资料按需读取，不设独立字符数或节点数门槛；
活动工单不按固定时钟失效。
尚无真实模型对照时不宣称token或耗时收益。

Max 与 Mini 的 IDE 模型代理统一启用 `continuous-5-10-20` 网络重试策略。
收到文本、思考、工具参数或搜索进展前的暂时网络故障，在同一次模型调用中等待
5 秒、10 秒，之后每次 20 秒；已有上述输出时保留现有 incomplete 终态，不自动重试。
只有 `message_start` 或调度元信息不算上述输出。重试不重新发送用户
任务，不重放工具，也不批准任何权限。等待状态沿原运行事件显示，原 Stop/中断信号
同时取消请求与等待。该策略不依赖计划正文或是否绑定计划；页面重载仍停止运行，
只恢复原本地会话，不能自动发送“继续”。模型格式、业务参数及权限错误不按网络故障重试。
子代理的网络等待经原小队记录保留独立请求身份与截止时间，显示网络倒计时及当前子任务
停止入口；限流仍单独呈现。宿主重建将未结束的子任务标记为中断并清除活动等待信息，
不能将旧倒计时当作浏览器关闭后仍在运行的证据。

同项目运行中的宿主初始化延期到界面消费链的完整 finally 结束，再应用最新配置；
相同配置、工作区和会话选择不会因 running 状态变化而重建。项目切换、运行时失效
和面板卸载仍会取消旧运行，但先等待会话、运行时及界面消费清理，再关闭 Trace
和数据库。旧工作区适配器同样等待正在使用它的消费链结束。初始化在每次异步等待
后复核代次；取消诊断只记录有限原因和变更键名，不记录配置值或提示正文。

当前会话选择仅在本标签的 sessionStorage 保存会话 ID，按原生登录用户、项目和引擎
隔离，同项目其他标签的选择互不覆盖。面板重建时优先恢复该
确切会话，并继续核对持久记录的 owner、项目与引擎；无效或已删除的指针清除后不用于
恢复；内部或子代理会话也不作为当前根会话恢复。显式历史选择、计划引导的原会话切换
及新建成功后更新指针；删除只清理命中的
选择。新建/清空请求仅生效一次，后续配置重建不会再次清空已有会话。
恢复不自动发送消息，不重放工具或批准权限；原有回执核对及单 owner 执行守卫继续生效。
运行准备失败且尚无引擎事件时，宿主保存同 Trace/Run/Session 的专用
`locode.run.preflight_failed` 终态及脱敏诊断；刷新后可恢复这条真实失败，不能据此
推断模型或工具执行过。已有 Max/Mini 引擎事件时，仍由原引擎记录终态。
同一用户轮的结果恢复优先保留尚在运行的状态，否则读取实际结束时间最新的根运行；
另一标签较晚开始但先被拒绝的提交，不遮住随后完成的主运行。拒绝记录仍保留在 Trace。
普通发送尚未被引擎接收且开发者没有编辑新草稿时，恢复原正文和保留的附件；重试按钮
保留当前未发送草稿。准备失败不自动再次发送、创建会话或重放业务操作。
关闭 Trace 或本地诊断不可读取时，空事件不能证明引擎未接收输入，因此不会猜造
准备失败终态或自动恢复可能已经接收的正文；未保存草稿仍不属于刷新恢复合同。
浏览器禁用 sessionStorage 时只保留当前页面内选择，刷新后不能保证恢复当前选择；历史
会话仍保存在原 IndexedDB。运行在重载后停止，未发送草稿不属于本次持久选择修复。

文件清单、复制路径、AI `@` 引用及附件的 `uri` / `metadata.path` / `sourceUri` 共用真实
VFS 的项目相对路径，例如 `每日打卡/打卡录入.api.json`；实际名为 `workspace` 的目录保留。
已有明确来自工作区的 AI 附件只移除一次旧虚拟挂载前缀，历史附件读取时仅将明确旧
`/workspace/` 来源同步保存为相对 `sourceUri`，其他上传/远程来源保持原样。设计计划的
Locode 会话元数据及提示中的 `planFilePath` 同样保存项目相对路径，不修改文件节点、
Manifest 目录关系或用户正文。
`LocodeWorkspaceAdapter` 的内部工具解析仍将当前项目 VFS 映射到 `/workspace`，
用于工具权限与子代理范围校验，不作为文件目录或对外文件清单的路径。普通 Write/Edit
的授权卡、读写结果、移动提示和任务输出由共享聊天 UI 按宿主的 `workspaceRoot` 显示
项目相对路径；历史会话同样在渲染时转换，原始事件、授权参数和打开文件的目标不变。
普通 Write/Edit 通过 `onDidChange` 刷新本地文件树；后台工具提交后通过现有
`LocodeRuntimeHostOptions.refreshWorkspace` 等待 `workspace.refreshAfterRemoteWrite()`。
该方法使用固定的项目/VFS，先请求新的远端增量，再使元数据缓存失效。
不能用仅刷新本地树的回调代替这一步，也不需要增加通用 `PluginContext` 服务。

文件列表与附件清理只应用当前工作区最新一轮结果。远端增量通过宿主现有
`changedFileIds` 通知更新干净标签；脏标签不强制重载，不清除撤销历史。
后端操作成功而同步或 UI 刷新失败时，工具保留成功回执并追加 `warnings`，
提示重试同步，不能将成功提交误报为失败并重复提交。

内置工具使用 `paths`，外置 stdio MCP 使用独立的 `artifacts/localFiles` 契约。
内嵌助手通过只读 `mcp__locode_file__problems({ path, offset?, limit?, reportVersion? })`
读取页面、移动页面、接口、流程、表结构的控制台问题报告，以及本体的“校验与发布”原生报告。
真实工作区路径解析成
文件节点 ID，不按后缀推断类型或读取正文里的 ID；目录和不存在的路径明确失败。
宿主 `workspace.readProblems` 决定工作副本/已保存来源、问题与状态，Bridge 不添加校验规则。
`source:saved` 表示编辑器正文没有未保存修改，不证明后台同步完成或独立原生读回。
此工具不依赖 `artifactService`，在助手和计划模式、Max 和 Mini 中使用同一注册入口。
缺少宿主能力会返回 unavailable，不伪装为空报告；读取不发起写入授权。
必须以同一 `reportVersion` 配合 `nextOffset` 读完所有 `hasMore` 页；报告变化时从零重读。
只有 `status: ready` 且 `complete: true`、分页完整的报告才能用于判断全部问题。
`checking/incomplete/failed/stale` 及本体正文/关联工件的分项状态均保留，不能当作零问题。
修复与保存继续使用原文件工具；`reportVersion` 仅绑定报告，不能用作保存的 CAS 版本。

内置 `artifact.stage` 在读取正文前通过 `prepareArtifactStage` 检查目标及父目录的现有同步状态、远端身份和版本，通过后只读拉取最新目录；它不等待或推动同步。错误显示已有同步状态及缺失条件，不输出原始同步错误正文。普通保存仍在同步时应等待原同步结果；冲突、错误或结果未知先核原同步错误/回执，不反复新建stage或重放提交。`resolveArtifactReference` 复核同次读取的正文和本地版本，不能用正文里的旧 `id` 或随后读取的新版本覆盖原基线；validate/diff不触发同步写入，后台提交继续使用冻结的原操作和版本校验。

内置聊天关闭固定上下文摘要和事件数量文本，保留上下文计数、压缩及 `/context` 功能；浮动/停靠按钮由 editor-ui 标题栏呈现在最左侧。

宿主可通过 `CreateLocodeAgentPluginOptions.headerTrailingActionSlot` 在 Debug 前注入操作。
Locode 的 MCP 接入按钮在此展示并复用宿主配置弹窗及实时连接状态。

辅助面板的 `headerActionsContainer` 由编辑器标题栏提供，桥接层将其传入 `ChatPanel`，
让新建会话、历史会话、清空当前历史、MCP 和调试共用标题栏右侧的一行。
浮动与停靠切换保留同一个容器和聊天实例，不另建工具栏状态或重建会话。

调试抽屉通过 `chat.debug.visibility` 通知宿主可见性。后台周期读取仅在运行中且
抽屉打开时启用，并在上一轮结束后安排下一轮，避免慢查询堆积；关闭抽屉不关闭
Trace 采集或清理历史。有限 Trace 查询按索引逐条读取，只保留排序所需的结果窗口，
不先把事件全表及详情载入内存。该措施降低观测开销，不代表已定位所有 OOM 来源。

调试原始事件缓冲保留最近 300 条完整事件，父子代理共用。逐字正文/思考和未完成的
文件写入片段不占此窗口，完整工具结果保留原分页字段与子代理身份；聊天正文仍正常
流式显示。此缓冲不是完整历史，也不改变 Trace 采集或扩展导出的子会话范围。

调试选择按同一 `traceId/runId` 成对更新。新运行尚未进入本地索引时显示待加载，
本人可见会话的历史选择在轮询期间保持。列表、详情、导出和清理按根运行所属会话核验。
批量清理处理当前账号在本项目可见的 Trace，保留本页正在运行的 Trace。远端镜像按相同 Trace ID 逐条清理。
实时调试读取已提交的本地快照，后续轮询补齐新记录，避免等待持续增长的事件链和
远端镜像。完整 Trace 导出仍使用原来的完整 flush、诊断持久化和保留范围。

当前 Locode VFS 存储 JSON/Markdown，不存储 React TSX 文件，因此内置宿主明确关闭
`allowReactPageFiles`。自定义宿主必须具备实际文件存储能力才能显式开启；
无需另传页面实现理由，文件存储能力才是实际前置条件。
工作区路径、创建和改名共用 editor-core 的 `DOC_TYPE_EXTENSIONS` 中 JSON/Markdown
类型，包括 `.ontology.json` 和 `.document.json`，不维护第二份后缀表。新文件保持调用方
分配的文档 ID；路径支持本身不代表本体语义审阅、后台同步或发布成功。

文件操作和菜单提交与工件提交一样使用现有会话权限通道。拒绝时不得执行后端操作。

## 上下文预算

定向抽验可通过现有 `agentDebugCommands` 派发
`{ type: 'arm-execution-policy', sessionId, maxCompletedModelRequests: 15, maxRunMs: 600000, stopOnOutputTokenLimit: true, maxConsecutiveUnchangedToolResults: 3 }`。
只接受当前空闲 Claude 主会话，下一次正常 UI 发送单次消费；不会修改持久偏好或普通发送默认。
`getLocodeAgentExecutionPolicyState()` 提供仅内存的 armed/consumed 证据，含绑定会话、数值限额和时间。
错误会话、运行中、Pi 或非法限额会拒绝。策略随真实 UserInput 传入运行时，
Trace 的 `agent.execution_policy.applied` 记录实际准入；文本提示中的预算不能替代该策略。
可选 `maxConsecutiveUnchangedToolResults` 只接受正安全整数，未设置时关闭。
它随本次策略传入 core，由可靠的无变化工具回执判断；数量与截止预算本身不代替此门。
准入或源码测试不代表当前宿主已加载实现或真实抽验通过。

Grep/Glob 的路径范围按文件或目录边界过滤，精确文件结果使用文件名；目录外匹配不得
回退为工作区根路径。远端分页与本地检索使用同一范围规则，匹配条数只统计范围内结果，
同名前缀的兄弟目录和不存在的目标均不能扩大检索范围。

Max 默认仅发送基础工具 schema，Locode 领域工具通过公共 `ToolSearch` 按需发现，
每次最多匹配 8 项；激活持续到当前用户任务结束，下一任务重新发现。
工具仍完整注册，发现不授予执行权限；实际写入授权与确认要求保持，Skill 资料按需读取。
显式任务/子任务工具集直接可用；后台成果验证使用策略内的完整验证器集合，
不要求先把验证工具的 schema 发给模型。Mini 复用同一个搜索工具实现。
精确 names 或查询中已注册的完整工具名只选择对应项；已可见工具直接返回可用提示。
精确匹配不按泛词补满 8 项，未知 names 不退回宽泛搜索。未指定工具名时才按能力排名。
每轮消息只携带当前身份、文件/选择、数据库引用和模式边界，领域配方由技能按需提供。

数据库上下文分别记录数据库资源 `resourceId` 与表设计文档 `docId`。只读发现展示完整候选；
多库时默认标记与隐藏 AI 快照均不代表开发人员选择，同库有多个设计文档时也不代选。
实际宿主通过 canonical 资源目录及 `readNativeDesignDocuments` 读取原生候选；不使用
UI 资源列表的本地清理逻辑，也不将文件树内未保存的本地 ER 算作已存在的 native 文档。
两个维度分别按 0/1/多候选处理：唯一候选可自动使用，多候选通过根会话
`mcp__locode_db_host__select_targets` 明确确认；活动 ER 标签不推导数据库或覆盖选择。
该工具接受 `resourceId?`、`docId?`、`source:{kind:"session"}`，至少指定一轴；
未传的轴保留原选择。计划可以作为用户意图参考，但不绑定会话或供给写入授权。
确认卡始终展示真实名称、ID、来源和旧选择，仅批准选择目标，不批准业务写入。
目标保存在独立 agentMetadata，按 owner/租户/应用/引擎/会话隔离，不随 transcript 检查点覆盖。
刷新恢复及每次使用前重新发现候选；显式选择失效时不回退唯一项，
只有澄清并以 `replaceExisting:true` 重新确认才替换。授权等待期间的选择/目录变化会拒绝保存。
历史选择的计划来源信息原样保留为来源记录，不再复读计划或因计划状态使选择失效。
文档为 0 时只读返回 `create-required`，引导 canonical
`mcp__locode_db__stage_design_document({name,moduleId,expectedNoDesignDocuments:true})`、
原 artifact commit 及同 ID native 读回，不在初始化或发现时写文档。已有文档不按数据库过滤：
一份 V2 文档可以保留多个 resources；复用文档不复制共享表、执行 DDL 或丢弃原成员布局。
新建共享表前两目标都须确定；已有表操作不因缺 ER 文档而另建文档。
confirmed DB 写在原权限允许后、native dispatch 前复核资源；普通 ER commit 核原 stage 的
docId 与当前选择，首设计创建保留其冻结的零文档前置条件。未知/已完成原操作仍只读恢复回执，
不因为选择变化重新派发。只读发现及与数据库无关的任务继续沿原合同执行。
普通 Agent Write/Edit 更新 `.db.json` 时也在实际原子写入前重新核对所选文档及 VFS 登记的
native docId，保留完整 Read、权限及原 CAS；不能用普通 Write 新建 ER 绕过原生零文档创建。
该拦截仅作用于工具上下文，人工 ER 编辑及非数据库文件写入保持原合同。
隐藏数据库快照（包括无 `.db.json` 后缀的别名）始终只读，不能作为普通文件写目标。

浏览器宿主与 stdio 共享 Locode 工具定义、应用选择合同和写入执行服务。数据库工具保留
预览/确认、草稿指纹和项目代数核验；宿主不再用旧 ER 写命令覆盖同名工具。共享表草稿
与设计文档成员/布局分别保存，后者使用显式选定的 `.db.json` 文档和 artifact stage/commit。
未提供 canonical artifact service 的宿主不注册数据库业务工具，只读宿主选择/文档发现
返回 unavailable 原因。宿主菜单上下文只读，生成菜单和授权分别使用 canonical
menu stage/commit 与 permission stage/commit，不再暴露混合菜单/角色授权的 bulk 写工具。

宿主额外提供数据库选择、文档候选、菜单/页面选项以及页面 writer 工作单工具；这些 UI
能力不属于 stdio 目录的同名业务能力。编辑器 artifact 参数使用 VFS `paths`，stdio 使用
inline artifacts 或受限 localFiles。目录元数据和合同门禁不代表所有业务
persona、权限或实际页面行为已经等价。

## Markdown 计划与普通会话

计划是文件树中的普通 Markdown，使用原生文档身份和 `docType=plan`。SOP 是提示和工作方法，
不绑定会话，不根据当前计划切换聊天，不把计划读取、同步、解析或重新绑定作为发送消息、
TodoWrite 或无关工具的前置条件。普通会话直接使用原存储适配器，保留 transcript、任务账本、
草稿、附件及历史子任务；不通过 Markdown 重建或合并执行账本。

助手模式显式新建计划仍使用 `mcp__locode_plan_host__create_plan`，参数为项目相对 `.md` 路径、
完整 `source` 和 `expectedAbsent:true`。根会话经现有权限通道确认，以 `docType=plan` 原子创建；
已有路径拒绝覆盖或改型。创建复用原文件的 Outbox 操作，通用 native `file_read` 独立确认原 ID、
文档类型和完整正文后才返回 `saved:true`。未确认时保留原 ID 与原同步操作，不重复 create，
不换 ID，不提交其它草稿。已有计划用普通 Read/Edit 修改，再用 native file_read 核实。

宿主不再代理账本持久化来自动 stage/commit 计划，不生成或剔除进展正文区，不进行自动计划
验收映射。已有绑定、计划索引和 `pendingPlanSync` 历史不删除、不迁移成新调度状态；普通
存储和通用任务验证保持独立。用户需要更新计划时，按当前明确指令正常编辑文件。

实际结果未知的原写入仍保留冻结 stage 和请求。文件写入前从当前应用的原生 stage 查询
未决写入，以冻结的 native fileId、节点 ID 和路径保护真实目标及祖先；不读取旧计划绑定、
会话或引擎元数据。换会话或刷新 token 不能绕过同目标保护；无法鉴权的 stage 不公开 ID、
凭据或正文，只对实际匹配目标报告未决写入。IndexedDB 仅增加应用/状态索引，不重写旧记录，
不加载已完成阶段的正文。原 stage 的显式 commit 继续按既有权限只读原操作回执，不自动重放；
TodoWrite、读取和没有文件副作用的业务工具不查询阶段或等待同步。旧元数据原样保留且不参与调度。

同一 owner/应用/引擎/会话的 send 使用浏览器 Web Locks 防止多标签重叠运行，冲突立即返回 busy，
不排队发送另一轮。发送结束等待锁释放完成；没有计划锁，也不向用户正文追加绑定或恢复提示。
Node 测试使用进程内互斥；浏览器缺少 Web Locks 时明确报告不能保证跨标签所有权。会话选择和
恢复继续使用现有会话 API，不自动重发消息或改变用户草稿。

研究工具复用同一IndexedDB/storage、附件server extractor、配置抓取代理和原模型adapter的
真实web_search事件。附件ID仍检查会话归属，来源正文按hash/cursor分页；普通模型回答不能
作为检索来源。浏览器无法读local路径，平台文件和网页二进制没有授权reader时明确不可用。

`/clear`（含 `/reset`、`/new` 别名）与新建会话入口使用同一条宿主切换路径：
创建新 sessionId、`resume: false`，旧会话的持久化历史保留。新会话清除待发送附件、
结构化任务和会话权限记忆，后续请求不携带旧消息；不能只清空界面时间线。
`/clear 名称` 可同时重命名旧会话。会话菜单中的“清空当前会话历史”仍是独立的删除历史操作。

宿主从 Agent API 的模型选项读取总上下文窗口和输出预留，按两者之差设置输入预算。
有明确模型窗口时不再封顶 200K；缺少窗口信息时回退为 200K 输入预算。
Max 默认在输入预算 70% 时提醒、80% 时自动压缩、98% 时达到硬阈值，
较大的 `autoCompactBufferTokens` 可提前触发压缩；自动压缩目标为预算的 60%。
Mini 保留自身更早的压缩策略。模型预算和 API 格式参与宿主缓存标识，变更后会创建新运行时。

模型 API 格式作为 `/api/agent/model/options` 的可选 `apiFormat` 字段传给浏览器代理，
用于选择与请求一致的上下文投影。上下文计数排除工具结果的存储副本，
界面分别展示估算分项及当前请求的供应商输入用量；这些数值均不代表会话累计账单。
压缩结果区分成功、跳过和失败，只有内容实际缩小时才报告成功。

IDE 与 AgentBubble 属性面板从同一个 `/api/agent/model/options` 读取模型目录。
目录由 Agent 服务加载工作区根目录 `locode-www/.env.local` 生成，浏览器不读取模型密钥。

模型传输由 `packages/web` 的 `LlmProvider` 选择。未提供个人本机代理时使用 `Via3100Provider`，
仍请求 `/api/agent/model/stream`，请求体、流式解析和错误映射与原先的代理适配器相同。
IDE 的「配置大模型」入口用于个人模型。个人配置由浏览器自动生成的不可导出密钥加密并保存在 IndexedDB。浏览器刷新后自动加载个人模型，已选模型随会话恢复。旧版口令配置可用原口令一次性迁移。拉取、测试和聊天使用 3100 的 `/api/agent/model/personal/*` 接口，校验账号、应用权限和供应商地址后转发。个人 Key 只随请求使用，3100 不写入配置库或请求追踪。自定义供应商需要使用 HTTPS，并通过 `LOCODE_LLM_TENANT_ORIGINS` 放行。

`DirectLlmProvider` 仍是原有本机直连接口的预留实现。
Locode 应用的模型列表、聊天和会话标题请求携带应用 ID 和当前登录会话。Java 从应用确定租户，IDE 会话可以选择所属租户的供应商和部署配置中的应用全局供应商，菜单标明各项来源。新会话和业务助手优先使用租户默认，随后使用部署配置中的应用全局模型。模型凭据仅经 Java 到 3100 的服务端连接传递。独立 Web Agent 读取自身环境变量。部署设置见 [Agent API](../../apps/web-api/README.md#locode-application-model-routing)。
IDE 在目录加载失败或结构无效时显示失败状态与重试入口，保持已保存模型偏好，
不使用占位模型初始化运行时或覆盖偏好。只有成功加载真实目录后才恢复偏好并初始化运行时。

### Sub-agent responsibilities and native reports

The three primary roles are analyze (facts, identities and dependencies), implement
(explicitly scoped changes), and verify (independent evidence and unresolved checks).
The editor keeps role model choices as user data; unambiguous old choices project
into the three current roles, while conflicting review/test choices inherit the
main model until explicitly selected. Old role names are not execution aliases.

Native file problems use the optional read-only WorkspaceAdapter.resolveFileIdentity
contract, so scoped child workspaces retain host identity lookup without exposing
unscoped mutation methods. The parent coordinates shared editor navigation and
complete report pagination. Working-copy diagnostics remain advisory and never
prove saved publication or runtime business success.
