# 浏览器存储隔离方案：多租户、多应用与两类助手

状态：IDE 最近项目、Gateway 调试历史、未保存文件、单文件提交回执、ShenBi 调试与子任务恢复，以及 8890 页签和本地外观的隔离已实现。运行端默认框架的跨设备设置同步与页面保存事件仍为需求记录。[8890 运行时存储明细](application-runtime-storage.md)

## 从两个同时打开的页签出发

用户 U 登录后，一边打开租户甲的应用 A，一边打开租户乙的应用 B，同时可在 admin 中维护租户丙。在本机，A、B 共用 8890 的登录缓存；admin 可使用同一账号，但使用 5173 自己的缓存。A、B 各自取路由中的应用 ID 和后台返回的所属租户，admin 使用自己选中的丙。刷新 A、在 B 中打开助手、在 admin 中更换租户，均不能改变另两个页签的请求目标。应用查询使用宿主的 `app.applicationId`，字典、角色、菜单和能力目录由服务端按请求鉴权。[租户合同](permission-model.md#应用请求的租户上下文)

浏览器以协议、主机和端口区分源。5173 与 8890 的 localStorage、sessionStorage、IndexedDB 各自独立；同源部署时，路径不同并不提供这种隔离。localStorage 和 IndexedDB 跨同源标签共享，sessionStorage 通常只在本标签内恢复；复制标签或带 opener 新开可能获得初始副本。**键的归属用于避免产品串读，不能用来代替服务端鉴权，也不是对同源脚本的保密边界。**

### 一个登录身份可以打开多个应用

在**同一浏览器配置文件、同一前端源、同一平台环境**内，设计约定为一个活动账号。各页签共享已核验的登录身份和凭据，各应用只引用它，不复制令牌或用户资料到每份设置、草稿和助手历史。用户可以同时处理多个租户，也可以在同一应用开多个页签；角色、成员关系及数据范围仍按目标应用校验。另开普通窗口或新标签不会获得第二个独立登录。若改登 V，这是该登录范围**更换账号**，不能让原页签继续显示 U 的内容、却以 V 的身份提交。

8890 和 5173 的管理／IDE 宿主会监听同源标签的登录缓存。账号或登录状态变化时，界面暂停使用旧身份并向服务端重新核验。同一账号仅续期、其他标签最近打开的应用或外观发生变化时，编辑器继续工作。[8890 监听](../../../locode-www/apps/applications/src/App.tsx) · [身份比较](../../../locode-www/apps/locode-shell/src/locode/auth-identity.ts) · [开发端认证](../../../locode-www/apps/locode-shell/src/locode/auth.ts)

若确实要 U 和 V 并行操作同一或不同应用，优先用**不同浏览器或独立浏览器配置文件**。用 Nginx 将应用映射到不同主机名也可行，条件是每个主机独立完成登录：API 可反代至同一后端，但浏览器应各自通过所属主机访问，避免共享父域或统一 API 主机的会话 Cookie，也不能由 SSO 静默选回同一账号或由 IDE 启动链接把另一身份交接过来。平台请求可同时携带 Cookie 和 `x-auth-token`，服务端按配置选用；跨源启动链接可写入目标源的令牌。**换 URL 路径不能隔离，单换端口虽隔离 Web Storage，Cookie 却不按端口隔离。** 验收应分别确认两个主机的 `/sys/auth/currentUser` 并检查刷新及退出后的实际身份，不能只看地址栏或头像。[请求客户端](../../../locode-www/apps/locode-shell/src/locode/client.ts) · [会话识别规则](../../../locode-platform-core/src/main/java/net/locode/platform/framework/session/SmartHttpSessionResolver.java) · [HTTP Cookie 的端口规则](https://www.rfc-editor.org/rfc/rfc6265#section-8.5)

## 现状：哪些数据共享，哪些已隔离

| 入口及数据 | 存在哪里、按什么查 | 同时打开多个应用或切换账号的结果 |
| --- | --- | --- |
| 登录与当前应用（8890、5173） | 各源分别在 `locode2_store` / `locode2_autologin` 保存登录。8890 和 IDE 由当前路由及服务端应用详情确定目标应用和所属租户，放在各自宿主内存中 | 标签可共用身份，各自独立打开应用。IDE 初始化项目时不再写全源共享的当前应用指针。[运行时明细](application-runtime-storage.md) |
| 8890 工作区与反馈 | 已登录页签的 sessionStorage 按租户、账号、应用与正式／草稿模式取快照。反馈草稿、主题和布局各有按账号和应用区分的本地键。语言与侧栏宽度按源共享 | 用户可在不同应用保存不同外观。匿名公开页的工作区只保存在当前页面内存。[页签与偏好](application-runtime-storage.md#浏览器偏好与页签恢复) |
| admin 系统管理 | 新开管理页时，依次取可用的 `?topUnit`、`locode.lastSelectedTopUnit:<userCode>`、服务端个人偏好及成员列表首项。应用列表卡片／列表模式、详情栏宽度是同源外观偏好 | 手动切换才更新本机记忆和服务端偏好。URL 指定的租户和自动选择仅用于当前页签。管理查询结果属于本次请求，其他 admin 页签的选择不会切换当前页签。[租户选择](../../../locode-www/apps/locode-shell/src/locode/useLocodePreviewHost.tsx) · [管理界面偏好](../../../locode-www/packages/editor-plugins/admin/src/components/AdminApplicationView.tsx) |
| admin 与 IDE 工作台 | IDE 编辑页签在 IndexedDB 的 `shenbi-workspace-persistence/records` 中，使用 `preview-debug` 命名空间，快照按环境、账号、应用所属租户和应用记录 | 切回原账号可恢复该应用未保存的正文；显式 admin 入口只加载管理工作台。[IDE 快照](../../../locode-www/apps/preview/src/hooks/usePreviewPersistence.ts) · [正文恢复](../../../locode-www/packages/editor-ui/src/hooks/useWorkspacePersistence.ts) |
| IDE 工件、最近项目和调试 | 最近打开时间按环境、用户、租户、应用存储。Gateway 历史另区分文件、任务类型及请求体类型。单文件提交使用项目版本的归属键并附加文件 ID | 原用户可按原操作核对提交结果。Figma 导入令牌仅用于打开的导入对话框，IDE 移除原来保存在本机的令牌。[项目与文件回执](../../../locode-www/apps/locode-shell/src/locode/project-version-receipt.ts) · [文件提交](../../../locode-www/apps/locode-shell/src/locode/file-version-commit-bindings.ts) · [VFS](workspace-file-sync.md) |

### 8890 页面设置与服务端个人设置

| 名称 | 谁使用、从哪里读 | 什么动作会保存 |
| --- | --- | --- |
| 应用公共配置 `ApplicationInfo.appSetUp` | 同一应用的所有用户；8890 打开应用后从 `GET /app/info/{applicationId}` 取框架、业务首页等配置，在宿主内存中使用 | 由有权限的开发／管理人员通过应用配置保存。业务用户改变外观不应改动这份配置。[应用配置合同](../../application/Description/access-and-runtime.md) |
| 8890 内置主题／布局 | 框架从当前账号、应用及所属租户的本地键读取外观。语言和侧栏宽度各用一个设备偏好键 | 修改或重置触发抽屉的 `onChange`，框架更新内存并保存到当前应用的 localStorage。[抽屉](../../../locode-www/apps/applications/src/runtime/application_pages/ApplicationSettingsDrawer.tsx) · [键与字段](application-runtime-storage.md#浏览器偏好与页签恢复) |
| 当前用户在某应用的个人设置 | `GET /sys/person/appSet/{applicationId}`（Java 方法 `currentAppSetting`）。用户取自登录会话；以 `userCode + applicationId` 定位，一人一应用一份 JSON，无记录时 DAO 返回 null | 同路径 **POST**（`updateAppSetting`）保存。请求体**整份替换**，没有按字段合并或版本冲突检测。5173 已使用保留标识 `locode`：启动时读取、用户切换管理租户时提交 `{topUnit}` 作为下次默认选择。8890 业务助手框架按实际应用 ID 同步栏宽。[栏宽契约](application-runtime-storage.md#框架与组件如何使用应用个人设置) · [接口](../../../locode-platform-core/src/main/java/net/locode/platform/system/controller/PersonalSettingController.java) · [存储字段](../../../locode-platform-core/src/main/java/net/locode/platform/system/po/UserAppSetUp.java) · [DAO](../../../locode-platform-core/src/main/java/net/locode/platform/system/dao/UserAppSetUpDao.java) · [开发端调用](../../../locode-www/apps/locode-shell/src/locode/application.ts) |

应用框架和前端组件都可以使用个人设置接口。框架可保存主题和布局，页面组件可保存每页条数等个人偏好。两者按同一用户、同一应用共享一份 JSON，各自决定读取和保存的时机。[框架与组件如何使用应用个人设置](application-runtime-storage.md#框架与组件如何使用应用个人设置)

**默认框架的个人主题与布局同步（待实现）**

默认模板 `framework-default` 从宿主 `ApplicationRuntimeLayout` 接收布局设置。宿主的 `useApplicationLayoutSettings` 负责读写本地偏好，设置抽屉通过 `onChange` 通知宿主用户修改或重置了设置。同步可以接在这两个现有读写点。使用平台自定义框架的应用也复用这个抽屉，通过用户菜单插槽提供入口；独立页面跳过框架。[默认框架模板](../../../locode-www/apps/applications/src/builtin_pages/framework/default/index.tsx) · [框架宿主](../../../locode-www/apps/applications/src/runtime/application_pages/ApplicationRuntimeLayout.tsx)

1. 打开应用并确认登录用户、目标应用和所属租户后，宿主用当前业务应用 ID 调用 `GET /sys/person/appSet/{applicationId}`。将返回的主题、布局字段应用到界面，并写入该用户在该租户、该应用的本地缓存。服务端没有外观偏好时使用框架默认值；读取失败时保留当前范围的本地设置。读取和回填都不触发 POST。
2. 用户修改或重置主题、布局时，宿主沿现有 `onChange` 更新界面、写入同范围本地缓存，并将本次修改同步到同一路径的 POST。服务端确认后才记为已同步。当前源上已有的通用布局键缺少所有者，不能据此认领为某个账号的个人设置。平台标识 `locode` 继续由开发工作台保存平台个人偏好。
3. POST 会替换该用户在该应用的整份 JSON。接入前需约定外观字段的独立位置和并发更新规则，保留其他模块已有字段，并避免跨页签覆盖或迟到的 GET 抹掉刚修改的值。现有个人设置还供 DDE 数据范围表达式读取。PageSchema 有表单事件与通用 HTTP 动作，尚无专用的“保存用户设置”事件。默认框架可以直接沿用抽屉的回调。[个人设置存储](../../../locode-platform-core/src/main/java/net/locode/platform/system/dao/UserAppSetUpDao.java) · [DDE 数据范围输入](../../dde/Description/data-scope.md) · [页面动作](../../../locode-www/packages/schema/contracts/action-contracts.ts)

### 运行态 AgentBubble（业务助手）

气泡在线时按当前应用和 Profile 取本人会话列表。选中会话后，按消息 ID 合并本机普通问答与服务端已有历史、办理卡和回执。另一台设备登录相同账号、打开相同租户的目标应用和助手后，可以继续已同步的 API 补参事项，并查看服务端回执。[前端会话客户端](../../../locode-www/apps/applications/src/runtime/agent/agent-runtime-client.ts) · [业务助手私人会话](../../im/Description/contracts.md#业务助手私人会话)

| 浏览器中的数据 | 现有隔离与寿命 |
| --- | --- |
| 能力目录、临时操作状态 | 内存实例绑定 `{userCode,topUnit,applicationId,loginEpoch}`。API、发布页、授权菜单摘要及 API／页面关键词结果保留 15 分钟，本人待办候选保留 60 秒。切回窗口后，下次使用时核对各来源的有效期。账号或登录状态改变、清空存储或收到 `locode-capability-invalidation` 广播时清空目录。广播只携带失效提示。[目录读取](../../../locode-www/apps/applications/src/runtime/agent/capability-store.ts) · [实例与失效](../../../locode-www/apps/applications/src/runtime/agent/use-capability-store.ts) |
| 用户选择的模型 | 发送区显式切换后，按后端环境、应用所属租户、账号、应用及 Agent Profile 保存到 localStorage，只保存模型标识。同范围的框架助手和页内气泡共享选择；浏览器限制存储时，本页仍可以切换。组件默认模型来自页面配置。[键与字段](application-runtime-storage.md#浏览器偏好与页签恢复) |
| 还没发出的文字、当前对话指针 | 作用域实例下的 WeakMap，再按可选的页面实例及助手配置分组，值为 `{input, sessionId?, inputs: Map<sessionId,string>}`。同一标签回到相同页面可恢复，整页刷新会丢失。无页面实例 ID 时，同配置气泡没有组件级独立草稿保证。[气泡](../../../locode-www/apps/applications/src/runtime/agent/AgentBubble.tsx) · [输入草稿](../../../locode-www/apps/applications/src/runtime/agent/conversation-draft.ts) |
| 已完成的普通问答及本机标题 | 只有 Node 在流结束时确认本轮可保存，浏览器才将用户与助手的文字写入 IndexedDB。数据库按后端环境、账号、目标应用所属租户、应用和 Profile 区分，会话内按服务端消息 ID 逐条存储。普通会话在本机可用首问摘要作标题，其他设备显示服务端标题。[本机正文与标题](../../../locode-www/apps/applications/src/runtime/agent/local-chat-history.ts) |
| 表单未同步的输入、导航参数、附件显示与流式回复 | 表单／导航的临时值按作用域、会话和修订号保留在内存；保存成功后按服务端修订号恢复。当前附件列表和流式内容是组件状态。没有为这些创建专属 localStorage、sessionStorage 或 IndexedDB 历史。[表单](../../../locode-www/apps/applications/src/runtime/agent/AgentFormPanel.tsx) · [导航参数](../../../locode-www/apps/applications/src/runtime/agent/AgentNavigationCard.tsx) |

IDE 画布用组件内存模拟气泡消息。8890 的业务助手框架只在正式入口挂载助手，草稿模式显示入口提示。已登录用户在 8890 预览含 AgentBubble 的 PageSchema 草稿时，页内气泡使用运行端的能力服务。正式和草稿工作区分别恢复页签，两者的业务会话按同一应用和 Profile 查询。[画布预览](../../../locode-www/apps/preview/src/runtime/ScenarioRuntimeView.tsx) · [页内气泡宿主](../../../locode-www/apps/applications/src/App.tsx) · [框架挂载条件](../../../locode-www/apps/applications/src/runtime/application_pages/ApplicationRuntimeLayout.tsx) · [应用框架](../../application/Description/access-and-runtime.md#业务助手框架试用版)

当前账号和应用归属已确认时，网络中断可只读查看本机近期问答。服务端明确拒绝访问时展示权限错误。浏览器存储不可用时，已完成的普通问答暂留当前页面内存。事项管理中的“清除本机文字”只清选中会话在此浏览器的普通问答与本机标题，服务端办理状态仍可核对。用户另行确认删除服务端会话并成功后，当前浏览器也会清理本机会话副本。打开历史不会重放提交或恢复另一台设备的页面输入。[会话管理](../../../locode-www/apps/applications/src/runtime/agent/AgentConversationManager.tsx)

### 开发态 ShenBi Agent

**ShenBi 的开发对话和附件保存在当前浏览器的项目 IndexedDB 中。** 更换浏览器或清理站点数据会影响本机历史的可用性。开发会话的保存、恢复和运行归属见[IDE 开发会话合同](../../shenbi/Description/contracts.md#ide-开发会话的保存与恢复)。

| 数据 | 现有键、载体和校验 | 建议 |
| --- | --- | --- |
| 当前选择的对话 | sessionStorage 的 `locode.agent.currentSession:` 加编码的 `[userCode,projectId,engineId]`，值为 sessionId。恢复时再验所有者、项目、引擎和可见根会话；存储不可用可退到本页内存。[指针与回读](../../../locode-www/vendor/claude-lib/packages/locode-bridge/src/currentSessionSelection.ts) | 保留页签级指针，补上服务端应用租户、应用身份；两个 IDE 标签可各开不同会话。恢复只选中会话，不自动续跑。 |
| 开发对话、附件、子任务和诊断 | 项目库 `claude-code-agent-locode-${safeDbName(projectId)}` 保存会话、附件、运行记录和 Trace。查看、导出或清理诊断前，以根运行关联的会话核对项目与所有者 | 批量清理仅处理当前用户可核验的 Trace。保留项目库和原始会话。[调试面板](../../../locode-www/vendor/claude-lib/packages/locode-bridge/src/LocodeAgentPanel.tsx) · [会话归属](../../../locode-www/vendor/claude-lib/packages/locode-bridge/src/locodeSessionOwner.ts) |
| 暂存工件、未决写操作 | 独立 IndexedDB `locode-agent-checkpoints/stage-records`，按 stageId 存，并有 `[applicationId,state]` 查询索引和进一步匹配。服务端已保存工件与本地待核操作是两份不同记录。[暂存库](../../../locode-www/vendor/claude-lib/packages/locode-bridge/src/indexedDbStageRepository.ts) | 按原操作、应用和所有者核对回执；不能把另一账号的记录当本次提交，不能在刷新／迁移时重新派发。 |
| 助手偏好 | 固定 IDE 壳的 `ai-agents:runtime-preferences`，经 workspacePersistence 保存。包含引擎、模型、助手／计划模式、思考设置、子助手模型和 Trace 配置。多个 IDE 项目会共用；这不是每个项目各自的配置。[偏好字段与写入](../../../locode-www/vendor/claude-lib/packages/locode-bridge/src/LocodeAgentPanel.tsx) | 语言、个人模型默认值可按账号共享；项目选用模型、模式、诊断级别等覆盖值按开发者＋租户＋应用保存。切换项目后重新验证模型可用性，未保存的覆盖不写成个人默认。 |

开发助手恢复已有会话时，先核对账号、项目与引擎，再尝试获取该会话执行时使用的同一把运行锁。另一个标签持锁时，打开会话可读取历史；取得锁后，才会将该会话遗留的未结束子任务标为中断。[恢复入口](../../../locode-www/vendor/claude-lib/packages/locode-bridge/src/runtimeHost.ts) · [会话运行锁](../../../locode-www/vendor/claude-lib/packages/locode-bridge/src/sessionRunOwnership.ts)

## 归属与恢复规则

登录凭据按源共享。路由指定应用，服务端详情指定业务租户。使用账号拥有的数据之前，宿主须确认账号、应用和租户。延迟的读取、保存或恢复操作仍须属于原宿主。会话续期时保留同一用户的编辑。8890 的页签恢复使用 sessionStorage。IDE 本地文件备份、ShenBi 开发对话与附件使用各自的 IndexedDB。运行端业务助手从本机 IndexedDB 恢复新普通问答，从服务端 IM 恢复已有历史和已同步的办理记录。

未确认归属的旧编辑快照和未决文件提交记录原位保留，不自动迁移、重放或分给首次登录的人。开发者仍可回到自己的新格式快照或按原操作标识核对提交结果。

IDE 的通用 JSON 客户端和 8890 的运行端认证 fetch 仅在发起请求的账号及凭据仍匹配时更新轮换令牌或处理未登录状态。另一个标签切换账号后，旧请求的迟到响应不会覆盖新账号的登录缓存。下载及后台恢复仍须按各自入口核验。开发端应用模块列表、租户详情等内存缓存的完整账号／权限失效规则属于后续工作。[通用客户端](../../../locode-www/apps/locode-shell/src/locode/client.ts) · [运行端请求](../../../locode-www/apps/locode-shell/src/locode/runtime-api.ts)

## 已实施与验收

**首个开发批次：IDE 最近项目和 Gateway 调试历史**

| 改动点 | 当前行为 | 验收条件 |
| --- | --- | --- |
| 最近项目 | 用户打开或刷新 IDE 且成功加载应用详情后，按环境、用户、实际租户和应用记录打开时间。旧页签因账号切换而重新核验权限，不计作新账号主动打开。切换目录或重新展开标题栏的选择器会重新取开发者应用目录；名称和可见范围来自目录，本地只提供打开时间。旧项目索引和活动项目指针不会进入业务 IDE 的最近列表。[打开记录](../../../locode-www/apps/preview/src/recent-project-history.ts) · [项目选择器](../../../locode-www/apps/preview/src/hooks/useProjectPicker.ts) | U、V 均能访问 A 时各自有独立的最近记录。服务端目录不返回 A 时，即使本地有时间戳也不显示 A。 |
| Gateway 调试历史 | 调试弹窗和运行面板使用同一宿主身份及应用范围，每个接口文件、任务类型及请求体类型各自保留最多 10 条记录。可恢复内容限于请求体模式及合法整数 `pageNo` / `pageSize`，执行接口时仍使用本次填写的完整参数。[调试表单](../../../locode-www/packages/editor-ui/src/ui/GatewayDebugRequestForm.tsx) · [存储字段](../../../locode-www/packages/editor-ui/src/ui/gatewayDebugHistory.ts) | 同一文件 ID 在不同应用或账号下历史互不可见。浏览器记录中没有原始正文、请求头、Cookie、上传文件或其他自由输入；未确认身份时可编辑本次输入。 |

2026-11-13 使用隔离的 Chrome 配置文件、真实 IDE 页面及模拟的会话和应用目录进行了首批验收。最近项目用例在切换账号时保留了原账号的编辑页，确认新账号的选择器仍为空，切回后恢复原记录，撤权后刷新会隐藏应用。Gateway 用例在两个租户的三个应用中打开同一文件 ID，确认分页值只在原账号的原应用恢复；实际检查 localStorage，正文、认证头、Cookie 和自由查询值均未写入新历史。旧全局历史不读取、不迁移。两项用例可在独立浏览器中复跑。[浏览器回归用例](../../../locode-www/apps/preview/e2e/ide-history-isolation.spec.ts)

**本次开发批次**

| 场景 | 验收结果 |
| --- | --- |
| 两个账号先后打开同一 IDE 应用和文件 | 在 IDE 编辑 Gateway 路由后切换账号，新账号看到服务端版本。切回原账号恢复之前的未保存文本。[浏览器用例](../../../locode-www/apps/preview/e2e/ide-history-isolation.spec.ts) |
| 同一 ShenBi 会话开两个标签 | 第二个标签不能中断第一标签正在运行的子任务。关闭持锁标签后恢复该会话，只更新本会话的未结束记录。[双标签用例](../../../locode-www/apps/preview/e2e/agent-trace.spec.ts) |
| 两个开发账号先后打开同一项目的调试面板 | 原账号能查看和导出本人的 Trace，另一账号看不到该记录。单条和批量清理均限于可核验的本人记录。本页正在运行的 Trace 会保留。清理已选记录后会取消选中并禁用该记录的导出。[浏览器用例](../../../locode-www/apps/preview/e2e/agent-trace.spec.ts) · [清理与选中状态测试](../../../locode-www/vendor/claude-lib/test/locode-debug-selection.test.ts) |
| 文件提交待核、Figma 导入 | 原提交者可用原幂等键核对或重试。另一账号不能读取这条记录。关闭 Figma 导入后再打开，令牌输入为空。[提交回归](../../../locode-www/apps/locode-shell/src/locode/file-version-commit-bindings.test.ts) · [导入回归](../../../locode-www/apps/preview/e2e/ide-history-isolation.spec.ts) |
| 同一账号在 8890 打开两个租户的应用，匿名访客打开公开应用 | 两个标签分别更改主题后，刷新各自保留。公开应用可以显示多页签，匿名访问不写入业务快照。[跨标签外观回归](../../../locode-www/apps/preview/e2e/application-im-drag.spec.ts) · [匿名工作区测试](../../../locode-www/apps/applications/src/App.test.tsx) |

页面“保存用户设置”事件仅记录。8890 主题和布局跨设备同步见上文的个人设置接口约定。

| 本次以外的整体验收场景 | 通过标准 |
| --- | --- |
| U 同时开甲/A、乙/B、同租户另一应用 C，以及甲和乙两个 admin 标签；交错查询、切换 admin、刷新、复制标签 | 各标签仍按自身目标查询；不会从 A 恢复 B 的设置、菜单、草稿或字典／角色；同租户不同应用也分开。 |
| 同一应用的正式／草稿运行页、两个相同配置的气泡、两个 IDE 引擎／会话 | 区分两个助手产品、运行模式、开发引擎；能力和输入不混用。同一会话重复打开可查看已保存版本，不能双写或自动重放；如要求两气泡独立编辑，须提供稳定实例标识。 |
| U 在一个同源标签退出，改由 V 登录；另一个旧标签仍有在途读取、流式回复或未决写回；另测 5173 与 8890 分源 | V 看不到 U 的最近项、会话标题、附件、调试参数、待核操作或未提交文件。原 U 经验证可取回属己工作。续期而账号未变时不丢编辑。分源分别检查服务端会话是否仍有效。 |
| 要求双账号并行的部署：相同应用分别从两个独立配置文件或两个代理主机名打开 | 两个入口分别登录 U 和 V，刷新、常规 API 和依赖 Cookie 的资源请求均使用各自的身份。退出 U 后重新核验 V 的独立会话；共享父域会话 Cookie 或使用同一凭据交接的部署不算通过。 |
| 默认框架接入个人外观同步后，用 U 在另一浏览器打开应用 A | U 能恢复在 A 保存的主题和布局。首次读取不触发 POST，修改或重置只更新 A 的个人外观，并保留个人 JSON 中其他字段。同时打开的 B 保留自己的设置。 |
| 仅撤甲/A 的权限、无权租户、断网、禁用浏览器存储、容量耗尽／旧记录归属不明 | 甲/A 的受限内容不再展示或提交，乙/B 仍正常；错误不当成空列表或授权，不从上个租户兜底。可恢复内容不静默丢失，重新联网／获权后只恢复当前范围，无法核实的写操作不重复执行。 |

上述浏览器验收使用隔离的浏览器上下文和模拟后端；IDE 与 8890 均运行实际前端。其余部署或升级场景仅列作候选检查。[平台待办](../backlog.md)
