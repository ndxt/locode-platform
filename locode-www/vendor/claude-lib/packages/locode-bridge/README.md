# Locode Agent 宿主边界

子代理原生快照先同步投影到小队与终态卡，显示状态不等待 IndexedDB，也不表示落盘已确认。
宿主将同一 child 的活动快照合并为最新一份待写，最多保留一个正在执行的持久化写入；
终态优先于其他 child 的待写活动快照，终态后的迟到活动不能重新打开原运行。
Max/Mini 均使用当前 session 的 `subscribeSubagents()`；原 stream/Trace/权限事件保留，
不为同一 token 再写一份子代理快照。存储失败保留诊断，不伪造成功或迁移历史记录。

API 专用 writer 的候选先通过现有身份/请求响应绑定和正式 Gateway 静态校验，再执行
本地原子写入。静态失败保留最后接受的草稿与历史回执，返回最多八条规则/字段约束及
真实问题总数，不返回表达式的实际值。未解决的新候选错误阻止 child 成功交付；只重验
旧草稿不能关闭该阻碍。成功接受的新候选仍使旧 validate/diff 失效，最终版本须重新
完成 canonical 检查。此能力只作用于现有显式 API pilot，不授予原生保存、发布或业务执行。

create 工单的已认证上下文还交付共享 `authoringSkeleton` 与 digest，固定目标身份、
模块/路由和完整请求响应/effect元数据，业务节点、连线与结束输出继续待实现。它与
开发MCP只读 `mcp__locode_api__skeleton` 复用同一编译器；新骨架不会替换edit原图，也
不会把 HTTP 方法当作effect依据。已有30000字符上下文预算、native freshness、CAS、
父代理最终验收及API pilot规则保持；尚无真实模型对照时不宣称token或耗时收益。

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
内置 `artifact.stage` 在读取正文前通过 `prepareArtifactStage` 等待已保存草稿同步确认并拉取最新目录。`resolveArtifactReference` 复核同次读取的正文和本地版本，使用 VFS 登记的远端身份及版本，不能用正文里的旧 `id` 或随后读取的新版本覆盖原基线。未解决冲突、结果未知请求或读取期间的新修改会阻止暂存；validate/diff 不触发同步写入。后台提交继续使用冻结的原操作和版本校验。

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

调试选择按同一 `traceId/runId` 成对更新。新运行尚未进入本地索引时显示待加载，
显式历史选择在轮询和临时空列表期间保持；迟到的旧查询不能覆盖新选择。
实时调试读取已提交的本地快照，后续轮询补齐新记录，避免等待持续增长的事件链和
远端镜像。完整 Trace 导出仍使用原来的完整 flush、诊断持久化和保留范围。

当前 Locode VFS 存储 JSON/Markdown，不存储 React TSX 文件，因此内置宿主明确关闭
`allowReactPageFiles`。自定义宿主必须具备实际文件存储能力才能显式开启；
`codePageUseCase` 仅代表用户意图，不能代替宿主能力。
工作区路径、创建和改名共用 editor-core 的 `FILE_TYPE_EXTENSIONS` 中 JSON/Markdown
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
工具仍完整注册，发现不授予执行权限，也不改变 Skill 前置条件或写入确认。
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
该工具接受 `resourceId?`、`docId?`、`source:{kind:"session"}|{kind:"plan",planDocId}`，
至少指定一轴；未传的轴保留原选择。计划来源需当前 ready 绑定及新读取的 native 计划。
确认卡始终展示真实名称、ID、来源和旧选择，仅批准选择目标，不批准业务写入。
目标保存在独立 agentMetadata，按 owner/租户/应用/引擎/会话隔离，不随 transcript 检查点覆盖。
刷新恢复及每次使用前重新发现候选；显式选择失效、来源计划冲突时不回退唯一项，
只有澄清并以 `replaceExisting:true` 重新确认才替换。授权等待期间的选择/目录/计划变化会拒绝保存。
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
inline artifacts 或受限 localFiles；保存用例执行复用同一工具合同，编辑器注入 Test Center
runner，stdio 的页面行为用例仍明确返回不支持。目录元数据和合同门禁不代表所有业务
persona、权限或实际页面行为已经等价。

## Markdown 计划、连续执行与本地断点

计划是文件树中的普通 Markdown，使用原生文档身份和 `docType = plan`。
原独立“开发计划进度”工作台与专用命令已移除；计划正文不嵌 `locode-progress` JSON。
开发者显式指定计划/任务后，当前会话绑定该范围；查看其他文件不改变执行计划。

宿主工具 `mcp__locode_plan_host__bind_plan` 使用 `action: bind/status/detach`。
助手模式显式新建研发计划使用 `mcp__locode_plan_host__create_plan`，参数为项目相对
`.md` 路径 `path`、完整 Markdown `source` 和 `expectedAbsent: true`。根会话经现有
权限通道确认后，宿主以 `docType=plan` 原子创建；普通 Write 默认需求文档的行为不变。
已有路径一律拒绝覆盖或改型；已有计划沿 plan read/stage 更新。此能力共用 Max/Mini
工具注册与 ToolSearch，不改变运行模式、不自动绑定计划，也不授权后续实施。
新计划复用原文件的自动 Outbox 同步，独立后台读回原 ID 与完整正文后才返回
`saved: true`。同步尚未完成、结果未知或读回失败时返回 `created: true`、
`saved: false` 和原 `documentId`，仅恢复原同步操作或用 plan_read 读取该 ID；
不能再次 create、换 ID 或提交全项目其它草稿。宿主选项 `createPlanDocument`
可显式注入满足同一原子创建约束的适配器，缺少创建或后台读回能力时不注册该工具。

bind 要求已独立读取的 planDocId、selectedTaskIds、generation、nodeRevision、
contentRevision 和 digest，使用现有权限通道取得本次绑定授权。绑定保存真实应用、
租户、用户与引擎；本地 plan 到原 session 的索引通过 `findPlanSession(planDocId)`
供普通 ShenBi 入口继续原会话。另一个会话不能静默接管同一计划。
空 Markdown 可以绑定，但不会创建任务、检查、冻结意图或完成状态。

执行状态仍保存在原 IndexedDB 会话、transcript 和 BatchProgress 中，不从 MD
恢复或合并完整账本。MD 的任务 ID、依赖与验收条款是研发意图，生成执行进展区只是
本地真实观测的可读投影；勾选和历史记录不产生当前验收。任务 scope ID 应关联选定
task ID，未登记映射的任务完成情况保持未知。bind/rebind 不减少或改写原 batch 的
目标、检查、需求和回执；任务意图变化先停止当前修改，再由明确的新批次/会话登记
调整后的执行范围，旧账本不能因计划删项而丢失。

每次根 batch 持久更新及相关保存工具完成后，宿主尝试同步纯 Markdown 进展。
先保存真实本地账本和 pendingPlanSync，再对当前计划 stage/commit，独立读回正文/
身份/版本确认后才清待同步。工件保存与 MD 保存不是原子事务；计划失败只保留并
恢复计划更新，不重新生成或保存已确认工件。相同投影不重复写入；非语义人工修改
或未选任务变更读取最新正文后 rebase/native CAS，保留原文；选定任务意图、公共约束
或身份变化阻止覆盖并说明冲突。

根保存/暂存及工作区写工具执行期间，写前 intent 仍立即写入原本地账本，但派生的
原生计划进展同步延后到工具结束，避免改同一计划使正在提交的 CAS 基线自行失效。
计划本身登记为核验目标或需求源时，完整冻结正文仍保留。只有当前真实根会话、
同 owner/引擎的 ready/synchronized 绑定、同原生应用/计划/generation，且本次原生
`docType=plan` 回读的唯一机器区逐字匹配已持久账本重新生成的内容时，宿主才提供
只读比较投影。该投影只从保存相等比较和 freshness 指纹排除精确生成区；初次追加
仅识别宿主确切添加的分隔符，不 trim 人工正文。原始验收 checks、引用值和需求
解析仍读取完整原生正文，原检查、需求分母、冻结字节和回执均不改写。
普通 Markdown、未绑定或变更类型的文档、身份/任务/公共约束变化、未同步账本、
pending/unknown 回执及伪造/多重机器标记不会取得该投影。人工正文变化继续严格
失败；机器进展刷新本身不会让已确认的需求源与依赖反复失效。比较投影不是模型参数、
wire 字段、保存权限或新的完成证据，也不会触发 stage/commit 或恢复未知写入。
同会话重叠操作只在最外层结束后读取最新持久账本同步；拒绝、失败和中断同样释放。
同步错误独立报告并保留待处理状态，不覆盖原工具结果或原异常，也不将已保存工件
误报为未执行。真实外部修改、完整 Read、权限和原 pending/unknown 回执保护保持生效。

选定任务意图或公共约束冲突时，原会话仍可接收用户消息以只读审阅并请求显式重新绑定；
此入口保留会话/计划双锁，不接受新摘要、不清除旧账本。冲突期间文件、数据库、菜单、
计划等修改、账本变更及新子代理委派均受原计划守卫阻止；子代理写入同样检查可信原根会话。
只有原生计划已读基线和本次权限确认通过的 bind 才能接纳审阅后的范围。身份变更、
跨用户/引擎、未知原操作或仍有 stage 的待同步不降级为审阅运行。status、TodoWrite
inspect/list 和原回执只读预览不持久写账本，也不隐式触发计划同步。

同一冲突恢复入口将宿主观测的 planDocId、选中任务和只读审阅步骤附入既有
`<locode-context>`，因此简短“重试/继续”也能先发现并完整读取原生计划，使用当前读取的
identity/revisions/digest 请求显式 bind；普通文件 Read 或旧 status 不构成新绑定基线。
用户正文仍按既有方式显示，附件、trace、执行策略与元数据保留；无冲突发送完全不改。
恢复提示不授权变更业务范围、跳过依赖或突破用户此前的任务边界，也不自动绑定或批准。

已绑定且暂停于真实本地 checkpoint 的会话在用户下一次发送时，还会附入当前 scope ID、
需求来源和原冻结 selected requirement IDs。简短“重试/继续”先检查原 scopes/requirements
及目标断点；普通提问仍按用户问题回答。恢复说明不解析模型提供的 checkpoint reason。
局部工作允许追加合法 scope 和目标，batch.id 只是当前阶段；不能借新 scope 缩减全局
需求分母、改写原分配或丢弃旧目标。已绑定来源时，追加 scope 可省略 requirementIds，
或保持完整原列表。该说明不重绑、修改账本或授权下一阶段；无 checkpoint 的普通发送不变。

计划 commit 回执未知时保留原 stage，只调用原操作只读恢复。明确 committed 后仍需
读回实际 MD；读回失败不清 pendingPlanSync。原结果已知而当前正文又被人工修改时，
保留其修改，后续只重新同步仍缺的计划进展。status 返回待同步/冲突/原回执信息；
detach 不能丢弃尚未收束的待同步或未知操作，成功 detach 也不删除原执行账本。

`guardSession` 在整个真实 send/继续链持有浏览器 Web Locks，重复标签页使用
ifAvailable 立即返回 busy，不排队启动第二次运行。约束只在同一浏览器存储域、身份/
应用/计划中成立，不能宣称跨浏览器全局所有权。未提供 Web Locks 的浏览器明确拒绝
计划运行所有权保护；Node 隔离测试采用进程内互斥。重合原生工件仍沿领域版本/CAS
处理，不同计划 ID 不代表不同写入对象。

批间持久更新不是停止型 checkpoint，不每批要求“继续”。显式暂停仍立即取消等待和
后续派发；刷新/中断后由用户继续恢复原本地会话，先收束原操作，再核最新计划与剩余
工作。不因页面重建自动 send，不要求关闭 IDE 后后台执行。恢复仅承诺同浏览器存储
环境、站点、账户、应用和引擎，本地数据缺失不以 MD 伪造完整断点。

上述存储/故障/互斥机制有确定性回归；真实模型连续开发、浏览器现场和部署范围按实际
验收记录，不因源代码存在宣称 npm 已分发或业务任务已完成。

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
IDE 在目录加载失败或结构无效时显示失败状态与重试入口，保持已保存模型偏好，
不使用占位模型初始化运行时或覆盖偏好。只有成功加载真实目录后才恢复偏好并初始化运行时。
