# Test Center Editor Plugin

测试中心插件用 VFS 文件树作为测试目标来源，将测试用例嵌入目标文件的草稿或 VFS 正文保存，
提供独立的测试侧栏与导航入口。

`createTestCenterPlugin()` 注册独立的活动栏入口、主侧栏面板、`test-center` 工作台视图和
运行命令。活动栏默认 order 为 91，位于任务（order 90）与版本与发布（Git）之间。
侧栏、用例工作台和运行命令共用插件实例内的 store；运行命令打开测试中心侧栏及目标用例
工作台后执行测试。任务侧栏只呈现任务导航与操作。

测试侧栏顶部与任务侧栏采用一致的图标、标题和简短说明布局，下方保留目标文件树及执行工具栏。

测试中心主侧栏声明 `keepAlive: true`，首次打开后切换任务、文件或隐藏侧栏仍保留组件，
使跨文件批量测试继续推进，并保留暂停与继续状态。未打开时不提前挂载；插件移除或
工作区变化时，宿主卸载并清理该面板。

`test-center` 工作台声明 `consolePolicy: 'close-on-enter'`。点击测试中心入口、切入用例
工作台或打开另一个测试目标时关闭控制台；顶部按钮和 `Ctrl/Cmd+J` 仍可手动打开。
控制台开关不改变测试中心侧栏的保活与批量测试执行状态。

## Scope

- 独立测试中心侧栏展示 `page | mobile | api` 文件，用于选择测试目标和执行测试。
- workbench view 展示用例列表、JSON 编辑器、执行结果和请求日志。
- 默认接口执行使用 sandbox runner，不写真实后端。
- 显式 `remoteDebug` 模式才会调用 `filesystem.executeFile(fileId, request, { mode: 'debug' })`。
- 真实 Debug 的步骤通过 `step.fileId` 选择接口，省略时沿用当前目标；`path` 记录请求路径，不按它路由到另一个接口。跨接口清理必须使用已确认的接口 ID 和实际方法，不能仅填写一个删除路径。
- 显式执行页面用例才挂载 `@shenbi/engine`，使用实际选中文件及 canonical Ant Design resolver，
  等待动作和 React 状态提交后执行 DOM、状态及原生 Gateway 请求断言。打开、预览和编辑不执行生命周期。
- 当前桌面基础组件可以实际执行；移动、嵌套 Model、扩展组件、直接 fetch、script 和 datasource
  缺少完整运行支持时返回明确的不可运行结果。原生 Gateway 沿用宿主的调试执行与权限。
- 本次执行记录实际源码摘要、原生文件身份、应用代数及请求回执。共享验收入口要求私有宿主观察、
  本轮 runId、完整用例正文、前后原生正文摘要及已注册需求/依赖全部匹配，才记录业务运行证明。
  JSON 历史、用例中的 passed 标记、未保存源码或用例差异均不能升级为本轮验收。
  stdio 当前没有实际页面宿主，只保留接口运行证明及明确的页面执行能力限制。

工作台的用例列表和详情主区在浏览器 viewport 宽度至少 640px 时保持左右排列，低于 640px
时上下排列并隐藏两区之间的拖动分隔条。详情内部的输入、结果和 JSON 对比区继续使用原有
980px 响应式规则及内部拖动分隔条显示规则。

## Workbench actions

用例列表头部保留新增、重新生成预置、批量执行启用用例和刷新入口，均有实际处理逻辑。
新增入口打开模板/名称/标签表单，确认后保存用例；取消不写入。
重新生成预置会替换当前目标的 `source: 'preset'` 用例，并保留非预置用例。
在线宿主打开或刷新用例时，单件重载当前干净目标的原生正文；用例和页面 schema 来自同一次读取。
脏正文、未知同步回执、身份或修订变化会明确拒绝，并保留已有用例；打开和刷新均不写回统计。
在线宿主另提供“更新统计”：重新读取该目标，以正文内保存的用例和 `lastRun` 重算统计，只写该目标的统计。
该动作不执行用例、不保存或修改目标正文，也不使用 store 中旧的运行结果。写入回执未知时只进行独立新鲜读取核对，
当前插件 context 内未确认的原回执会阻止下一次重复写入；不会自动重放 PUT。
该记录仅在内存 WeakMap 中保留，页面重建或重启后不会持久恢复。

用例列表用于选择用例，删除位于当前用例的详情工具栏。删除通过 `window.confirm` 确认，
取消不写入；确认后保存移除当前用例的集合，成功才更新 store、统计和活动选择。
保存失败时显示错误并保留原用例集合和当前选择。没有行内删除或 Ant Design `Popconfirm` 交互。

执行器按用例正文的 `kind` 区分 `api`、`api-static`、`page-static` 和页面 DOM 用例，
平台语言和展示徽标不改写用例类型、业务名称、JSON 正文、实际响应或日志正文。

接口生命周期结果的 `snapshot` 保留清理前最后一个主步骤的响应，完整请求记录仍包含主步骤和清理步骤。主请求失败、清理失败以及两者同时失败分别显示，中英文界面均保留失败断言的步骤名称；清理失败不覆盖主请求失败。生命周期没有主响应时实际结果留空，不展示清理响应或把清理耗时当主请求耗时，已有总耗时照常显示。整体通过/失败规则不变，HTTP 200 本身不代表业务验收通过。

## Test storage

在线用例加载通过可选 `filesystem.reloadFile(targetFileId)` 读取原生正文和顶层 `tests`，
本地宿主通过 `filesystem.readFile(targetFileId)` 读取自己的正文。
保存通过 `filesystem.writeFile(targetFileId, { ...原正文, tests: 用例集合 })` 保留其他字段。
删除同样保存剩余集合。Locode 同步 VFS 持有原生版本基线并执行 CAS，避免用例或 lastRun
覆盖并发修改；不确定的写入回执保留恢复身份，不重新执行已完成的业务请求。
仅提供 VFS 的 Preview / 本地宿主仍可加载和保存用例。
VFS 缺少读写能力或正文格式无效时会报告相应错误。
加载和保存前整批校验用例对象、caseId、目标 id/type、领域 content.kind 及显式 applicationId。
格式无效或显式跨应用、跨目标、跨类型均拒绝，不过滤或纠正归属，也不将它们折算为零用例。
读取失败时不能执行旧集合；已知本地用例仍保留供检查，统计写回保持零次。

执行能力按用例和宿主决定：默认接口 sandbox、静态检查和有运行容器的页面 DOM 测试可在本地执行；
`remoteDebug` 依赖宿主的 `filesystem.executeFile`，缺少该能力时无法远端执行。

## Statistics persistence

Read the application statistics singleton through `GET /app/document/{applicationId}/testStats`.
Save one target through `PUT /app/document/test-stats/{applicationId}/{targetId}` with the target
statistics as the request body. The server locks and merges the target; clients must not replace the
entire statistics document or store statistics in a business module's table design.
The explicit saved-statistics action rechecks the clean target after the statistics GET to detect
local edits and observed remote changes. This endpoint has no target-body CAS, so the summary is
not a server-atomic acceptance proof. Ordinary loads and case refreshes do not write summaries.
