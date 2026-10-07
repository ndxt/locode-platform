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
- 页面用例首版提供 DOM step runner 和固定步骤合同，运行容器由测试中心视图托管。

工作台的用例列表和详情主区在浏览器 viewport 宽度至少 640px 时保持左右排列，低于 640px
时上下排列并隐藏两区之间的拖动分隔条。详情内部的输入、结果和 JSON 对比区继续使用原有
980px 响应式规则及内部拖动分隔条显示规则。

## Workbench actions

用例列表头部保留新增、重新生成预置、批量执行启用用例和刷新入口，均有实际处理逻辑。
新增入口打开模板/名称/标签表单，确认后保存用例；取消不写入。
重新生成预置会替换当前目标的 `source: 'preset'` 用例，并保留非预置用例。
刷新重新读取当前目标的用例；这些入口不是占位按钮。

用例列表用于选择用例，删除位于当前用例的详情工具栏。删除通过 `window.confirm` 确认，
取消不写入；确认后保存移除当前用例的集合，成功才更新 store、统计和活动选择。
保存失败时显示错误并保留原用例集合和当前选择。没有行内删除或 Ant Design `Popconfirm` 交互。

执行器按用例正文的 `kind` 区分 `api`、`api-static`、`page-static` 和页面 DOM 用例，
平台语言和展示徽标不改写用例类型、业务名称、JSON 正文、实际响应或日志正文。

## Draft API

提供 backend 请求能力时，用例随目标文件的草稿读写：

| 目标          | 读取                                  | 保存                                     | 用例位置                                                            |
| ------------- | ------------------------------------- | ---------------------------------------- | ------------------------------------------------------------------- |
| API           | `GET /dde/info/draft/{targetFileId}`  | `PUT /dde/info/draft`，正文含 `optApiId` | `schemaProps.gatewayEditorDocument.tests`                           |
| 页面 / Mobile | `GET /page/info/draft/{targetFileId}` | `PUT /page/info/draft`，正文含 `pageId`  | `dataStructure.tests`，嵌套结构使用 `dataStructure.structure.tests` |

保存先读取原草稿，再替换其中的用例集合，保留其他草稿字段；写请求携带当前项目代数请求头。
删除用例同样保存剩余集合，不调用单独的用例 DELETE 接口。

没有 backend 请求能力时，或草稿接口读取/保存失败后，现有存储实现使用宿主 VFS 路径：
`filesystem.readFile(targetFileId)` 读取正文及顶层 `tests`，保存通过
`filesystem.writeFile(targetFileId, { ...原正文, tests: 用例集合 })` 保留其他字段。
仅提供 VFS 的 Preview / 本地宿主仍可加载和保存用例。
VFS 缺少读写能力或正文格式无效时会报告相应错误。

执行能力按用例和宿主决定：默认接口 sandbox、静态检查和有运行容器的页面 DOM 测试可在本地执行；
`remoteDebug` 依赖宿主的 `filesystem.executeFile`，缺少该能力时无法远端执行。

## Statistics persistence

Read the application statistics singleton through `GET /app/document/{applicationId}/testStats`.
Save one target through `PUT /app/document/test-stats/{applicationId}/{targetId}` with the target
statistics as the request body. The server locks and merges the target; clients must not replace the
entire statistics document or store statistics in a business module's table design.
