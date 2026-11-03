# `@shenbi/editor-ui`

`usePluginContext` 的 backend 代理绑定创建时的应用、租户及用户作用域；切换作用域或卸载后，旧代理的 request/capture 抛出 AbortError，防止异步任务通过可变 ref 转发到新项目。同一作用域内仍使用当前宿主回调，不因普通重渲染或语言切换重建协议。

`@shenbi/editor-ui` 是编辑器宿主层。它负责壳层 UI、扩展点容器、宿主桥接和可复用的 host hooks，不应该再承载 Files / Setter / AI 的主业务实现。

文件树新建表结构文件调用 `locode.database.createTableDesignDocument`，传递文件名和目标 `parentId`，由宿主创建空白文档并打开。未提供该宿主命令的本地工作区通过 `fs.createFile` 使用默认模板创建并打开。表结构文件创建与数据库连接资源管理是独立操作，创建失败按原错误提示，不改走其他创建流程。

`useWorkspaceHost` 只在 VFS 提供 `reloadRemoteFile` 时兑现插件的单件 `filesystem.reloadFile`。
它在读取前及基线提交前检查目标编辑 session、正文、dirty、保存、生成和工作区归属，
原生通知期间抑制该件自动重载，完成后以 `expectedSessionContent`
调用 `tab.reloadFromVfs`。该桥不使用 `force`，不提交其他同步项，也不丢弃脏工作副本。
同一挂载工作区/VFS 的同一目标并发读取共用在途原生读取与基线采用；请求结束后再次读取会重新加载。
React effect 重播不将第二个只读请求误判为恢复写入，真正卸载或切换应用/VFS 时旧请求仍拒绝采用正文。
恢复和写入操作不参与合并，原 dirty、工作正文及维护门禁继续生效。

文件冲突恢复统一执行用户选择：使用服务器内容替换本地工作副本，或把当前本地工作副本覆盖到服务器。
恢复前后比较实际正文，不因修订号增长或 dirty 镜像回显而要求重复确认；已完成 VFS 恢复后，
将实际采用的正文同步回打开的编辑器并清除旧历史。若等待期间确有新正文，则保留该编辑并单独报告，
不会自动合并，也不会将已应用的恢复误报为未执行。

保存前 `onSaveRequest` 只整理编辑正文；实际持久化成功才按文件 ID 分发 `onDidSave`。
宿主先让渲染器接收确认后的工作正文，再通知其更新历史基线，不重跑保存回调。
保存期间切换页签仍保存原文件，迟到回执不影响新页签；有后续编辑时保留当前工作正文。
`onRendererSaveNotify` 的可选 `contentAcknowledged` 元信息将确认回执与工作正文一起投影为 renderer 的 `contentAcknowledgement`，在替换正文前登记，避免渲染器把自身保存的归一化回显误判成外部变更。普通外部通知、切换文件和后续正文变化均使旧回执失效。
需求和计划共用 Markdown 编辑器，dirty 标记更新不重放旧正文；本体共用 JSON 编辑器。

AppShell 的二次插件上下文包装保持同一工作区及服务身份下的对象稳定。
树和标签通知造成命令表或回调变化时，命令分发从 ref 读取最新值，不重建插件上下文，
防止读取型 workbench effect 形成“重载→通知→新上下文→再重载”的循环。

`@shenbi/editor-ui/canvas-controls` 是可独立加载的画布控件入口，导出工具栏、缩放面板、浮动提示和工具模式类型，并自带 `canvas-controls.css`。应用内只读画布不必加载整个编辑器壳或 `preview-ide.css`；样式使用相同规则与主题变量，缺少 IDE 主题变量时使用内置颜色。工作台的 `preview-ide.css` 导入同一份控件样式，避免两套样式实现。

`@shenbi/editor-ui/json-document-editor` 提供 JSON 文档生命周期，可通过 `renderForm` 接入插件自己的表单。表单和 JSON 共用内容及 `editor-core` 的 History，保存/撤销/重做使用 `CanvasRendererDocumentContext`；插件不另建一份正文。可递增 `formActivation` 请求切入表单以定位诊断，不改变正文或撤销历史。无效 JSON 保留为宿主工作副本，但保存回调抛错。JSON 和 Markdown 编辑器通过 `registerWorkingDocumentHandlers` 提供实时正文读取和可撤销替换，供控制台单文件导入/历史恢复使用；宿主内容回显保留这次编辑的历史，独立远端替换仍重置历史。领域 Schema、业务规则及审批仍由插件和原有后台负责。

## 这个包负责什么

`@shenbi/editor-ui/workbench-navigation` 提供 `WorkbenchNavigation`，统一版本与发布、运行与监控、配置与管理的主侧栏外观。组件只渲染标题、图标、说明和选中项；打开页面、默认入口和业务状态仍由各插件管理。样式随轻量入口加载，不复制到各插件。

`WorkbenchViewHost` 统一兑现工作台页签的可选 `keepAlive`：已激活且仍打开的页面在切换页签时隐藏保留，关闭、临时替换、移除插件贡献或切换工作区/项目身份时释放。未访问的后台页签不会提前执行加载，未声明该选项的页面沿用原有卸载行为。每个保留页有独立的弹层容器，隐藏页的 Modal、确认框和选择下拉不遮挡当前文件；页面后台回调不能接管当前画布或 Inspector。它不修改 TabManager 的临时/固定规则，也不另建持久状态仓库。

`SidebarSearch` 统一组件面板及流程、接口大纲的搜索栏外观。它保留 Palette 的 sidebar/overlay
密度、输入框引用与原生输入事件，并通过 `addonAfter` 提供右侧扩展区，供大纲显示节点统计。

平台语言切换由 AppShell 的 locale 订阅刷新展示。贡献文字保持 string 协议，由 owner 在 `label/title/category/description` 上声明读取显式 namespace/key 的原生 getter；collect/merge 保留对象和 getter，显示投影 memo 依赖 locale，插件工厂、activate/cleanup、业务 store 和编辑文档不依赖翻译函数。固定 workbench view 可设置 `useViewLabelForTab: true`，顶部只投影当前 view.label，不改 TabManager.fileName；文件名和业务实例名继续显示原文。真实 Preview i18n 集成回归覆盖连续切换时的插件身份、生命周期、dirty 正文和撤销快照，组件库测试中的翻译替身不能替代这些证据。

品牌图标统一存放在 `src/assets/locode-logo.png`，壳层通过 `src/assets/branding.ts` 的模块资源 URL 加载，Preview 与 Locode Shell 入口调用 `applyLocodeFavicon` 设置同一文件作为浏览器图标。资源随 Vite 打包，不要求宿主应用在 `public` 目录复制图标。

底部状态栏固定为 22px 高，南大先腾与乐扣标识靠左，备案链接和版权信息居中，咨询热线靠右，保持单行；窄屏可横向滚动查看全部内容。页脚标识使用 `src/assets/centit-locode-footer.png`，联系与备案信息集中在 `branding.ts`，提示文字由双语资源提供。状态栏不再订阅后台任务或诊断，也不展示 Schema、编码和编辑器类型；任务进度、问题列表及原始 store 继续由对应功能维护。

JSON renderer 跨文件历史通过 AppShell 的 `getRendererHistory` / `setRendererHistory` 转接到 `CanvasRendererDocumentContext`，由应用现有 TabManager 保存。切回仍打开文件恢复匹配正文的历史；关闭和远端替换重新初始化。此扩展不改变页面/Gateway 自有历史，不在 editor-ui 中另建文件状态仓库。

- 宿主壳层与扩展点容器：
  - `AppShell`
  - `ActivityBar`
  - `Sidebar`
  - `Inspector`
  - `WorkbenchToolbar`
  - `CommandPalette`
- 宿主 hooks：
  - `useEditorSession`
  - `useScenarioSession`
  - `useEditorHostBridge`
  - `useSelectionSync`
  - `useNodePatchDispatch`
  - `usePluginContext`
- 页面上下文编辑和诊断基础：
  - `PagePanel` 中的参数、State、Method IO schema 编辑入口
  - 页面诊断中的 `params/state/method` 引用路径校验

共享画布鹰眼通过 `CanvasZoomHud.onMinimapViewportChange`（或 `CanvasMinimap.onViewportChange`）回传世界坐标中的视口左上角 `{ x, y }`。宿主负责更新滚动位置或图形视口并保持现有缩放；未提供回调时仅展示预览。点击视口外部会居中定位，拖动视口保留抓取偏移，拖动期间固定投影范围以避免边界变化引起抖动。

画布工具栏统一提供选择、抓手、适应画布和定位所选节点；适应画布同时调整缩放并将内容居中。宿主命令、菜单和快捷键沿用适应画布 `Shift+1` 及定位所选节点 `Shift+3`，不再提供独立的居中画布操作。自定义工具按钮可通过 `onPointerEnter` / `onPointerLeave` 展示悬停菜单。

## 当前稳定宿主边界

`usePluginContext` 按宿主实际能力透传可选的 `backend.captureProjectGeneration`，调用时读取最新宿主实现，保留 BIGINT 字符串及版本守卫异常。不支持该能力的宿主保持缺失，插件不能伪造项目代数或跳过版本保护。

`useWorkspaceHost.withProjectReplacement` 兑现原生 VFS 的干净项目替换能力：检查所有 dirty 标签及会话、加载和保存状态，冻结画布操作；VFS以原代数冻结并执行版本请求、原子重建缓存后，宿主关闭旧资源标签与历史并保留工作台。实际存储、outbox 及回执核对由 VFS 实现；缺此能力的宿主明确拒绝导入。

`useWorkspaceHost.reloadWorkspace` 为版本工作台提供干净编辑器重载：冻结操作并核对全部标签、会话、保存/恢复状态和持久同步队列，等待期间再次核对项目作用域与本地改动，最后执行宿主的原操作跟踪检查和页面重载。纯项目代数阻塞且没有待处理内容时可重新进入工作区；未保存、待同步、冲突或恢复内容必须先处理。不清缓存、不重置后台计数，也不为旧任务改写代数。

工作区兜底成功后，恢复面板将已落盘的备份交给 `reloadRecoveredWorkspace` 收尾：只关闭当前正文与备份 `working` 完全一致的未保存会话，使用会话 revision 检查关闭期间的新编辑，并在 React 提交干净状态、移除文件编辑的卸载提示后冷重载。备份缺少正文或编辑又发生变化时保留当前会话并提示；其他页面及独立业务数据的卸载保护继续生效。

`editor-ui` 当前只承接三类职责：

1. 壳层 UI 与扩展点容器
2. 宿主状态桥接
3. 对 `editor-plugin-api` 的运行时兑现

以下内容不应再新增到这里作为主实现：

- Files 业务逻辑
- 应用设置 / Locode settings 业务工作台
- Setter 业务逻辑
- AI Chat 业务逻辑

这些应继续落到 `packages/editor-plugins/*`。

## Markdown 文档视图偏好

Markdown 需求、计划及其它 `.md` 文档首次打开默认显示源码。源码、分栏、预览模式按稳定的工作区文档 ID 记忆，重命名、移动不改变设置；不同租户、用户和应用分别保存偏好。显示方式只写前端个性化配置，不写文档正文或项目 Manifest。

`markdown-view-preferences` 复用集中 `WorkspacePersistenceAdapter` 的 `preferences` 命名空间，以带作用域的文档 ID 管理一个聚合索引。每次打开或切回文档、修改模式时将有效期续到一周后；持续打开的文档每小时续期。宿主在初始化和每小时清理过期、无效记录，读取和写入也执行同样清理，可清掉不再打开的其它应用记录；关闭浏览器期间到期的记录在下次进入时清理。偏好读取失败使用源码，保存失败不阻止编辑和视图切换。

共享 `ResizableSplitPane` 默认左右排列，浏览器视口宽度小于 640 CSS px 时改为上下排列并隐藏左右拖动分隔线。该阈值按视口判断，不按侧栏或控制台挤窄后的容器宽度判断；页面内的表单、图表与嵌入式日志可保留各自响应式规则。

## 与插件平台的关系

IDE 一级导航及主面板由当前插件贡献，宿主不内置“配置与管理”“调试”入口或大纲、上下文主面板。组件、大纲、子视图和上下文继续随活动文件显示；任务贡献独立活动栏入口与主面板。租户管理通过标题栏进入，宿主按贡献的工作区模式统一过滤入口，不保留旧管理导航的特殊隐藏规则。

主侧栏贡献可声明 `keepAlive: true`。宿主在首次可见激活后保留组件，切换入口、模式或隐藏侧栏时仅隐藏面板，未打开时不挂载；移除贡献或切换工作区时卸载并清理。普通主面板仍在切换或关闭时卸载。

宿主仅合并当前导航贡献，已删除网站地图、搜索、发布管理和插件的旧占位项。顶部“搜索”使用 `WorkspaceSearchPalette`，通过“文件搜索”和“全文检索”标签切换；快捷键为 `Ctrl/Cmd+Shift+F` 或 `Ctrl/Cmd+P`。

文件搜索保留名称/路径查询、类型筛选和打开文件。全文检索在当前项目的可见文件中按关键词搜索正文，忽略大小写，并沿用类型筛选；结果显示文件、路径、行号和高亮片段，点击打开对应文件。行号对应字符串正文或格式化 JSON，不代表画布节点位置。宿主通过 `searchText` 传入 VFS 搜索能力并叠加未保存的工作副本，搜索不会保存或提交后台修改。Locode VFS 会批量读取缺失正文并补本地索引。最多显示 200 处匹配，读取失败、正文尚不可用或结果截断会提示用户缩小范围或重试；修改查询、类型、标签、工作区或关闭弹窗会取消旧查询。

`editor-ui` 负责兑现插件平台的运行时模型：

- 命令注册表
- 快捷键
- 菜单 / 上下文菜单
- 命令面板
- 插件激活与清理

对于声明了 `floatable: true` 的 `auxiliaryPanels`，`AppShell` 会在宿主内提供弹出、拖动、缩放和恢复停靠。模式、停靠宽度与浮动边界按“工作区 + 面板”持久化，切换停靠时保留同一个面板 React 子树；具体插件只声明能力并提供内容，不自行管理窗口状态。

辅助面板的 `render` 第二参提供稳定的 `headerActionsContainer` 标题栏操作目标。宿主标题栏保持 32px 高，插件可通过 portal 将原有按钮移入标题右侧，在同一 React 子树中保留会话状态与上下文；标题栏目标在停靠和浮动切换时不会替换，按钮区阻止指针事件触发拖动。不提供标题栏的面板收到 `null`。

停靠辅助栏按主容器的实际宽度减去当前文件上下文栏、Inspector 和画布保留空间计算拖动上限，达到上限后继续拖动不再增加内容宽度。容器或侧栏大小变化只约束当前展示宽度，不覆盖用户保存的停靠宽度；重新拖动从当前可见宽度开始，仅保存本次拖动后的实际宽度。窄容器优先减少画布的 320px 保留空间，避免辅助栏被裁到容器右侧；调整和模式切换保留同一个面板子树及未发送草稿。

但插件协议本身不在这里定义，唯一来源是 `@shenbi/editor-plugin-api`。

`Inspector` 会把画布的节点选择能力桥接为
`InspectorTabRenderContext.selection.onSelectNode`。插件从 Inspector 发起节点跳转时仍由宿主执行
真实选择，确保大纲树、画布选区和属性面板保持一致。

属性栏顶部由宿主统一展示当前文件 ID 及紧随其后的复制按钮，接口、流程、页面（含移动页面与 React 页面）和本体共用同一入口。复制使用活动文件的真实 `fileId`，不使用文档正文或选中节点的 ID；长 ID 可省略显示，剪贴板始终写入完整值。插件的属性内容不再重复显示文件身份行。

`editor-ui` 内部如果需要从 `PluginContext` 读取宿主能力，也应优先对齐 `editor-plugin-api` 的 grouped accessor 风格，不要在宿主层重新发明一组零散 helper。

## 当前冻结规则

1. `PluginContext` 的稳定服务面只有：
   - `document`
   - `selection`
   - `commands`
   - `notifications`
   - `dialogs`
2. `workspace / persistence / filesystem` 仅作为宿主桥接能力使用，避免把它们扩张成新的通用插件依赖面；其中 `filesystem` 由宿主兑现 `create/read/write/delete/query` 等桥接能力。
3. 新业务能力优先复用命令总线和上述服务面，或复用 `editor-plugin-api` 已有 accessor。
4. 新的插件扩展点或宿主能力，只有在足够通用时才进入这里。

## 页面上下文 Schema

页面上下文编辑以 `@shenbi/schema` 的 `ContextValueSchema` 为基础。`editor-ui` 负责把页面可编辑字段投影到统一 schema 上：

- 页面参数：写入 `PageSchema.params` 和 `PageSchema.paramsSchema`。
- State：保留 `type/default`，同时维护 `StateFieldDef.schema`。
- Method：保留旧 `params` 顺序，同时维护 `paramSchema` 和 `returnSchema`。

页面、接口、流程的必要静态检查统一调用 schema 的 validateDocument；复杂类型推导、跨文件引用扫描、unused 与预留语义检查已删除，不保留兼容检查器。

Gateway 接口上下文不在 `editor-ui` 实现，属于 `packages/editor-plugins/gateway`；两侧通过 `ContextValueSchema` 保持同一套设计语言。

宿主按当前文件/内容版本调度一次检查，useDiagnosticStore 保存一份报告；问题列表全量展示，节点、侧栏与属性从同一报告派生。隐藏层已删除；保存和发布不消费报告作为允许条件，检查失败也不阻断。定位复用真实选择/画布能力，不可直接显示的目标进入 JSON Pointer 对应的可编辑条目。轻量格式化入口为 @shenbi/editor-ui/validation，避免报告适配器加载整个宿主。

## 何时放进这个包

- 是宿主通用能力：放这里
- 是插件协议：放 `editor-plugin-api`
- 是某个具体插件：放 `editor-plugins/*`
- 是纯编辑器状态 / 命令：放 `editor-core`

## 参考

- 插件协议冻结：[`packages/editor-plugins/api/README.md`](../editor-plugins/api/README.md)
- 页面 / 接口上下文 Schema 设计：[`document/page/Description/contracts.md`](../../../document/page/Description/contracts.md)
- 跨包冻结结论：[`document/frontend/Description/contracts.md`](../../../document/frontend/Description/contracts.md)

## 调试数据生命周期

宿主用 `connectDebugWorkspace` 绑定工作区和打开文件集合，关闭释放执行数据、拒绝迟到回调。
trace 每文件最多 500 条/8 MiB，请求日志最多 200 条/4 MiB，单条详情 64 KiB，展示数据共享 32 MiB 估算预算。
预算只限制展示副本；实时状态编辑按需读取完整状态，禁止把截断预览写回业务状态。

## 普通文档编辑

`docType` 是文件节点、标签和会话的唯一类型。`requirement`（需求）与 `plan`（计划）使用 Markdown 编辑器；`tableDesign`、`ontology`、`page`、`mobile`、`api`、`flow` 使用各自的 JSON 设计编辑器；`ontoCandidate`（本体候选）使用 JSON 文本编辑器，React 页面及辅助模块保留 TSX。格式与扩展名由 `@shenbi/schema` 的 `DOC_TYPE_DEFINITIONS` 推导，未知类型不能作为通用 JSON 或 Markdown 文档打开。

持久化标签恢复时使用当前文件节点的 `docType`，保留未保存正文（包括空正文）与待加载标识。不单独升级旧字段，损坏的本地元数据使用现有同步/恢复入口处理。

JSON 文档编辑原语通过 `@shenbi/editor-ui/json-document-editor` 导出，插件复用保存、正文替换与只读行为，不复制编辑器。

## 文档会话、设计面板与 Inspector

文件打开状态由 `editor-core` 标签管理，`AppShell` 在正文就绪前只展示文件名和加载/重试界面，并暂停目标文件操作、隐藏属性面板。`useWorkspaceHost.handleOpenFileFromTree` 传递目录名称、路径和类型，数据库资源解析通过 `resolveFile` 返回实际文件，不自行抢占标签焦点。

`useWorkspacePersistence` 只持久化待加载文件的描述符及 `pendingFileIds`，不保存占位正文；恢复时通过可选 `openPendingFile` 使用宿主原有路径后台打开。此回调由 preview 组合，普通文件可直接使用 `tab.open`，不新增插件服务。

`@shenbi/editor-ui/json-document-editor` 同时导出 `useJsonDocumentSession`。hook 管理解析、有效/无效 JSON 工作文本、宿主保存、历史快照和 `beginEdit/commitEdit` 批次；不持有独立模型存储。宿主保存、撤销/重做及卸载前提交批次。原 `JsonDocumentEditor` 使用该 hook，原有 form/JSON 入口及默认编辑行为兼容。

本体与 ER 的领域设计视图通过控制台标签展示，不再挂载画布内的独立抽屉。宿主只管理控制台的标签、尺寸和最大化，领域行编辑、远端数据、保存仍由插件持有。

Inspector 与 AI 智能助手使用独立显示开关。打开、关闭或切换 Inspector 标签只改变属性栏，不会自动隐藏 AI 智能助手；本体、页面和 Gateway 编辑器遵循相同规则，停靠和浮动布局均保留助手原有可见状态及会话。

## 宿主底部 Panel 扩展

宿主将插件的 `bottomPanelTabs` 与 Console 内置标签统一展示，通过 renderer 的 `requestBottomPanelTab(id)` 打开并激活。显示、高度、最大化和关闭归宿主；活动标签按工作区和打开文件保留，不支持的文件回退内置标签，关闭文件释放。切换、收起和离开文件前调用标签的 `onDeactivate`，用于提交单元格输入。

文件编辑窗口中的控制台按当前文件类型展示前置领域标签，最后固定为 `文件资源`、`版本管理`：需求/计划仅展示固定两项；页面（page/mobile/react-page）前置 `问题`、`调试`；接口前置 `问题`、`日志与状态`、`调试`；流程前置 `问题`；数据库 ER 前置 `问题`、`设计`；本体前置 `设计`、`校验与发布`。任务页面中的控制台只展示项目级 `文件资源`。单文件版本标签由 app-settings 贡献，只在文件编辑窗口出现，当前类型不支持版本操作时显示提示。本体模型的诊断列表由插件统一呈现在 `校验与发布` 中，宿主不为本体显示内置 `问题` 标签；文件树与文件标签的诊断徽标继续消费同一报告。

控制台标签和徽标保持单行、不压缩文字；宽度不足时只横向滚动标签区域，最大化与关闭按钮固定保留在右侧。

工作台页通过 `consolePolicy` 控制展示：设置与配置管理页禁用控制台及顶部切换按钮、命令和快捷键；任务、版本与发布页在每次打开或切回时默认收起，仍可手动打开项目级文件资源。进入对应活动栏或主侧栏时也收起一次。普通文件编辑及其运行调试自动打开逻辑保持原有行为。布局恢复不能重新展开受限制页面的控制台，后台打开标签不影响当前页。

接口“日志与状态”的日志内容由 runtime-monitor 的 `output` 标签贡献，与运行监控共享后台日志列表及详情；宿主不再生成模拟记录。定时任务状态区仍由宿主的 `JobStatusBar` 保持展示，接口 ID 使用文件系统确认的 `runtimeId`。

文件资源通过宿主命令访问当前项目关联的文件库，`ResourcePanel` 只呈现当前目录中的子目录和文件，以顶部路径导航。右键 `属性` 统一查看信息和修改名称；目录读写权限分别配置，访问判断由后台负责。同目录中完整名称相同的文件仅在前端合并展示，各记录仍以独立文件 ID 下载、改名、移动或删除，不引入后台版本模型。文件服务器资源确认后直接删除，不使用工作区对象的软删除或回收站流程。

资源工具栏以单行展示：左侧为目录路径和项目数量，右侧为新建文件夹、上传、ZIP 批量上传、打包下载、刷新与视图切换图标，图标提供悬停说明和可访问名称。工具栏不显示操作状态文字；操作失败仍通过错误提示或对话框反馈。

文件资源的“打包下载”对当前目录递归导出 latest ZIP，目录右键下载使用相同参数；下载设置目录名 `.zip`。“批量上传（ZIP）”通过 `locode.projectFiles.uploadZip` 传当前 folderId，完成后刷新当前目录，失败保留错误原因。文件属性和移动确认提示开发人员维护路径引用。普通多文件上传继续支持当前授权目录，设计器 static 限制不下沉到所有控制台上传。

领域正文、历史与异步控制器继续由 renderer 持有，底部标签只呈现领域视图。标签 `subscribe` 应仅通知标签可见性/徽标变化，内容订阅留在标签自身，避免内容更新反复触发宿主布局。最大化层级低于 Ant Design 弹框，底部高度可鼠标拖动或聚焦分隔线后使用上下键调整。本体与 ER 均接入该扩展点。ER 使用 renderer 持有的稳定 portal 展示容器，控制台标签仅挂载或隐藏容器，切换或关闭控制台不会卸载表数据暂存与关联编辑状态。

## 应用操作与文件元信息扩展

`AppShell.applicationActions` 在应用名称附近提供常驻展示插槽。
`CodexMcpSetupButton` 接收宿主的打开回调与 MCP 连接、工具活动状态，提供插头图标、浮动提示和连接指示灯；配置弹窗与实时状态采集由应用持有。
`AppShell.onOpenTenantWorkbench` 由宿主提供返回当前租户工作台的回调，仅应用编辑器模式的租户名称使用；不扩展插件协议。
`showRuntimePageButton` 可关闭默认运行入口，由宿主 `toolbarExtra` 提供领域操作。
`createWorkspaceFilesHostAdapter` 的 `extraFileNodeMeta` 与现有云图标等元信息组合，不替换同步提示。

后台文件找回由 Files 面板负责交互，`useWorkspaceHost` 仅将 VFS 检查与 `fs.recoverRemoteFiles` 目录命令桥接为显式回调，并传递工作区标识。提交不保存打开标签、不清空正文同步队列；切换工作区后旧请求结果不能刷新当前目录。`metadata-alias:` 冲突的只读副本通过单独回调读取，先核对冲突存在和本地正文未丢失，不走 `tab.open`，不新增通用插件服务。

清理空 `metadata-alias:` 提示复用冲突回调的 `accept-remote` 分支，仅归档提示，不接受或覆盖正文。宿主先重读同步详情，要求副本仍无正文且旧标签已关闭，没有未保存会话；不自动保存、关闭或丢弃任何会话。VFS 保留最终的事务核对、原始防护记录及迟到写入保护。
Locode 页面发布在 `apps/locode-shell` 接入后端，在 `apps/preview` 编排与呈现；
这些插槽不持有发布状态或增加通用插件服务。

## 草稿同步恢复

`useWorkspaceHost.handleResolveFileConflict` 是文件面板、编辑器冲突栏、MCP 活动与发布中心的统一恢复桥。它读取 `inspectSyncRecovery` 的完整影响范围，冻结所有涉及文件的未保存会话，在原子恢复前再次检查工作区和会话版本；取消、版本变化或备份失败不会强行覆盖。通过 `expectedRemoteRevisions` 保留用户比较时的远端版本，避免比较后又接受了其他版本。

VFS 的 `resolveFileConflict` 负责事务内保存已有本地/远端正文及可用基线、替换待同步任务与清理已解决冲突；缺少本地正文时仍保存已有元数据，不伪造正文副本。宿主只在恢复应用后按会话版本重载或关闭标签；保留本地必须等待后台确认。`handleOpenSyncRecovery(fileId)` 打开 preview 提供的恢复面板，候选包含队列、冲突和 `WorkspaceSyncDetails.fileIssues` 中没有队列的残留状态；缺正文时禁用保留/导出本地，提供从远端恢复。恢复不会自动发布，发布面板保持原选择供用户重试。

正文保存冲突统一通过 `file:saveConflict`（专用表结构保存也使用此事件）和既有 `file:externalConflict` 打开当前文件的简洁对话框。用户明确选择“使用服务器内容”或“保留本地并覆盖”，也可暂不处理、展开比较或导出本地原文；遮罩点击不关闭。选择复用同一恢复事务、备份与预检版本，不再弹第二次确认；失败保留对话框和编辑，刷新核对后重新选择。多个文件按顺序展示，同文件事件去重，切换项目清空待处理入口。异步同步仅在存在待提交操作及明确文件版本冲突证据时打开此入口；正常干净文件远端更新仍自动读取，不因计数变化弹窗。

`handleResolveFileConflicts(fileIds, resolution)` 批量恢复前只确认一次完整原子影响范围，并冻结当时的本地、远端和会话版本。逐组处理时跳过正在编辑、生成、保存、版本变化或提交结果未知的文件，返回明确的成功、跳过和失败结果；关联文件不能拆分恢复，已处理范围不会重复提交。

远端已移除的记录使用显式 `accept-deletion` 选择，对应“清理本地残留记录”和“清理所选残留记录”。普通批量接受远端仍跳过远端缺失项，不把恢复正文变成删除操作。清理沿用完整范围确认、备份与版本守卫，跳过编辑/生成/保存中的文件；成功后关闭干净旧标签并刷新列表，已处理的定向入口文件不能被重新加入候选。

品牌页脚默认显示。Web 构建参数 `VITE_SHOW_BRAND_FOOTER=false` 可仅在该次构建中移除整个页脚及其占位；未设置或为 true 时保持显示。容器运行时修改环境变量不改变已构建静态资源。该开关不影响顶部品牌、浏览器图标和第三方许可证。
