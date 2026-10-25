# 宿主与插件合同

所属领域：frontend。状态：当前合同。更新日期与代码核验：2026-10-24。
代码真源：[插件 API](../../../locode-www/packages/editor-plugins/api/README.md)、[contributions](../../../locode-www/packages/editor-plugins/api/src/contributions.ts)、[context](../../../locode-www/packages/editor-plugins/api/src/context.ts)、[宿主兑现](../../../locode-www/packages/editor-ui/README.md)。

## 生命周期与依赖

宿主内部 register → activate → deactivate → dispose；插件声明 manifest，可实现 activate(context) 并返回 cleanup。register 是收集与校验贡献的宿主步骤。隐藏面板或切换标签不触发插件 deactivate。插件卸载、主动停用或宿主销毁统一消费清理函数。

稳定服务面为 document、selection、commands、notifications、dialogs 五类。workspace/persistence/filesystem/backend 是宿主桥接，按实际宿主能力兑现；优先使用 grouped accessor 与命令，不在插件直读宿主私有对象。旧顶层 alias 和零散 helper 已删除，不重新引入。PluginContext 边界检查会拦截不允许的直读。

新增通用服务至少有两个真实插件消费者，说明现有命令为何不足，提交最小协议、集成测试和调用方迁移。同步查询、订阅和高频 patch 可成为服务；用户触发动作复用 commands。navigation/clipboard/overlay 独立服务仍为候选，不因历史计划出现而视作现状。

## 贡献与命令

贡献类型由源码闭集定义，包含 activity、primary/sidebar/inspector/auxiliary/bottom panels、workbench view、canvas renderer、commands、menus、shortcuts、diagnostics 等。业务插件声明贡献，宿主聚合并分发。菜单、上下文菜单、快捷键和命令面板使用同一执行链。

when/enabledWhen 仅支持 editorFocused、!inputFocused 与 && 组合；不支持 ||、括号或完整 VS Code 表达式。快捷键 priority 解决冲突，order 只控制展示排序；输入框聚焦默认不触发。

canvas renderer 先按 fileTypes 粗匹配，再用可选 matches(file.id/name/type/path/content) 细筛，按 order 选择首个命中。renderer revealTarget 通过宿主先打开文件并等待就绪后定位；精确目标语法复用现有 locode-mcp-activity 合同。

## 会话、保存与恢复

IDE 文件同步、本地/远端选择和本机备份的统一策略见 [Workspace 文件同步](../../platform/Description/workspace-file-sync.md)。同步异常数量与历史备份数量独立；备份查看不依赖同步状态读取成功，历史恢复创建独立新草稿，React 仅由入口提交完整包。

保存、同步、备份与恢复的失败信息统一要求说明文件、步骤、原因和下一步，并保留原始错误的本地化投影及 `applied` 等执行事实。没有执行事实时显示结果尚未确认，不能断言未修改；工作区重建成功而重载失败时明确备份及缓存已替换。阻塞检查复用现有文件保护映射，仅展示已知文件及当前/其他/未知编辑上下文，不新增标签跟踪或同步状态机。历史本体恢复遇到唯一性占用时，恢复面板可用现有打开文件命令定位原模型，保留备份预览和下载，不自动替换原稿。

`getSyncDetails` 只查询本地事实，不承担初始化等待。`inspectSyncRecovery` / `inspectSyncRecoveries` 的 `localOnly` 不访问远端；默认批量检查共享一次远端目录和每批最多 100 项的正文。返回的正文、版本和模块原件仅供本次比较与 host 复用，不形成新持久状态；执行仍做最终版本、会话保护与事务 CAS。恢复能力存在时入口始终显示，批量选择默认折叠。

CanvasRendererDocumentContext 承担 get/replace/save/undo/redo/dirty；可选历史快照存于现有 TabManager，恢复必须与当前正文匹配。关闭或外部正文替换丢弃旧历史，标签切换不丢历史。JSON 表单和 JSON 视图共用一个正文与 History，无效 JSON 可作为编辑工作副本保留，但禁止保存。

异步保存只确认开始写入时的 session revision。保存期间继续编辑保留新工作副本及 dirty；关闭/切换后迟到回执不能替换当前文档。版本化 VFS 保存检查 persistedContent 与 localRevision，CAS 冲突保留本地正文和历史。

workspace.refreshRemote 成功必须返回 `{ refreshed: true }`，不能把空返回、刷新本地树或旧缓存当作原生远端同步成功。干净单件重载和项目替换都检查身份、应用代数、正文版本及 dirty/队列/冲突，不强制覆盖用户修改。X-Project-Generation 从当前已初始化编辑实例捕获为十进制 BIGINT 字符串，不能为旧任务补取新代数。

恢复区先比较再由开发者选择本地或远端。比较只读，正文可用性、最后更新时间及 UTF-8 展示/下载序列化大小独立显示；缺失、未知与空正文的 0 字节分开处理，React 按整包计算，未保存编辑的时间明确为未知。普通远端恢复要求关联节点及正文均已按版本核验；本地残留清理要求完整目录确认所有相关节点与同资源别名不存在，不删除后台业务对象。批量遇到脏会话、保存、加载或未知提交结果时保留保护，局部成功与跳过/失败分别报告。

`recoverWorkspace` 是普通同步动作受阻时仍可显式选择的统一兜底：先归档全部 local/base/working、目录、状态、原 Outbox 与冲突，再原子重建核验过的当前远端基线并冷重载。`source: remote` 采用已有远端；`source: local` 将当前或勾选的可用本地正文恢复为全新身份的独立副本，React owner/模块同事务保存，冷启动后同步为新草稿，不覆盖原远端、不发布。代数、正文/目录 CAS 与全部脏会话（含隐藏会话）均在事务前复核，其他标签的未保存内容不能被当前标签的同名文件掩盖。旧会话保持冻结，原请求不重新贴代数重放。远端不可达时仍可查看和下载本地，不能以兜底名义绕过真实身份或伪造代数。

## UI 与语言投影

固定 label/title/category/description 继续为 string 协议，用原生 getter 读取 owner namespace 的翻译键；聚合保留 getter，语言变化刷新投影而不重建插件/activate/cleanup。workbench useViewLabelForTab 仅投影固定平台标签，不能改文件名或业务标题。

primary panel keepAlive 首次可见后保留挂载，未打开不预挂载，移除贡献或切换工作区清理。auxiliary panel floatable 由宿主负责应用内浮动布局与工作区持久化。consolePolicy 由工作台声明，不推导领域业务权限。

## 页面、接口、流程的问题报告

唯一规则入口为 schema/validation 的 validateDocument，统一输出 ValidationIssue；code、level、文案参数与 JSON Pointer target 在规则源确定，编辑器、MCP 和 Skill CLI 共用实现。旧静态/provider 检查、类型推导、unused、结果屏蔽与兼容分支已删除。宿主对当前文件版本检查一次，列表全量展示，属性/节点/大纲消费同一报告。

控制台“问题”页签集中显示当前文件的全部问题；页面、接口、流程的属性页仅在对应输入框下显示字段提示，不再在属性页顶部汇总该组件、节点、连线或文件的全部问题。没有对应输入框的结构问题留在控制台，不重复增加属性页问题面板。直接删除旧汇总呈现，不保留显示/隐藏开关，也不删除或过滤统一报告中的条目。

所有问题只提醒开发人员，不阻断保存和发布。检查失败或未完成也不禁用操作；发布前可显示摘要并允许继续。真实操作自身的失败仍按回执反馈。revealDiagnostic 只改变编辑器选择与视图，不修改正文、dirty 或历史；重复 ID 和无可视目标使用 JSON Pointer 精确定位。

## AI 按路径读取文件问题

AI 工具 `mcp__locode_file__problems` 通过当前项目真实目录解析 `path`，转发宿主命令
`workspace.readProblems`。页面（含移动页面）、接口、流程复用当前工作副本的统一诊断；
表结构读取同一 `DatabaseProblems` 原报告；本体读取“校验与发布”的原生报告及正文、关联
检查状态。无需展开控制台或切到问题页签，不新增规则或独立后台检查器。

目标未打开时正常打开独立普通标签，非活动时按需激活并等待原有报告更新。读取不得保存、
发布、修改正文或历史，也不替换其他预览标签。全部级别的问题保留来源、字段路径和原有
具体原因；本体跨文件诊断保留真实归属。尚未检查、加载中、失败或过期都明确返回，不能
以空数组报告通过。本体关联检查未执行时返回 incomplete，不自动触发关联扫描或评审。

分页绑定 `reportVersion`；正文、报告或会话改变后旧分页返回 stale，调用方从第一页重读。单纯切换标签不使仍有效的原报告失效；分页数量遵循请求与实际输出预算，不再另设隐藏的100条上限，也不因元数据超过一半预算而把完整报告标为不完整。
`hasMore` / `nextOffset` 明确是否需要继续；`complete` 仅在原生报告 ready 且取至最后一页
时为 true。单条超过工具容量时明确报告不完整，不静默裁剪。报告版本不是写入凭据；AI
后续修复仍走既有文件读写和实际版本校核。方案与验收见
[实施记录](../process/ai-file-problems-design.md)。
`ready` / `complete` 只表示报告与读取完整，不能代表问题已解决；必须同时核对实际条目。
`source:saved` 只表示编辑器正文无未保存修改，不表示后台同步完成或独立原生读回；正文保存与原生持久化回执分别核对。

报告 `details.contentVersion` 透出宿主已有输入指纹，用于区分正文变化和单纯报告刷新/导航。它是只读内容观察，不是保存/CAS 令牌，不新增缓存或持久状态。Agent 的循环比较保留此正文身份及实际问题，只排除报告根部的导航/分页运输身份；单独末页的 complete 也不能证明之前各页已经消费。
