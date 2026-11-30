# Applications

## 首屏加载

运行态项目文档入口为 `/applications/<应用ID>/helpdoc`。默认框架的问号在新标签页打开当前应用的文档，部署时沿用应用运行端的路径前缀。项目文档仅在打开时加载，并提供加载提示。普通业务页和移动壳首页不提前加载文档编辑器及其编辑器宿主依赖。

运行端页面使用以下路径。每个应用都以 `/applications/<应用ID>/` 开头，便于 Nginx 按应用分流。默认部署共享静态资源和 API。

| 页面 | 运行端路径 |
| --- | --- |
| 应用首页 | `/applications/<应用ID>/app` |
| 业务页 | `/applications/<应用ID>/page/<页面ID>` |
| 项目文档 | `/applications/<应用ID>/helpdoc` |
| Swagger 文档 | `/applications/<应用ID>/swagger` |

业务页默认在应用框架中显示。`view=standalone` 让同一页面独立显示，`__locodePreview=draft` 读取草稿。手机壳和 IDE 的移动页草稿预览都使用 `/applications/<应用ID>/page/<页面ID>?view=standalone&__locodePreview=draft`。IDE 跨端打开页面时通过 URL 片段交接登录令牌（`token`）。运行端根据路径中的应用 ID 获取所属租户。

运行端未识别的地址显示 404。地址明确指向某个应用时，可点击“返回应用首页”，或等待 5 秒自动返回。地址不含应用 ID 或应用已不存在时，页面停留在 404。

业务页面可在 `onMount` 中用 `setQuery` 将默认筛选条件写入 URL。参数相同时跳过导航，参数变化时原地更新页面的 `params`，保留表单状态。`onMount` 每个页面实例只执行一次。显式导航到同一页面的另一条业务记录时，新实例按目标记录的参数初始化。

## Gateway 文件引用

业务页 URL 带 `__locodePreview=draft` 时加载页面草稿，页面发起的普通 Gateway 调用统一走 `/dde/runDraft/{接口ID}`。默认加载发布版页面，普通 Gateway 调用走 `/dde/run/{接口ID}`。文件下载在两种模式下都走 `/dde/run/{接口ID}`。

运行页和平台登录页的 Gateway 调用、下载始终携带当前应用范围。原生生成页可保存接口资源 ID，导入页可保存工作区文件节点 ID，两种当前引用均由后台在该应用内解析，再执行接口原有授权。

调用采用现有 `legacy` 引用种类的双身份解析能力（名称是已有协议字段，不代表允许跨应用回退）。节点歧义、类型错误及接口实际所属应用不匹配仍拒绝。不能统一按 `resource` 解析节点，也不能统一按 `node` 拒绝原生资源 ID。

## 页面运行宽度

运行页按应用 Outlet 或直接入口的实际可用宽度布局，允许父容器收缩，溢出内容由运行页或
组件自己的滚动区承载。`viewport.width` 是设计画布的模拟宽度，不转换为运行页的
`min-width`；设计画布的固定尺寸与运行布局相互独立。需要固定宽度的内容通过容器的
`style.width`／`style.minWidth` 或表格的 `scroll.x` 明确设置。

## Ant Design 全局默认配置

入口通过 `ApplicationsLocaleProvider` 为桌面端 Modal 设置 `mask.closable: false`，
默认点击外部遮罩不关闭。页面显式设置的 `mask.closable` 或既有 `maskClosable` 优先，
不改变关闭按钮、取消按钮及 Esc 的原有行为。嵌套主题和语言 Provider 继续继承该默认值。
应用启动时调用 `configureApplicationsAntdStaticMethods`，用同一 Provider 包裹 Ant Design
静态方法的 `holderRender`，使静态弹框及消息共享应用语言；静态弹框同样保留显式配置优先级。
`App.useApp().modal` 和 `Modal.useModal()` 使用调用处的上下文；移动端 antd-mobile 保持原行为。

## 流程实例图

业务 PageSchema 使用 `FlowInstanceView`。运行宿主按 `flowInstId` / `flowCode`
通过实例接口获取已授权快照，原样交给设计器共享只读实例视图；图形使用实例绑定的
正式流程版本，不查询最新草稿。切换实例时立即清除旧图并忽略过期响应。
显式 `data` 优先于接口读取；无节点、加载失败与加载中分别显示对应状态。

组件共用设计器节点、连线路径、缩放、缩略图和进度正文，不注册流程办理或编辑命令。

## 应用登录和框架页面

内置模板固定存放在 `src/builtin_pages/login/<template>/index.tsx` 和
`src/builtin_pages/framework/<template>/index.tsx`，各自包含 `styles.css` 和页面测试。
当前模板为 `login/default`（`login-default`）、`framework/default`（`framework-default`）和 `framework/assistant`（`framework-assistant`）。
共用展示组件和样式位于 `src/builtin_pages/shared`；路由、认证、菜单、页面装配、
IM 和反馈等宿主能力位于 `src/runtime/application_pages`。已移除原 `src/login` 和
`src/admin` 实现路径，无旧路径转发、别名或页面副本。

新增模板依次创建模板目录，在 schema `types/application-runtime.ts` 注册角色及中英名称键，
在 `src/builtin_pages/registry.tsx` 将稳定 ID 绑定到组件，然后完善测试和此说明。
同步后台 `ApplicationConfigurationFields.validatePageRef` 的内置 ID／角色校验；完整规范见
[内置页面目录说明](./src/builtin_pages/README.md)。
设置中保存 schema 注册的稳定 ID。模板目录由运行注册表映射，页面样式限定模板根节点。默认框架不会被其他模板引用。

`appSetUp.loginPage` 与 `appSetUp.frameworkPage` 都采用 `{ source, id }`：
`builtin` 选择注册的稳定 ID；`platform` 选择当前应用真实平台页面 ID，正式运行读取已发布定义。
未设置、null 或空字符串采用默认模板；非法对象和非空旧字符串会显示配置错误。
业务入口仍由 `pageCode` 控制，未指定时使用当前可访问菜单第一页，无可用页时显示空状态。

`framework-assistant` 在 Web 运行端提供业务助手会话、对话和业务页签。应用宿主提供目标应用作用域以及一个
`ApplicationWorkspace`，API 补参使用可同步的临时页签，正式页面使用现有路由与页签规则。
正式应用中的框架助手与页内 `default` Profile 共用会话，设置 `appSetUp.optAgent` 仍控制助手策略。

运行端允许访客访问公开页面，仅后台明确未登录响应或用户主动登录时展示登录页面。
会话恢复探测采用静默认证失败；业务未登录信号按请求合并，每次失败过程至多恢复一次，
同一请求成功后清除该请求恢复标记。403 显示公共权限提示，网络错误保留原页面处理，不打开登录；登录后恢复原路由读取，
不自动重放保存、删除等写请求。IDE 仍保持其既有登录行为。

业务页统一使用 `runtime/access-feedback/RuntimeAccessBoundary` 和
`RuntimeAccessFeedback`。PageSchema、React 页、移动缓存页和平台框架均接入同一边界；
页面定义、页面初始化及已识别主查询的权限失败展示整页提示并卸载业务内容。
保存、删除、导出、文件操作及子模块的权限失败只展示公共操作提示，保留页面和已填内容。
边界按实际 HTTP/业务码及明确的权限错误文本判断，不改变后台角色授权。
页面级拒绝状态保持锁定，并发成功响应不会恢复页面；重新进入页面或登录恢复后
创建新的边界。普通业务校验、网络故障继续使用原有错误处理。
已接管错误使用引擎的 `runtimeAccessHandled` 标记，动作链跳过原错误红条和弹出消息、
终止后续动作，并保留 `finally` 清理。平台登录表单保留原有登录错误行为。

作用域是本地调用意图，不是 HTTP 方法推断或服务端权限授予。根生命周期及自动数据源
提供页面读取意图；主查询 API 被识别后，交互重查仍可触发页面级提示。UI 操作及嵌套
Model 默认是操作级，下载始终是操作级。未声明的请求使用操作级提示，明确的作用域优先。
React 主读取可通过 `locode.request`／`locode.gateway` 的 `accessScope: 'page'` 声明，
其他 React 请求默认是操作级。作用域不会进入 API 参数、请求体或头。

FileUpload 的整文件、分片、元数据、删除、预览、下载和图片缩略图请求使用当前页面的
公共权限边界。预览及下载授权读取文件后使用临时 Blob URL，保留下载文件名并清理 URL；
controlled 模式仍委托页面回调。AgentBubble 仅将平台文件上传接入该边界，聊天附件、
工具和审批授权保持独立。公共授权 fetch 不覆盖 multipart、二进制或表单的 Content-Type。
文件及流程实例图通过操作级公共处理显示友好的局部终态；操作拒绝不会移除父页面。
普通加载失败继续使用原错误处理。操作 403 保留输入；401 仍执行既有全局认证恢复流程，
可能重新挂载页面，此次没有改为重放写操作或改变登录机制。

平台 PageSchema 可使用 `ApplicationLoginForm`、`ApplicationMenu`、`ApplicationUserMenu`、
`ApplicationImEntry` 和 `ApplicationOutlet`。框架必须且只能挂载一个 Outlet；模板切换清理实例，
业务路由切换保持框架实例。顶部 IM 需要一个 `ApplicationImEntry`，访客不初始化 IM 或反馈。
React 页面从 `@shenbi/locode-runtime-components` 导入同一组组件及 `useApplicationPageHost`，
编译白名单使用宿主的同一模块实例，Provider 和页面之间共享上下文。

登录宿主在 `params.auth` 提供提交状态、错误、验证码与目录，并在 `params.props` 注入
`onLogin` 和 `onRefreshCaptcha`，支持 PageSchema `callProp`；其他用户 props 保留，保留名称由宿主覆盖。

验证码开关由后台 `LOCODE_LOGIN_CAPTCHA_ENABLED` 控制（默认开启）；宿主读取
`/sys/auth/loginConfig`，失败时按开启处理，通过 `captchaEnabled` 与
`loginConfigLoading` 传给内置和平台登录页面。修改密码仍要求验证码，成功后仅清理本机登录。
框架通过 `params.application.configuration` 或 `useApplicationPageHost().configuration` 读取
`appSetUp`。内置模板也接收 `configuration` prop，包括 `powerLimit` 和 `heartbeat`；
`heartbeat: true` 表示禁用心跳。模板可以自行消费这两个参数，当前默认模板尚未主动消费它们，
宿主不以这两个参数强制认证或重建心跳逻辑。后台 API 权限始终由后台独立判定。

应用运行时使用 `ApplicationRuntimeLayout` 提供应用菜单、页面和用户菜单。
业务页默认挂载配置的应用框架。`surface` 为 `mobile` 的页面在框架内容区渲染，
保留移动组件、页面缓存和返回状态。手机壳和 IDE 可通过同一业务页地址的 `view=standalone` 独立预览页面。
用户菜单中的
“问题反馈”位于主题设置下方，打开当前应用中本人创建的问题列表。默认仅显示未关闭的问题，
“显示全部状态”开关包含已关闭问题，后台按创建时间倒序分页。
列表、修改、详情和评论全部由任务模块的轻量 `IssueFeedbackDialog` 提供。
运行时默认框架仅创建当前租户、应用、用户、页面资源和专用上传的接入上下文，然后调用该组件，
不查询 IDE 任务权限或成员。反馈业务 UI、状态逻辑、样式及双语文案均维护在任务模块中。
未关闭且未分配的问题提供修改和删除；删除须经确认。已分配或关闭的问题提供查看。
所有问题均可点击标题查看详情和评论，并与项目成员添加评论互动。后台独立校验本人归属、租户和状态。

列表上方“反馈问题”打开与 IDE 共用的缺陷表单，固定 Bug 模板与标签。普通租户用户可创建，
负责人和自由标签不可修改；反馈直接提交当前应用及其租户。模板章节检查仅显示建议，缺少内容
或删除章节均可保存，标题仍必填。提交成功或放弃草稿后返回列表并重新读取；返回列表和关闭
弹窗保留未提交草稿。

草稿按租户、应用和用户隔离保存在浏览器中。关闭弹窗保留草稿，表单“放弃”经确认后
清理草稿；提交时锁定关闭和返回入口，成功后清理。`Ctrl/Cmd+S` 在新增或修改反馈表单打开时提交并拦截
浏览器另存为。修改草稿还按任务隔离，保持原类型、模板、标签、负责人和状态。
反馈列表、详情、评论和编辑器沿用任务模块的布局和主题。

粘贴截图调用任务模块的 `prepareFeedbackAttachmentFolder`，由任务模块准备并校验当前应用的
专用反馈目录；运行时仅通过文件上传端口上传，沿用登录 token。目录 `attachments/feedback`
由后台按应用及租户授权创建，运行时不查询文件库列表或调用 IDE 文件命令。

## 子页面导航与菜单定位

原生运行端 `navigate` 在同一应用的标准页面路由间跳转时，只在浏览器历史状态中保存
最近 16 个来源页面 ID。无独立菜单的子页沿用最近的可见来源菜单；有独立菜单的目标页
优先选中自身。菜单点击开启新的来源链，跨应用或无有效来源的直接入口不继承菜单。
该状态不进入 URL、表单参数或业务请求，刷新同一历史条目和前进/后退仍可还原定位。

框架宿主保留真实 `currentPageId`，以 `menuPageId`、`menuOpenKeys` 与 `onMenuOpenChange`
单独提供菜单选中和展开状态；内置框架和 `ApplicationMenu` 使用同一结果。菜单定位只
匹配后台已经返回的可见菜单，不增加页面、菜单或接口权限。直接打开没有独立菜单且
没有来源历史的页面仍不推测其归属；不按同名、文件夹、模块或用户角色猜测父菜单。

## 可选页面工作区

`appSetUp.workspace.mode` 缺省为 `single`；`tabs` 在桌面应用框架的唯一 ApplicationOutlet 中启用页签。配置沿用原应用保存接口，菜单策略存入 `menuOverrides[真实moduleId]`，不改变原生菜单授权。旧 navigate 默认当前页签；显式 `to.workspace` 可复用或新开，同页不同参数独立。

工作区区分数据刷新与页面重新加载。页面声明 `lifecycle.onRefresh`；保存成功后的 `refreshTabs` 精确通知来源实例或按 key/pageId 选择已开实例。隐藏页及有未保存内容的页等待激活且 clean 后合并刷新；未声明能力的旧页面不重挂。可选页面 workspace.title/dirty 支持动态标题及未保存保护，Model 子页的 dirty 汇总到所在页签。

每实例独立路由、执行状态及浮层。确认账号和应用租户后，页签布局在 sessionStorage 中按租户、用户、应用和预览来源隔离。匿名页签只在内存中使用。个人主题和布局按当前应用保存，语言和侧栏宽度在同源设备上共享。浏览器历史语义保持不变，手机壳与独立页面入口沿用原行为。完整写法与生成规则见 [工作区使用说明](../../skills/locode-page/references/workspace-tabs.md)。
