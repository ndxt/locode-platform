# `@shenbi/engine`

`@shenbi/engine` 负责把 `PageSchema` 编译、运行并渲染成 React 页面。它是纯引擎层，不应该承载编辑器宿主逻辑或插件逻辑。

## 这个包负责什么

- 编译层：
  - 表达式编译
  - Schema 预编译
- 运行时：
  - 页面状态
  - 动作执行
  - watcher / datasource / computed
- 渲染层：
  - `ShenbiPage`
  - `NodeRenderer`
  - `ComponentResolver`
- Resolver：
  - `antdResolver(...)`
  - 自定义组件注册与解析

`usePageRuntime` 的 `onLifecycleError(error, lifecycle)` 可供宿主记录实际生命周期失败。
引擎保留错误日志，观察回调失败也单独记录，不自动重试生命周期或业务请求。

宿主已展示访问权限提示并卸载业务页面时，可用 `createRuntimeAccessHandledError` 标记请求失败。
动作执行器跳过该错误的页面 `onError`、校验错误回调和 `tryCatch.catch`，重新抛出以终止后续动作，
仍执行 `onFinally` / `finally` 清理。自动数据源结束该请求并保留清理，不触发业务错误回调。
引擎只识别显式 `runtimeAccessHandled` 标记，不自行判断 HTTP 状态或修改登录恢复、权限规则。

权限提示范围通过 `RuntimeActionExecutionOptions.accessScope` 单独传递：根页面的
`onLoad/onMount/onShow` 及自动数据源默认为 `page`，UI 事件、watcher 和直接方法调用默认为
`operation`，嵌套 Model 的初始化和文件定义读取也使用 `operation`。子动作和方法保留入口范围，
不因调试 scope 切换为 method 而丢失。宿主可根据曾以页面级调用过的 Gateway ID 识别主查询重查；
`accessScopeExplicit: true` 的请求不能被提升，`downloadGateway` 始终明确为操作级。

Gateway 请求的 `accessScope/accessScopeExplicit`、fetch 的 `RuntimeRequestInit.runtimeAccessScope`
及文件加载的可选第二参数仅供宿主选择公共整页提示或友好操作提示，不作为 API 参数、body 或 HTTP
headers 发送。既有单参数文件加载器与原生 fetch 仍可作为适配器。操作级已处理错误同样中断成功和
后续动作，保留 finally；页面状态与表单输入由宿主保留，不自动重放写请求。

Table 的动态 `columns` 和嵌套分组列的 `title` 支持已求值的 SchemaNode（例如 Tooltip 包裹文字）。渲染时通过 resolver 转为 ReactNode，不修改原始列数据；普通文本及 React 元素保持原样。

Descriptions 的标签和内容内边距统一为 `5px 8px`，设计预览与运行页共用渲染层样式。

命名 `Form.Item` 的 `required: true` 同时提供基础必填校验。已有数组 `rules`（包括空数组）
仅含 pattern 等其他校验时，渲染层合并必填规则并保留原规则，不修改源定义。
规则显式声明 `required`（包括 `false`）或包含规则函数时，保留其控制语义；
`required: false` 和未命名项不自动添加校验。判断使用已求值的动态 props。

嵌套 `Model` 可设置 `loadingVariant: "skeleton"`，在子页面定义及 Suspense 加载期间展示骨架。
优先使用宿主 resolver 的 `Skeleton`，未注册时使用静态骨架；省略此属性保留原加载提示。
此属性只控制模块加载阶段，子页面的数据加载状态仍由自身 Schema 管理。

`confirm.centered` 配置会传递给宿主确认框适配器或 Ant Design 静态弹窗；省略时不覆盖宿主默认位置。

`Container.variant: "query"` 是查询条件区的显式布局入口。共享内置组件维护 220px 最小
等宽网格、`8px 12px` 间距，并以局部 CSS 统一子树 Form.Item（包括列容器内字段）的
外边距、最小宽度及标签内边距。样式随组件进入当前文档，编辑画布、预览和业务运行页
使用同一实现；不需要宿主额外引入样式。普通 Container 仍使用原有 flex 行为。
页面可保留控件宽度、操作区 gridColumn 和特殊样式，避免复制公共默认配置。

运行时提供异步 `utils.exportTableExcel({ columns, rows, filename, sheetName?, rowKey?, totalRowKey? })`，按传入的表格快照生成并下载 `.xlsx`。列包含文本 `title`、`dataIndex`、像素 `width` 或嵌套 `children`；自动合并分组表头并冻结表头与首列，数值使用千分位格式，合计行橙色加粗。默认通过 `rowId === 'total'` 识别合计。ExcelJS 在导出时按需加载，调用方负责等待 Promise 并处理错误。

## 对外入口

页面还可调用 `utils.buildMonthlyMatrix(response, { idField, nameField, metrics, monthField? })`。
`metrics` 为 `{ key, title }[]`；返回展示用 `columns`、含原始数值和千分位文字的 `rows`、
以及可直接交给 `exportTableExcel` 的 `exportColumns`。保留首次出现的分组顺序，补齐 12 个月，
第 13 月作为服务端合计；未提供时仅对该组月度数据求和。字段与指标由页面提供，引擎不含业务编码。

`utils.normalizeQueryFilters(values, { ranges?, dateFields? })` 将表单日期范围映射为指定起止字段，
并格式化 Dayjs 值；清空范围会清空两个端点，不修改原始输入，不重新解析历史字符串日期。

- 主入口：`src/index.ts`
- 冻结类型入口：`src/types/contracts.ts`
- mocks 入口：`src/__mocks__/index.ts`

## 当前冻结的跨包契约

以下类型是当前稳定基线：

- `CompiledExpression`
- `CompiledColumn`
- `CompiledLoop`
- `CompiledNode`
- `StateAction`
- `PageRuntime`
- `ComponentResolver`

这些类型由：

- `packages/engine/src/types/contracts.ts`
- `packages/schema/types/index.ts`

共同构成跨包 source of truth。

## 边界

`engine` 只依赖 `@shenbi/schema`，不应反向依赖：

- `editor-core`
- `editor-ui`
- `editor-plugins/*`
- `apps/preview`

如果某个能力只在编辑器里成立，不应放进这个包。

## Calendar 模板渲染

`NodeRenderer` 将 Calendar 的嵌套 children 作为月视图日期格模板执行，并注入
`calendarDate`、`calendarInfo`、`originNode` 表达式上下文。无模板时不改写 Calendar；年视图保留
Ant Design 原生月份格。设计态重复日期格只允许一个模板实例携带 Schema 节点标记，避免重复 ID
造成画布选区漂移。Calendar 高级渲染函数返回 SchemaNode 时也会转换为 React 内容。

## 变更规则

1. 公开类型优先做增量扩展，不做破坏性重命名。
2. 改 `PageRuntime`、`CompiledNode`、`ComponentResolver` 这类跨层接口时，必须同步更新：
   - 本 README
   - `packages/schema/README.md`
   - `docs/README.md`
3. UI 组件库适配优先走 resolver，不要把 antd 业务语义直接写死到编译或运行时。

## 后续新增功能时的判断

- 如果是 Schema 到页面的通用能力，放这里。
- 如果是编辑器命令、历史、文件持久化，不放这里，去 `editor-core`。
- 如果是宿主面板、插件扩展点、快捷键、命令面板，不放这里，去 `editor-ui`。

## 参考

- 架构背景：[`document/frontend/Description/architecture.md`](../../../document/frontend/Description/architecture.md)
- 页面与引擎合同：[`document/page/Description/contracts.md`](../../../document/page/Description/contracts.md)

## 编辑态与嵌套页面

`PageRuntime.fetcher` 保留宿主注入的 HTTP 适配器。嵌套 Model 运行时继承它，
使子页面的 fetch 动作和数据源沿用宿主的 URL 解析及登录鉴权；设计态仍不发起请求。

设计态只挂载 `useDesignRuntime`，不创建业务运行时；默认 state 和 params 可用于布局预览，
但生命周期、自动数据源和 watcher 不执行。嵌套 Model 同样遵守该边界。
`ShenbiPage.fileId` 可传入真实 VFS ID（省略时使用 schema.id），内部上下文通过
`modelFileChain` 传播祖先引用链。循环引用在加载前终止，最多允许 32 层嵌套；兄弟节点可复用同一文件。

## 调试采集预算

`captureDebugValue` 在复制时限制展示数据的体积、层级、集合及字符串长度，不调用业务对象的 getter/toJSON。
动作调试支持执行代次取消；未匹配 console 日志的动作不构造日志快照或响应副本。

## 可选工作区宿主

运行时可注入 RuntimeWorkspaceAdapter，根页负责标题和 onRefresh，嵌套 Model 共享通知能力并独立上报 dirty。引擎不管理页签栏、存储或应用菜单。RuntimeRouterAdapter 的可选 getLocation/replaceQuery 将 syncToUrl 限定到实例路由；没有适配器时保留原行为。workspaceActive 仅控制工作区可见性，不复用移动 onShow。动作定时器与默认 state 按 runtime 隔离，销毁后不再执行后续业务动作。导航取消作为独立控制流穿过 catch，保留 finally 清理。
