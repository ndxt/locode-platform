# `@shenbi/editor-plugin-app-settings`

Locode 应用设置工作台插件。

## 负责内容

- 左侧活动栏底部的设置入口
- `settings` workbench view
- 应用基础信息、运行配置、扩展脚本、应用内 IM 和唯一 Git 配置表单
- 对应的 Locode host command id 常量

## 边界

- 这是业务插件，不属于 `@shenbi/editor-ui` 宿主层
- 宿主只负责渲染 workbench view 与 activity item
- Locode shell / preview 负责提供后端命令绑定

## 应用内即时通讯

基本信息的“启用即时通讯”保存为 `appSetUp.im.enabled`，缺省关闭。
开启后显示“入口位置”：右下角、左下角、顶部栏，保存为 `appSetUp.im.placement`
（`right-bottom` / `left-bottom` / `header`）。未配置或非法值按右下角处理。
关闭开关只隐藏位置选项，保留选择，重新开启后继续使用；手机沿用相同位置。
运行设置只读写 `appSetUp`，保存必须保留表单不负责的字段，
包括应用入口 `pageCode`、其他扩展配置及 `im` 下的未知字段。
普通设置保存携带读取时的 `projectRevision` 字符串；宿主只提交普通可编辑字段，
不回写 `gitConfig` 或后端身份/计数字段。过期修订被拒绝，成功后重新读取设置。
运行端刷新应用配置后生效；它不是运行端本地保存的外观偏好。

## Git 配置

Git 配置只在此表单编辑，通过既有宿主命令桥接到专用接口：

- `GET /app/git/{applicationId}/config`：公开配置、修订和凭据状态。
- `PUT /app/git/{applicationId}/config`：公共字段、原 `expectedConfigRevision` 及
  `credentialAction: KEEP / REPLACE / CLEAR`；只有 REPLACE 提交新 Token。
- `POST /app/git/{applicationId}/connection-tests`：检测已保存配置，不提交临时凭据。

只支持 HTTP/HTTPS clone URL 和 Token，不提供 SSH 设置。分支、tag 前缀和提交者初值
使用后端返回的项目默认配置；有未保存改动时须先保存再检测连接。读取验证与写权限验证
分别展示，连接检测不创建测试提交，写权限在首次受控保存时确认。
Token 输入只存在于表单内存，提交请求后或切换项目时清空；GET 的凭据状态不回填 Token。
Git 保存不通过普通 ApplicationInfo 更新，修订冲突不自动取得新修订重放旧请求。

项目版本工作台提供 Git 保存、正式发布、整体/部分导出及功能模块导入，使用 shell 的严格版本命令桥接，并链接此唯一配置表单。导入 UPDATE 必须逐项确认后重新预检；每次预检保留原目标修订和代数。未结束操作只能核对或重试原操作；明确核对的未落库失败可以结束本地跟踪。

“版本与发布”是项目包导入、导出的唯一入口，统一使用数据库原生项目包。当前开发内容可以直接导出，无需先创建 Git 提交或发布版本；导出前须保存编辑内容并完成工作区同步，后端快照不包含浏览器本地待同步或冲突内容。IDE 工具栏不再提供前端 VFS 编辑文件 ZIP 打包；单文件 JSON、Markdown 和 React 源码导出继续保留。

项目版本上下文由宿主在打开工作区时自动加载。工作台提供“重新加载工作区”恢复入口，
通过 `PROJECT_VERSION_COMMANDS.reloadWorkspace` 交给宿主检查未保存内容和同步状态后重建工作区。
有未结束的版本操作时必须先核对并处理原操作，期间禁用重新加载。加载失败时保留当前表单、
版本列表与操作状态并展示具体原因；不修改项目代数、不重放旧请求、不清除项目内容或版本历史。
原“刷新”按钮只重新读取版本列表与原操作状态。

控制台“文件资源”后的“版本管理”标签管理当前页面、接口或流程。打开后按当前对象的原生身份查询 Git 历史，默认选择最新历史并只读预览；页面、接口历史下载保留 Git 的原生 PrettyFormat JSON 正文，当前下载通过宿主读取包含未保存改动的最新正文。流程单文件仅导出定义，宿主统一投影并使用 PrettyFormat，历史下载采用 `preview` 返回的投影正文，不重复序列化；投影失败时禁止下载未投影正文。页面预览复用引擎 `Container` 和 Ant Design resolver，使用无生命周期、数据源和业务请求的设计态，预览区域禁止交互；接口和流程分别复用 `GatewayDefinitionView`/`GatewayCanvas` 与 `FlowDefinitionView`/`FlowCanvas`，节点、端口、边、分组、阶段泳道、布局和工具样式与正式编辑器共同来源；仅允许平移、缩放和本地选择查看定义详情，不挂载编辑器宿主、加载上下文、执行接口、运行流程或保存。

`FILE_VERSION_COMMANDS.history/current/preview/replace` 由在线宿主兑现，不新增 PluginContext 服务。历史恢复和单 JSON 导入均先展示来源、当前完整正文及待采用正文，明确确认后以 `expectedContent` 核对工作副本再替换为 dirty 状态，继续使用原编辑器保存和撤销。宿主保持当前身份及归属，并校验对象类型；确认期间新编辑或文件切换拒绝过期替换。此入口不调用整项目 Restore，不发布对象。

流程 `preview` 返回 `{document, content}`，其中 `content` 为定义投影的 PrettyFormat 正文。流程导入、恢复忽略来源 variables、stages、roles、organizes，并保留当前对象上下文；面板和确认框提示正确维护这些上下文才能正常运行。确认只替换定义工作副本，不自动保存，不采用外来的模块归属或发布回执。

导入绑定显示来源路径、声明的引用位置和必需性；当前已授权模块与资源按可读名称选择真实原键。没有列表的对象、表关系或包外文件可在高级明确绑定中填写该类型的完整目标原键，由服务端验证实际对象与权限。固定页面、接口、流程、本体或元数据版本逐项填写来源版本对应的精确目标版本，不自动选择 latest，不生成权限回执。包外 PROJECT 必需对象缺失继续阻断；预检展示最终动作、绑定、访问权限与版本。导入计划仍只有既有八字段，重新预检不读取新 generation。

Git 历史的恢复入口固定完整 40 位来源提交，只恢复同项目的 FULL 开发态并保留原主键。预览展示 CREATE/UPDATE/REMOVE、来源及恢复前保护快照摘要，核对具体变更后才允许执行。宿主携带计划的全部七个冻结字段，在真实 clean workspace replacement 检查后记录原幂等键并发送。数据库已应用但 Git 待补时仍先按原回执完成一次缓存替换，之后只重试原 Git 操作。结果未知的旧冻结会话只核对原回执，继续保留跟踪；不能把获取新代数或重新恢复作为重试。

Git 比较固定两个完整提交，只读文件变化清单和两侧原始正文，不改写、解析或重新排版归档文件。

宿主测试位于 preview 的 project-version-workbench、ApplicationImSettings/ApplicationGitSettings
和 locode-shell 的 application-im-settings/admin-command-bindings；本包没有独立 test script。
