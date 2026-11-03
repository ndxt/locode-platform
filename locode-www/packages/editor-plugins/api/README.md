# `@shenbi/editor-plugin-api`

`@shenbi/editor-plugin-api` 是插件平台唯一的协议来源。任何插件接入、宿主接线、贡献点定义，都应以这个包为准。

`CanvasRendererHostRuntime.fitCanvas` 负责适应视口并居中显示画布内容；`focusSelection` 负责定位当前选择。画布运行时不提供单独的居中操作，宿主工具栏、菜单和快捷键使用相同的能力划分。

后台设计写通过 `PluginBackendRequestOptions.headers` 传递 `X-Project-Generation`。任务创建时调用 `getPluginBackendAccess(context).captureProjectGeneration()` 固定当前编辑实例已经初始化的代数，并用 `projectWriteHeaders` 校验十进制 BIGINT 字符串；该能力不得请求后台、给旧任务补代数或更新旧编辑实例。缺少初始化或收到代数过期错误时保留编辑内容，重新加载干净工作区后创建新任务。`src/context.ts` 与 `src/index.ts` 是唯一实现，不保留同名旧生成 JavaScript。

JSON renderer 的 `CanvasRendererDocumentContext` 可选提供 `getHistorySnapshot` / `setHistorySnapshot`，快照为字符串正文的 current/undoStack/redoStack。宿主将其托管到现有打开标签的 TabManager；renderer 只恢复与当前正文匹配的快照。关闭标签后丢弃，外部内容替换重置；没有这些方法的宿主保持原有单次挂载历史，不要求插件自建全局缓存。

当前 Gateway/Flow renderer 可通过 `registerWorkingDocumentHandlers({ get, replace })` 注册实时正文读取和可撤销的宿主替换。`get` 包含当前画布尚未提交的内存编辑；`replace` 进入 renderer 自身历史并同步宿主正文/dirty，不能隐式保存或发布。宿主 dispatch 带真实 fileId，切换或销毁时注销旧 handler。单文件版本导入/恢复使用该桥，撤销和重做同时同步 host-visible 正文，防止切换标签后丢失撤销。

`CanvasRendererRenderContext.contentAcknowledgement` 随已确认保存的工作正文在同一次渲染中提供，包含实际持久化的 `content` 与保留后续编辑的 `workingContent`。渲染器仅在当前正文匹配 `workingContent` 时采用保存基线；普通外部替换不携带该回执，切换文件或正文变化后失效。`onDidSave` 继续负责确认历史与 dirty，不用于事后推断本次正文替换的来源。

## 这个包负责什么

平台固定展示文案的 `label / title / category / description` 仍使用 `string` 协议。插件在贡献对象上声明原生 getter，并在 getter 内使用拥有该文案的 namespace/key 读取当前翻译；宿主按当前语言刷新展示，聚合时必须保留贡献对象及 getter，不能通过对象展开提前固定翻译值。语言切换不重建插件，不触发 activate/cleanup，也不重置编辑正文、dirty、历史或业务 store。

`workbenchViews.useViewLabelForTab: true` 仅用于固定的平台标签：宿主将实时 `view.label` 投影到顶部标签文字，不写回 TabManager 的 `fileName`。文件名、用户输入的名称和业务实例标题默认显示原文；拥有这些标题的 view 不设置该标识。当前打开 workbench 的命令接收 `label / params / instanceId`，没有 `getTitle` 协议；需要拼接参数的动态平台标题应由对应插件另行明确贡献，不能由宿主猜测或批量翻译业务数据。

- `PluginContext`
- `PluginContributes`
- `EditorPluginManifest`
- contribution 类型：
  - `activityBarItems`
  - `primaryPanels`
  - `sidebarTabs`
  - `inspectorTabs`
  - `auxiliaryPanels`
  - `menus`
  - `contextMenus`
  - `commands`
  - `shortcuts`

`activityBarItems` 可通过 `relatedViewIds` 声明 workbench view 与左侧入口的归属关系，也可通过 `relatedDocTypes` 声明普通文件 tab 类型与默认左侧 panel 的归属关系。设置 `hidden: true` 只会隐藏活动栏按钮，不会移除对应的 panel、命令、文件关联或 workbench view。宿主会据此在顶部 tab 切换时回显对应 activity/panel；未声明的文件类型由宿主回退到 Files 面板。

`PrimaryPanelContribution.keepAlive?: boolean` 允许主侧栏在首次可见激活后保持挂载。切换入口或模式、隐藏侧栏时，宿主隐藏该面板并保留组件；未打开的面板不提前挂载。移除贡献或切换工作区时清理已挂载面板。未设置 `keepAlive` 的面板在切换或关闭侧栏时卸载。

`WorkbenchViewContribution.keepAlive?: boolean` 将同样的保留策略用于仍打开的工作台页签。页面首次激活后，切换到其他页签只隐藏该页；关闭、临时页签被替换、移除贡献或切换工作区/项目身份后释放。未激活的后台页签不提前加载，普通工作台默认仍在失活时卸载。宿主将保留页的 Ant Design 弹层限定在该页容器，隐藏页面时弹层一起隐藏；插件的确认框使用 `Modal.useModal` 和当前页面的 context holder，不能使用脱离页面上下文的静态全局确认框。保留的是打开页签的内存状态，不增加持久版本或恢复缓存。

`WorkbenchViewContribution.consolePolicy` 声明工作台页的控制台规则：`disabled` 隐藏控制台并禁用顶部按钮、命令及快捷键；`close-on-enter` 在打开、切回或再次打开该页时收起控制台，用户仍可手动打开。省略时保留宿主原有行为。宿主也在进入关联活动栏或主侧栏时收起一次；普通文件页的能力仍按文件类型提供，不因侧栏归属被禁用。后台打开（`activate: false`）不影响当前页。

`auxiliaryPanels` 默认停靠在工作区右侧。面板可声明 `floatable: true`，由宿主提供应用内弹出、拖动、缩放和恢复停靠能力；浮动布局属于宿主状态，插件不应自行保存位置或创建浏览器窗口。未声明该字段的旧面板保持原有停靠行为。

`render(context, panelContext)` 的第二参提供 `headerActionsContainer`，供面板通过 React portal 将自己的操作按钮放入宿主标题栏。标题栏目标在停靠、浮动和隐藏切换中保持同一 DOM，按钮与面板内容共用原有 React 状态及上下文；标题栏内的操作不会触发浮窗拖动。无标题栏或尚未挂载时该目标为 `null`，独立渲染时可省略第二参。插件不应查找宿主 DOM 或复制会话状态。

## 当前稳定服务面

`PluginContext` 当前稳定且允许新插件直接使用的只有五类服务：

- `document`
- `selection`
- `commands`
- `notifications`
- `dialogs`

`workspace / persistence / filesystem` 仍然存在于 `PluginContext`，但它们属于宿主桥接能力，不是默认鼓励所有插件直接扩张依赖的通用服务面。当前 `filesystem` bridge 可由宿主按需兑现 `create/read/write/delete/query` 等文件能力。插件侧如果直接读取 `pluginContext.filesystem / persistence / workspace`，仓库根 `pnpm lint:plugin-context-boundaries` 会直接拦截。

## Accessor 风格

宿主命令 `workspace.readProblems` 接收公开的 `ReadFileProblemsRequest`，按真实 workspace
`fileId` 读取当前编辑器报告，返回 `FileProblemsPage`。调用方负责把项目路径解析为文件节点；
报告类型与分页合同唯一声明在 `src/file-problems.ts`。宿主按需正常打开/激活文件，不保存或
发布。后续分页必须带同一 `reportVersion`；该值仅用于读取一致性，不能作为写入 CAS。

`DiagnosticProviderContribution.readReport` 是可选的原生报告投影，只同步读取领域已经产生
的报告。表结构复用 `DatabaseProblems`，本体复用“校验与发布”控制器；页面、接口、流程
读取宿主现有统一诊断报告，不另跑规则。领域加载、失败、未检查和过期状态必须保留，不能
把缺少报告当成无问题。`complete` 仅在原报告 ready 且到达最后一页时为 true；完整读取应
沿 `nextOffset` 继续，版本失效则从第一页重新读取。问题的原生 details、关联对象和来源
可以随条目投影，禁止把完整文档或重复 diagnostics 塞入 report details。
`ready` / `complete` 表示报告和读取是否完整，不表示没有问题；必须另看 `total` 与条目。

在线 shell 宿主提供可选命令 `commands.execute('workspace.refreshRemote')`，无参数。成功返回 `{ refreshed: true }`，不支持远端同步或同步失败时抛错；调用方不得将空返回视为成功。该命令复用 workspace 增量同步和干净标签重载，保留脏标签，不强制覆盖工作副本。插件不应绕过命令访问私有 VFS；领域操作后仍须重新读取并校验正文及修订，命令成功不代表领域评审或发布成功。

从包根导出的 `PluginContext` helper 现在只保留聚合 accessor，不再继续暴露零散字段级 helper。

当前允许从 `@shenbi/editor-plugin-api` 根入口直接使用的 accessor：

`getPluginStorageAccess(context).filesystem.reloadFile(fileId)` 是可选的单件原生重载桥。
在线宿主仅对没有本地编辑、待处理同步或冲突的目标兑现；身份、应用代数与正文修订必须匹配。
它更新该件缓存及版本基线，并通过非强制命令更新已打开的干净标签；不会提交队列或丢弃脏正文。
不提供该能力的本地宿主继续使用自己的文件读取。调用失败时不得以旧缓存冒充新鲜原生正文。

- `getPluginDocumentAccess(context)`
- `getPluginSelectionAccess(context)`
- `getPluginCommandAccess(context)`
- `getPluginFeedbackAccess(context)`
- `getPluginWorkspaceAccess(context)`
- `getPluginStorageAccess(context)`

其中 `document / selection` accessor 不只负责同步读写，也承载订阅能力：

- `getPluginDocumentAccess(context).subscribe(...)`
- `getPluginSelectionAccess(context).subscribe(...)`

使用原则：

1. 插件 bridge / adapter 层优先消费这些 grouped accessor，不要直读 `context.document?.subscribe`、`context.selection?.subscribe` 之类的细节服务。
2. 新 helper 若只是 `getPluginXxxField()` 这种字段级包装，不进入包根导出面。
3. 如果某类访问还不值得形成一组能力，就优先直接使用 `PluginContext` 的稳定服务面，而不是继续堆新的 helper 名称。

`getPluginFeedbackAccess(context)` 当前聚合两类宿主反馈能力：

- `notifications`
- `dialogs`

Inspector contribution 的 `selection` 上下文同时提供只读选中信息和可选的
`onSelectNode(nodeId)` 导航回调。属性插件需要从重复渲染的模板实例跳转到真实 Schema
节点时应使用这个回调，不要新增插件私有的 selection 服务。

## 导出面原则

`@shenbi/editor-plugin-api` 根入口只应暴露三类东西：

- 稳定协议类型：`PluginContext`、manifest、contribution contexts
- 少量真正跨插件复用的宿主 accessor
- 插件定义入口

以下内容默认不应再从包根直接导出：

- 仅用于类型拆分的中间 context 子类型
- 单字段/单方法级 helper
- 只服务单个插件包实现细节的兼容函数

## 生命周期冻结

- `register` 是宿主内部步骤，不是插件钩子
- 插件作者只需要声明 `manifest`
- 插件可选实现 `activate(context)`
- `activate` 可返回 cleanup
- `deactivate / dispose` 由宿主统一消费 cleanup

## `when` / `enabledWhen` 规则

当前运行时只支持最小语法：

- `editorFocused`
- `!inputFocused`
- `editorFocused && !inputFocused`

当前不支持：

- `||`
- 括号
- 更复杂的 VS Code when clause 语法

这条限制不是纯文档约定。源码里的 `when / enabledWhen` 字符串字面量会被 `pnpm lint:plugin-context-boundaries` 校验，CI 通过根 `pnpm type-check` 一起执行。

## 快捷键规则

- `PluginShortcutContribution` 使用独立的 `priority` 解决冲突
- `order` 只用于展示排序，不承担冲突优先级语义
- 输入框聚焦时，快捷键默认不触发；只有显式声明相关条件时才放行

## Canvas Renderer 选择规则

- `canvasRenderer.docTypes` 仍然是第一层粗匹配条件。
- `canvasRenderer.matches(context)` 是可选的第二层匹配函数，适合按文件名后缀、路径或内容细分同一 `docType`。
- `matches` 的 `context.file` 至少包含 `id / name / type / path`，并可携带当前 `content`。
- 宿主会先筛出 `docTypes` 命中的 renderer，再对声明了 `matches` 的 renderer 执行二次判断，最后按 `order` 选择第一个命中的 renderer。
- 未声明 `matches` 的旧插件保持兼容，仍然只按 `docTypes` 参与匹配。

Canvas renderer 可通过 `CanvasRendererHostRuntime.revealTarget()` 实现资源内的精确定位。
定位目标直接复用 `@shenbi/locode-mcp-activity` 的闭集契约；宿主先打开 tab，
再通过内部 `canvas.revealTarget` 命令等待 renderer 就绪后交付。该命令不属于命令面板贡献。

## 变更规则

1. 插件协议变更优先做增量扩展。
2. 改 `PluginContext` 或 `EditorPluginManifest` 前，必须同步检查：
   - `packages/editor-ui/README.md`
   - 相关插件包 README
   - `docs/README.md`
3. 新服务面没有经过平台准入评审前，不进入 `PluginContext`。
4. 新 helper 若不能归入现有 accessor 分组，默认不加入包根导出面。
5. 已删除的旧 alias 与字段级 helper 不得重新引入，仓库根 `pnpm lint:plugin-context-boundaries` 会直接拦截。
6. `pluginContext.filesystem / persistence / workspace` 的直读，以及不受支持的 `when / enabledWhen` 字面量语法，也会被同一条边界检查直接拦截。

## 参考

- 宿主兑现层：[`packages/editor-ui/README.md`](../../editor-ui/README.md)
- 跨包合同：[`document/frontend/Description/contracts.md`](../../../../document/frontend/Description/contracts.md)

## Inspector 显示

`canvasHost.interaction.requestInspectorTab(tabId, options)` 只展开并激活指定的检查器标签；`onlyIfActiveTabId` 可限制请求仅在当前检查器标签匹配时生效。检查器与 AI 智能助手使用独立显示开关，打开、关闭或切换检查器不会改变 AI 智能助手的可见状态。

工作区可向本体论插件工厂注入其拥有的 UI 会话存储并订阅标签生命周期；业务正文与历史仍走既有 canvas document 上下文，布局访问仍走 storage accessor。

## 底部 Panel 标签

`PluginContributes.bottomPanelTabs` / `BottomPanelTabContribution` 声明 `id/label/order/docTypes/render`，可提供 `shouldRender`、`badgeCount`、`subscribe` 与 `onDeactivate`。`BottomPanelTabRenderContext` 提供当前 `file` 和 `environment`。标签标识需与内置 problems/output/debug/resources 区分。文件编辑窗口按文件类型展示适用标签；任务页面只展示项目级 resources，不展示文件领域标签和单文件版本标签。

`CanvasRendererHostContext.interaction.requestBottomPanelTab(tabId)` 为可选方法，宿主负责展开并激活适用标签。未支持此能力的宿主不会获得画布内替代抽屉；协议不增加 PluginContext 服务。`onDeactivate` 用于提交当前编辑，不能另建业务工作副本。异步领域控制器由文件 renderer 持有，标签切换不销毁它。

插件协议以 `src/*.ts` 为唯一源，包根入口保持 `src/index.ts`，省略扩展名的导入解析到 TypeScript；编译生成的 JavaScript 仅作为 `dist` 构建产物。Inspector 贡献聚合保留同 `id` 的候选及原对象身份，宿主先按 `docTypes` 和 `shouldRender` 筛选适用项，再按 `id` 去重并按 `order` 排序。浏览器回归验证实际加载的运行时入口。

底部标签可通过 `statusText(context)` 提供简短实时状态；状态或计数变化使用 `subscribe` 通知宿主，正文渲染更新无需通知标签元数据。

## 文件引用与运行身份

`PluginFileOption.rawValue` 和 `PluginFSTreeNode.id` 保持节点语义；新增可选 `remoteId`
和宿主确认的 `runtimeId` 供运行引用选择器使用。选择器统一调用 `getFileOptionRuntimeId`，
禁止退回 `rawValue`、路径、名称或从 ID 字符串中剥离前缀。缺失/冲突映射不进入可选项。
`runtimeId` 的节点同值只允许显式声明本地运行身份的宿主；Locode 在线宿主不继承底层本地缓存的能力。
插件不得更改标签、路径和编辑命令的 ID 语义。在线宿主负责在
轻量文件元数据中提供已确认的工件 ID；新选择的 Model、跳转、API 和菜单字段保存工件 ID，
旧字段不批量改写。菜单和登录页表单对无效绑定提示重新选择，保存前拦截；菜单后端另行校验
页面工件存在、属于当前应用且未回收。清空绑定仍然允许。

宿主命令 `workspace.resolveResource` 接受 `{ nodeId, docType? }`，返回
`{ nodeId, remoteId?, runtimeId, docType }`。Locode 在线宿主要求确认远端映射；缺失时拒绝，不能生成
运行链接。纯本地宿主允许返回本地身份。流程等插件通过该命令跨越运行边界，不直接读取
宿主 VFS。`engine.openResource` 可反向定位已有工件 ID，最终仍以节点 ID 打开编辑标签。

`workbenchViews.getTabLabel(tab)` explicitly projects fixed platform text alongside user-provided names (for example, a test target name followed by the localized “Tests” suffix). The host reads this only for tab display. The stored `fileName`, parameters, document, dirty state, and history remain unchanged. Use `useViewLabelForTab` for a fully fixed title; omit both when the stored business title should be displayed as written.

`DiagnosticProviderContribution.subscribe(listener)` 可通知宿主领域共享报告已经更新，宿主复用现有诊断刷新流程读取新结果；返回取消订阅函数。该通知不承载规则或正文，不增加另一套诊断存储。

`filesystem.listTree()` 与 `readFile()` 复用宿主现有文件清单和按版本失效的正文缓存；
`filesystem.subscribe(listener)` 仅转发现有 VFS/文件树变更通知，不新增轮询或缓存。
树节点可携带 `syncStatus/localRevision/remoteContentRevision/contentCached`，读取正文时的
`metadata-only → clean` 水合不代表正文变更。`remoteModuleId` 来自原生文档所属模块；
空字符串明确表示应用级归属，缺失表示归属尚未确认。该字段仅用于展示、分组筛选和结果失效，
不授予权限，也不能用文件夹名或正文中的声明猜测原生归属。

## 文件保存与成功确认

所有文件共用宿主的保存与冲突恢复。Renderer 修改正文时同步调用 `replaceDocument`，
`onSaveRequest` 只提交编辑缓冲、执行本类型必要校验，不能提前清除未保存状态。
宿主在实际保存成功后按文件 ID 分发 `onDidSave(content)`，参数是实际持久化正文；
在通知之前，渲染器先接收宿主确认的工作正文。历史基线可在此更新，不能重新执行保存、
重放旧正文或把保存期间的新编辑标成已保存。失败不发成功通知。

冲突比较和“使用服务器内容 / 保留本地并覆盖”由共享宿主处理，插件不另建覆盖逻辑。

## 文件问题报告

DiagnosticProviderContribution 返回 schema 的 ValidationIssue；文件和版本由宿主管理，不再使用 EditorDiagnostic 的重复结构、chain 或类型推导字段。页面/接口/流程只有共享 validateDocument 一套规则；其它已有领域 provider 只适配自己的原生报告。CanvasRendererHostRuntime.revealDiagnostic 接收同一问题，返回 revealed/not-found/unsupported；unsupported 由宿主打开 JSON 路径。定位不修改正文或历史。
