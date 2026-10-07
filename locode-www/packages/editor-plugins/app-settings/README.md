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

## 页面布局

设置页的项目组员与配置表单默认左右排列，仅当浏览器视口宽度小于 640 CSS px 时改为上下排列；侧栏挤窄页面不会触发该切换。上下布局中组员区域按完整内容展开，不再限制成员列表高度，配置表单紧随其后，整页滚动。内部表单字段继续使用自身断点，不改变应用运行端布局。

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

“版本与发布”是项目包导入、导出的唯一入口，统一使用数据库原生项目包。当前开发内容可以直接导出，无需先创建 Git 提交或发布版本；导出前须保存编辑内容并完成工作区同步，后端快照不包含浏览器本地待同步或冲突内容。IDE 工具栏不提供 VFS ZIP 或 JSON 导入/导出，保留 Markdown 下载与独立 Figma 导入；单文件操作统一到控制台“版本管理”，运行实例 JSON 在实例页面下载。

项目版本上下文由宿主在打开工作区时自动加载。工作台提供“重新加载工作区”恢复入口，
通过 `PROJECT_VERSION_COMMANDS.reloadWorkspace` 交给宿主检查未保存内容和同步状态后重建工作区。
有未结束的版本操作时必须先核对并处理原操作，期间禁用重新加载。加载失败时保留当前表单、
版本列表与操作状态并展示具体原因；不修改项目代数、不重放旧请求、不清除项目内容或版本历史。
原“刷新”按钮只重新读取版本列表与原操作状态。

`settings` 声明 `consolePolicy: 'disabled'`：设置页隐藏控制台，顶部控制台按钮禁用，
命令面板和 `Ctrl/Cmd+J` 也不可开启。`project-version` 声明 `close-on-enter`：进入或
重新打开“版本与发布”页面时关闭控制台，用户仍可用顶部按钮或快捷键手动打开。
普通文件编辑窗口继续使用原有控制台及单文件版本操作。

文件编辑窗口的控制台固定以“文件资源”、“版本管理”收尾，任务页面只展示“文件资源”。“版本管理”只在文件编辑窗口出现。单文件操作支持页面（含移动页面）、接口、流程、Markdown 需求/计划、数据库模型、本体和普通 JSON 文档；当前类型不支持单文件版本操作时显示空状态，不调用版本命令。页面、接口、流程分别按 pageId、optApiId、flowCode 查询历史；其余类型按 ApplicationDocument.docId 查询 CURRENT 文档历史。历史来自项目 Git 提交，普通保存不会自动产生 Git 历史；无历史仍可导出当前内容和导入文件。

当前导出合并服务器原生正文与最新未保存工作内容。Markdown 导入/下载使用原始 `.md`，Git 文档封套只在宿主读取时解码；其他类型仅接受原生 JSON，不支持旧编辑器 JSON 格式。流程单文件仅含定义，历史和当前导出均剔除角色、变量、组织和阶段配置，完整配置通过“版本与发布”导入模块。JSON 文档预览只展示正文；Markdown 复用只读文本预览，页面/API/流程复用设计态预览，不执行请求、脚本或保存。

`FILE_VERSION_COMMANDS.history/current/preview/replace` 由在线宿主兑现，不新增 PluginContext 服务。历史恢复和文件导入先展示来源、当前正文及保持目标身份后的待采用正文，确认后以 `expectedContent` 再核对工作副本，替换为 dirty 状态并接入原编辑器撤销。宿主保持当前对象身份、名称、归属、文档类型和审计信息；本体还保持 scope/ontologyId/分组及目标修订，并移除评审凭据。确认期间新编辑或文件切换拒绝过期替换，不自动保存、发布或整项目 Restore。文件上限 16 MiB，空 Markdown 可用于清空正文。

`preview` 返回 `{document, content}`：`format: 'native'` 读取 Git 或单文件原生 JSON，`format: 'markdown'` 读取 Markdown 原文；`forReplacement: true` 返回保持当前身份后的预览。Markdown 返回的 content 是原文，其余为原生 JSON，流程为定义投影。确认替换采用这些正文，不重复改写 Markdown 或脚本。接口导出和正常保存更新 gatewayEditorDocument 时保留真实 schemaProps 的其他字段。

导入绑定显示来源路径、声明的引用位置和必需性；当前已授权模块与资源按可读名称选择真实原键。没有列表的对象、表关系或包外文件可在高级明确绑定中填写该类型的完整目标原键，由服务端验证实际对象与权限。固定页面、接口、流程、本体或元数据版本逐项填写来源版本对应的精确目标版本，不自动选择 latest，不生成权限回执。包外 PROJECT 必需对象缺失继续阻断；预检展示最终动作、绑定、访问权限与版本。导入计划仍只有既有八字段，重新预检不读取新 generation。

Git 历史的恢复入口固定完整 40 位来源提交，只恢复同项目的 FULL 开发态并保留原主键。预览展示 CREATE/UPDATE/REMOVE、来源及恢复前保护快照摘要，核对具体变更后才允许执行。宿主携带计划的全部七个冻结字段，在真实 clean workspace replacement 检查后记录原幂等键并发送。数据库已应用但 Git 待补时仍先按原回执完成一次缓存替换，之后只重试原 Git 操作。结果未知的旧冻结会话只核对原回执，继续保留跟踪；不能把获取新代数或重新恢复作为重试。

Git 比较固定两个完整提交，只读文件变化清单和两侧原始正文，不改写、解析或重新排版归档文件。

宿主测试位于 preview 的 project-version-workbench、ApplicationImSettings/ApplicationGitSettings
和 locode-shell 的 application-im-settings/admin-command-bindings；本包没有独立 test script。
