# Locode Agent 宿主边界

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

同项目运行中的宿主初始化延期到界面消费链的完整 finally 结束，再应用最新配置；
相同配置、工作区和会话选择不会因 running 状态变化而重建。项目切换、运行时失效
和面板卸载仍会取消旧运行，但先等待会话、运行时及界面消费清理，再关闭 Trace
和数据库。旧工作区适配器同样等待正在使用它的消费链结束。初始化在每次异步等待
后复核代次；取消诊断只记录有限原因和变更键名，不记录配置值或提示正文。

`LocodeWorkspaceAdapter` 将当前项目 VFS 映射到 `/workspace`。普通 Write/Edit
通过 `onDidChange` 刷新本地文件树；后台工具提交后通过现有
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

调试抽屉通过 `chat.debug.visibility` 通知宿主可见性。后台周期读取仅在运行中且
抽屉打开时启用，并在上一轮结束后安排下一轮，避免慢查询堆积；关闭抽屉不关闭
Trace 采集或清理历史。有限 Trace 查询按索引逐条读取，只保留排序所需的结果窗口，
不先把事件全表及详情载入内存。该措施降低观测开销，不代表已定位所有 OOM 来源。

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
真实活动设计文档及之前明确选择可以复用，只有资源与文档均唯一时才自动绑定。
每次发送前重新发现候选，已失效的选择不会回退为首项；未选择时不提供隐式数据库写目标，
仍允许只读发现及与数据库无关的任务继续执行。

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

开发进度通过canonical progress read/stage工具读写同一平台plan。宿主额外提供
`mcp__locode_progress_host__bind_plan`：开发人员/父代理明确选定已读取的plan及原生版本后，
授权本会话checkpoint自动更新；绑定保存在既有会话agentMetadata，正文仍由既有artifact
stage/commit与native CAS保存。恢复只加载完整业务义务和历史回执，不复制模型执行器或
冻结写入正文，不把旧通过标为本轮验收。冲突停止同步；未知写入保留stage并只读核对，
工具结果显示同步状态，status可查询阻碍，detach不删除账本或未决回执。

命令面板的“开发计划进度”（`locode.businessProgress.open`）打开普通工作台
`locode.businessProgress`，无需初始化代理或选择模型。开发人员明确选择当前应用中的
原生 plan，界面分页加载全部登记目标、需求与范围；选择 1 至 3 个目标后，先用共享
`reviewBusinessProgress` 审阅原生闭包的身份、版本、摘要、检查和依赖，再明确执行
`verifyBusinessProgress` 的已保存/静态检查。正文可通过既有文档入口按需查看；此工作台
不接受客户端 proof 或新增检查正文，也不执行业务测试和发布。

验证仅产生一个待审阅的原计划暂存。界面读取该原暂存及完整前后正文，并用共享 diff
展示其改动；明确提交时核对当前原生计划基线、暂存绑定与宿主未保存缓冲，只调用一次
该暂存的 commit。提交后的完整原生正文及原生版本读回通过后，仅 reconcile 该计划。
未提交的暂存可以重新读取预览或明确放弃界面意图；原暂存记录保留至正常过期。计划的
dirty/unknown 状态或任一未激活但 dirty 的计划缓冲均阻止操作，不提供 dirty getter 的
宿主拒绝计划操作；其他工件的本地修改不会因此被全局提交。

未确认提交按 applicationId、topUnit、userCode 持久保存原操作摘要，应用、VFS 或登录
身份切换会取消当前审阅。恢复只调用原生 `operations/{originalOperationId}` GET，验证
原暂存的认证绑定、唯一计划操作/CAS/摘要及完整回执，再读取原生计划全文。它不重复
commit、验证或业务测试，也不改写原暂存状态。仅有 unknown/not-committed 字样不足以
关闭未知操作；当前入口不提供该计划类型的写恢复 resolver。回执确认提交但当前正文
已变化时保留该结果并停止 reconcile，不重放写入。宿主上下文对象变化本身不触发重复
原生加载；真实 owner/VFS/readiness 变化才建立新控制器。
工作台在原生 fetch 分发前再次检查实时 owner、VFS、项目和 AbortSignal，因此 shared
commit 等待暂存存储期间发生切换也不会随后向旧范围发出 POST；已发出的写仍按未知
回执处理，不能把取消当成服务端回滚。

这些结果是检查时刻的 saved/static 观测。提交仅保护计划 CAS，不保证目标闭包的原子
读写或当前运行验收；后续 runtime acceptance 仍须正式新鲜重验。以上测试使用 mock
原生 transport，不能替代真实 Browser 现场验收，也不表示 npm 已发布包含本次新入口。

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
