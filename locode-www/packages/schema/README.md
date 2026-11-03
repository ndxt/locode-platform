# `@shenbi/schema`

表结构新文件的空正文由 `types/table-design-document.ts` 的 `createEmptyTableDesignContent` 统一生成。`DEFAULT_TABLE_DESIGN_GROUP_ID` 定义文档内默认组身份；调用方提供本地化组名。新文件有一个真实空分组，不含表成员；Schema 不选择数据库、不执行资源创建或结构读取。编辑器本地模板与 Locode 文件创建共用该初始化。

`@shenbi/schema` 是整个仓库的类型与组件契约源头。后续新增功能时，凡是涉及页面 Schema、动作、组件契约、表达式上下文的类型定义，都应先看这个包。

审批宏的唯一构造入口为 `buildWorkflowApprovalFragment`（`types/workflow-approval.ts`）。
它返回普通 canonical 节点/边片段，S/O/W 为 G(U)→C→结果分支，L/F 为 C→结果分支；
持久结果变量和出口条件来自实际 `nodeCode`。调用者提供 ID 工厂和应用绑定，显式审批配置完整保留；
缺省拒绝策略为 `end`，W/L 参数不代填。编辑器与 Agent 共用此纯函数和模式切换语义，
不触发资源读取、保存、发布或业务运行，也不把片段构造成功视为流程可办理。

## 这个包负责什么

业务本体的唯一正文规则入口为 `@shenbi/schema/ontology`，源在 `contracts/ontology/`：canonical JSON Schema、`validateOntologySources`（分组先检查再合并、引用/语义/诊断归属）和主动调用的 `validateOntologyArtifacts`。编辑器、Browser/Node ShenBi 和 Skill CLI 共用该实现；输入原文、未知关联和扩展不被改写。工件核对接收宿主已有清单与文件 reader，不持有网络客户端、持久缓存或轮询；清单缺项和事实不足保持待核实，不冒充删除、发布或运行证据。后端存储、权限及评审版本一致性保护独立保留。

数据库草稿跨包契约也集中于本包：`DatabaseDraftIndex` / `DATABASE_DRAFT_INDEXES_SCHEMA` / `normalizeDatabaseDraftIndexes` 定义普通及唯一索引输入；`assertDatabaseDraftReadback` 检查独立回读的身份与完整保存意图。MCP与编辑器共用，不包含网络请求或DDL执行。

Gateway `meta.optDesc` 是展示说明，保存时与后台统一截取至 256 个 UTF-16 单元（H2 `VARCHAR(256)` 的实际计数方式），边界不会拆开 emoji 的代理对；超长说明不阻止保存。编辑器、MCP 和回读使用同一规范值；节点逻辑、SQL、脚本、请求响应合同及独立详细正文保持完整。

Gateway `flow-query` 的 `queryType: definition` 默认返回可启动的正式流程版本摘要；范围由当前接口的可信应用、租户和当前/通用模块限定，不使用调用参数覆盖归属。可选 `queryParams.includeDefinition: true` 在该记录的 `definition` 中附带同一正式版本的原生 `firstNodeId`、`nodeList`、`transList` 及 `flowCode/flowVersion/applicationId/topUnit/moduleId`；节点包含岗位、机构表达式和直接的 PageBinding `optParam`，不依赖设计器 `flowJsonDesc.attrs` 的版本或默认值。查询可指定读取的定义版本，不是启动授权凭据，也不持有跨节点发布锁。`create-flow` 省略 `optParams.flowVersion` 或设为 null 时，由引擎在共享草稿锁内选择最新正式版本；显式正数则使用指定正式版本，继续核验启用状态和归属。不自动把查询版本写入启动参数，也不混用不同版本的节点 ID。创建后的实例固化实际运行版本，既有实例恢复不重新选择流程版本。

Gateway 查询节点的数据集按实际节点 ID 引用，输出端口名只是连线身份，不会增加 JSON 包装层。
`flow-query` 的 `flow/node/definition` 与 `task-list` 常规查询在 `isReturnPageInfo=false` 时根为
`JSONArray`，内部 Graal 脚本可用 `Array.isArray`、`length`、索引和 `map`。为 `true` 时内部数据集是
Java `PageQueryResult`：`var q = bizModel.getDataSet('nodeId')` 后用 `q.getObjList()` 取列表，用
`q.getPageDesc().getTotalRows()` / `q.getPageDesc().getPageNo()` / `q.getPageDesc().getPageSize()` 取分页；内部 `q.objList` /
`q.pageDesc` 为 `undefined`，不能将真实查询行静默当空数组。只有 HTTP 序列化后的 JSON 才以
`{objList,pageDesc}` 字段表示分页结果；不能读取 `nodeId.records` / `nodeId.tasks`，也不为访问
字段把整个 Java 对象做 `JSON.parse` 转换而损失原生数值语义。`task-list` 的 `taskType=nodeOperators` 始终直接返回数组，
`isReturnPageInfo` 不改变该数组根；`pageNo/pageSize` 不参与分页，但仍须通过公共参数校验
（`pageNo>=1`、`1<=pageSize<=1000`）。两类输出端口使用 `any` 表达真实的数组或分页对象形态，
不修改原生序列化或引入别名读取。

Gateway JS 由真实 Graal 执行，`BizModel.getDataSet` 不会先把 JavaBean 转成 HTTP JSON。
`__session_user` 用 `getUserCode()` / `getUserName()` 读取必要字段，不返回整个用户对象；
`create-flow` 的 `instance` 输出端口直接返回 `FlowInstance`，内部用 `getFlowInstId()` / `getInstState()`。
端口不增加数据集包装字段。typed 模板/公式通过反射访问
`node_create_flow.flowInstId` 仍正确；不要全局替换为 JS 调用。
JSONObject/Map 的字段可用 `get('字段')`，JSONArray/List 的索引和 `map` 仍可用。
脚本返回的对象数组跨节点会成为脱离上下文的 Java `ArrayList<Map>`，直接 `JSON.stringify` 可能得到
`[{},{}]`；先按已知业务字段投影普通 JS 对象，再序列化。例如已确认非空字段的记录可以
`rows.map(function (r) { return { userCode: String(r.get('userCode')), unitCode: String(r.get('unitCode')) }; })`。
主键保持原值的精确十进制字符串；不做整体 `JSON.parse(String(javaObject))`、`Number` 主键转换或
未知字段导出。这些是内部脚本访问规则，不改变 HTTP JSON、原生序列化、权限或返回包装合同。

- 定义页面 Schema 类型：
  - `PageSchema`
  - `SchemaNode`
  - `ColumnSchema`
  - `LoopDirective`
- 定义动作与表达式类型：
  - `ActionChain`
  - `JSExpression`
  - `JSFunction`
  - `ExpressionContext`
- 定义页面 / 接口上下文值 schema：
  - `ContextValueSchema`
  - 默认值推导、schema 合并、引用路径校验、类型兼容判断工具
- 定义组件契约：
  - `ComponentContract`
  - `builtinContracts`
  - `getBuiltinContract(...)`
- 应用运行页面引用由 `types/application-runtime.ts` 定义：登录与框架引用为闭合的 `{ source: 'builtin' | 'platform', id }` 对象，内置页面目录元数据集中管理稳定 ID、角色及翻译键，React 实现留在 applications。旧字符串不作为当前合同接受。
- 定义助手有限表单契约（`types/agent-form.ts`）：从 API inputSchema 编译 `AgentFormSpec`，未知规则回退业务页面；草稿与正式提交分开校验。此模块只处理字段和数据，不解释字符串表达式、不执行网络调用，也不承担授权或用户确认。
- 独立工作流展示元数据由 `WorkflowElementLayout` / `WorkflowEdgeLayout` / `WorkflowDocumentLayout` 及同名 normalizer 统一：节点、分组和泳道的位置来源为 `{version:1, mode:'auto'|'manual', fixed?:boolean}`，缺失不补写，旧位置按手工保护；`isWorkflowElementLayout` 为生成文档的严格形状检查。完整折线路径、端口位置和标签位置仅用于编辑展示，后台对应 `editorLayout`；不内嵌发布时可能重映射的节点/边 ID，不影响执行条件，也不用于页面 ActionChain。几何计算由 `@shenbi/workflow-layout` 实现，Schema 不依赖 ELK。
- `AgentParameterOptions` 为实际查询结果派生的 ID/标签，供 API 和页面补参共用；原参数 Schema 不变，查询来源核验与使用时重验由运行服务完成，前端标签不授予业务权限。支持顶层单个 ID 或字符串/数值 ID 数组，数组选项约束应用到 items，提交前逐个重验且不得重复对象。
- `AgentChartSpec` / `AgentAnalysisView` 仅承载有限图型、字段映射、服务端提取的真实查询快照与来源。不得添加脚本、表达式或任意数据源；查询授权、结果引用与恢复时重验由运行服务负责，图表不是实时业务状态或新增权限。
  连续对话仅改图型时复用当前私人会话中重验有权的快照，保留原始查询时间、条件、数值与截断信息；改日期、过滤条件、维度或比较期间必须重新查询，不能借改图型重写快照。
  查询工具同时提供从正式 `outputSchema` 提取的有界 `analysisTables` 列映射说明，零行结果仍可识别类别和数值字段；空状态保留真实来源及条件，不能根据模型猜测字段或补零。
- 有限表单支持标量数组的 `uniqueItems`，保留原 minItems/maxItems 并遵守最多 20 项的表单范围；对象数组的 uniqueItems 语义尚不支持，仍明确回退业务页面，不忽略该约束。

## 对外入口

- 类型入口：`types/index.ts`
- 内置组件契约入口：`contracts/index.ts`
- 包导出：`@shenbi/schema`
- 本体规则及 canonical Schema：`@shenbi/schema/ontology`

## 当前冻结的契约

引擎的 `PageRuntime.fetcher` 是可选宿主 HTTP 适配器，供嵌套 Model 继承；
它不属于可序列化 PageSchema，页面 JSON 无需携带地址前缀或登录凭证。

`Model.loadingVariant` 支持 `spinner`（默认）和 `skeleton`，控制子页面定义加载期间的占位。
`Modal.centered` 支持垂直居中展示弹窗，默认关闭。
`confirm` 动作同样支持可选的 `centered: true`，未配置时保留宿主默认位置。

`Container.variant: "query"` 显式标记查询条件区，在编辑态和运行态共用最小 220px 的
等宽自适应网格、`8px 12px` 间距和零内边距的 Form.Item 标签。支持直接字段和列容器内
的字段；查询项的底部及行尾外边距、最小宽度也由此统一。未标记的 Container 和普通表单
不变。页面保留控件宽度、操作区跨度等业务布局，不重复写公共查询样式。

`FlowInstanceView` 是业务页面中的只读流程实例视图，复用工作流设计器的节点、连线和办理记录展示。
业务宿主可按 `flowInstId` 加载实例，或通过 `data` 提供已经授权的实例快照；组件展示不授予办理权限。

`FileUpload.fileAccessMode` 默认为 `native`，保留文件信息自动回显和原生下载行为。
业务附件需要办件或任务权限时使用 `controlled`：`fileInfos` 仅提供 `{fileId,fileName}`
展示信息，组件不查询原生文件信息、不生成预览或下载 URL；点击仅触发 `onPreview` / `onDownload`。
页面通过校验权限的业务接口读取已保存附件。上传成功的文件名在当前组件及库上下文内缓存，
表单值仍是 `fileId` / `fileId[]`；移除只解除表单关联，即使设置 `deleteOnRemove` 也不删除存储文件。
此显示模式不是后台授权机制，上传和业务读取权限仍须由服务端检查。

页面入口元数据复用 `PageSchema.description/aliases/params/paramsSchema`。参数类型沿用
`ContextValueSchema`（`kind/description/required` 等），不新增页面 `extProps` 或重复输入契约。
`paramsSchema` 是参数名到类型的映射。`pageParameterJsonSchema` 仅转换具体类型，支持闭合对象、数组和 nullable；未解析 typeRef、开放对象及联合类型保留诊断，不猜类型。导航中的非字符串值使用 JSON 编码，宿主通过 `decodePageParameterValues` 按声明解码；普通字符串不改写，nullable 字符串也使用 JSON 编码以区分文本 `"null"` 与空值。宿主解码不替代 API 参数校验和权限检查。
`description` 与 `aliases` 是可选的业务描述，不影响页面渲染或 API 权限。

以下内容视为跨包稳定基线：

- `PageSchema` 及其嵌套结构
- `SchemaNode` / `ColumnSchema` / `LoopDirective`
- `ActionChain`
- `ExpressionContext`
- `ContextValueSchema`
- `ComponentContract`
- `builtinContracts` / `getBuiltinContract(...)`

`engine`、`editor-core`、`editor-ui`、`editor-plugins/*` 都依赖这些类型。这里的破坏性修改会放大到整个仓库。

## 变更规则

1. 优先做增量变更，避免重命名和删除字段。
2. 任何破坏性变更都必须同步检查：
   - `packages/engine/src/types/contracts.ts`
   - `packages/engine/README.md`
   - `docs/README.md`
3. 组件契约新增时，优先新增 contract 文件并补导出，不要直接在消费侧硬编码。
4. 页面 / 接口上下文的新字段必须优先复用 `ContextValueSchema`，不要在消费侧新增一套平行的类型描述。
5. 组件属性存在条件显隐、前置字段依赖或隐藏后重置规则时，先按 Setter 条件依赖规范扩展 `ContractProp`，不要在 Setter 或 Gateway 面板里写死字段名。

## Calendar 日期格模板契约

`Calendar.children` 是月视图日期格模板节点集合。模板表达式运行时可读取
`calendarDate`、`calendarInfo` 和 `originNode`；未配置 children 时保持 Ant Design 原生行为。
高级 `fullCellRender` 与模板同时存在时由模板优先，页面诊断会给出 warning。年视图月份格不套用
日期模板。

## Gateway Contract Props 约定

Gateway 静态校验与属性面板复用 `isContractPropVisible`，按当前配置及契约默认值解释 `dependsOn`。
未启用的条件字段不参加必填或枚举检查；已启用字段和无条件必填字段仍按契约校验。

Gateway 节点 contract 的字段类型由基础 prop helper 表达，例如 `numberProp`、`textProp`、`booleanProp`、`enumProp`。如果某个基础字段需要支持“常量值 / 模板 / 变量”等复杂值切换，不要新增 `typedNumberProp`、`typedStringProp` 这类类型专用 helper，而是在基础 prop 上配置 `typedValueSetter`。

示例：

```ts
propEntry(
  'pageNo',
  numberProp('页码，默认1', {
    default: 1,
    dependsOn: { field: 'queryType', value: 'list' },
    setter: typedValueSetter({
      valueKinds: ['constant', 'template', 'variable'],
    }),
  }),
);
```

这里 `numberProp` 仍表示常量模式的值语义是 number；`typedValueSetter` 只表示编辑器允许把该字段切换为结构化复杂值。常量模式应保持基础类型直存，复杂模式继续使用 `{ __type__, value }` 结构。

## 上下文 Schema

`ContextValueSchema` 是页面上下文和 Gateway 接口上下文共享的字段描述语言，支持：

- `kind`: `string` / `number` / `boolean` / `object` / `array` / `any` / `void`
- `properties`、`items`、`required`
- `description`、`source`
- `allowUnknownChildren`

当前使用位置：

- `PageSchema.paramsSchema`
- `StateFieldDef.schema`
- `MethodDef.paramSchema`
- `MethodDef.returnSchema`
- `GatewayDocumentSchema.contextSchema.params`

兼容规则：

- 页面参数默认值仍保留在 `PageSchema.params`。
- State 旧字段 `type/default` 继续保留。
- Method 旧字段 `params` 继续保留，仍可作为参数顺序来源。
- Gateway 接口参数默认值仍保留在 `GatewayDocumentSchema.params`。
- Gateway 节点 schema 只读推导，不作为用户直接编辑的节点字段。

## 业务助手参数契约

`types/agent-form.ts` 将正式 API 参数转换为有限的数据表单，不接受组件、表达式或事件。
`locode-file-id` 表示平台文件 ID；上传与业务权限由宿主和后台处理。条件必填只支持已声明标量字段的
`const`/`enum` 判断及 `then/else.required`，其他结构明确降级业务页。查询选项与原始 Schema 分离，
`AgentParameterOptions` 以 `body.productId` 这样的对象字段路径为键，不支持数组下标路径。
选择值必须满足原契约，真实候选与提交前重查由服务端负责。

## 查询分析结果的完整性

`AgentAnalysisView` 只保存有权接口的实际查询行与已声明的标量口径。结果容器声明的
`truncated: boolean` 为 `true` 时，宿主显式提示来源结果不完整；这与卡片超过 200 行的
`displayTruncated` 展示限制分别提示。缺少截断、单位或范围元数据时保持未知，不能推断完整。
图型调整复用同一快照；日期、筛选或维度变化必须重新查询。

## 不负责什么

- 不负责编译、运行时和渲染逻辑，这些属于 `@shenbi/engine`
- 不负责编辑器状态和命令，这些属于 `@shenbi/editor-core`
- 不负责宿主 UI 和插件接线，这些属于 `@shenbi/editor-ui`

## 参考

- 跨包架构背景：[`document/frontend/Description/architecture.md`](../../../document/frontend/Description/architecture.md)
- 页面 / 接口上下文 Schema 设计：[`document/page/Description/contracts.md`](../../../document/page/Description/contracts.md)
- Setter 条件依赖与默认值规范：[`document/frontend/Description/setter-conditions.md`](../../../document/frontend/Description/setter-conditions.md)
- 页面与引擎合同：[`document/page/Description/contracts.md`](../../../document/page/Description/contracts.md)

## 独立工作流拓扑

页面、移动页面、Gateway 与独立工作流共用 `validateDocument`，唯一规则目录为 `validation/`，结果统一为 `ValidationIssue`（code/level/messageKey/params/JSON Pointer target）。各领域只维护一份必要规则；工作流复用分组展开，审批结果变量为 `_approveResult_<nodeCode>`。`getFlowNodeMaxOutgoing` 只提供实际画布连接能力，不是另一套文件检查。检查只提醒，不阻断保存发布，调用方不改级别、不隐藏结果。

### Authored flow save projection

The shared schema projection derives only missing redundant identities: root name/flowName,
id/flowCode, current node kind/type/nodeType/routerType/optType/default label and missing node
name/code, transition renderer type, and an explicitly supplied layout direction. It never
generates layout provenance or business defaults. A conflicting supplied identity is rejected
with its JSON pointer before any draft write. Custom node labels use the current editorLabel presentation field; edge label is retained in
the native JSON. A field the current transport cannot preserve is retained in author intent
and rejected with its pointer before saving, rather than dropped to make readback match. Open attrs and declared groups/stages/roles/organizes/variables
remain in flowJsonDesc even when layout is absent. Null, blank, false and zero are supplied values.

Root name is the business name authority and a title edit updates name and attrs.flowName
together. The workspace filename/path is separate: ordinary save preserves it, and an explicit
file rename or Move preserves the flow's business title. A new file's explicit path determines
its filename; a saved file's path must identify its current native workspace object. Copying a
flow creates a new identity and retains its explicit business-title rekey contract.
Workflow files authored by an Agent still supply their actual module; direct writers
may bind an omitted attrs.moduleId from an already resolved actual owner. A supplied different
module or flow ID is rejected. Unknown attrs stay in flowJsonDesc.attrs, rather than overriding
protected FlowInfo metadata.

Both codecs keep the existing formal optParam business wrappers. Current draft-only
editorOptParam preserves a supplied object, null, empty binding or formatted JSON text;
its value is never the business authority. Readback restores it only if the formal optParam
equals its current wrapper semantics; independent business mutations fail at the parameter
pointer. Native definitions without this provenance read their formal optParam normally.
Current editorTransId records a transition's authored handle identity so published ID remapping
can rebind generated handles without rewriting custom handles or dropping custom ports.
These are current presentation fields inside flowJsonDesc, not resource aliases or duplicate
business parameters. Publishing changes IDs inside the same JSON while retaining other fields;
operational node/transition tables do not expose presentation provenance.

The host prepares expected content from authored workspace source through the same pure
projection. Actual content comes from an independent native read and codec. No backend
roundtrip supplies frozen expected content, and no readback difference is mirrored into intent.
The portable definition checker consumes the generated document-validation.mjs bundle from the shared schema validateDocument source. Diagnostics are reminders and do not block saving or publication.

Current parameter semantics retain the existing MCP parsing of any remaining JSON object
string after the D+S script, M event and D+C placeholder branches. Array and null literal
strings remain strings; objects and explicit null retain their value. The editor codec now
uses that same native JSONObject semantic wrapper. An empty C PageBinding means no binding:
its formal native value is null, while editorOptParam preserves the exact empty text. The
previous editor dropped it and the previous MCP kept a plain string; this current repair
chooses the nullable JSONObject meaning supported by NodeInfo and the empty-binding field.
This is an explicit current contract correction, with no legacy resource or alias branch.

## Platform contract presentation

Canonical contracts remain the authority for runtime behavior, AI descriptions, enum values, defaults and serialization. UI code calls `resolveContractPresentation(contract, locale, domain)` or `resolveActionPresentation(contract, locale)` and renders the returned presentation object. Component domain IDs are explicit (`page`, `mobile`, `gateway`), so equal component names in different domains cannot collide. `resolveContractDisplayText` resolves a single registered ID and JSON-pointer-like property path.

The display whitelist covers captions, help descriptions, setter groups, enum captions, setter placeholders and column captions, event/parameter help and port captions. Namespace keys such as `componentName.button` stay keys. Default values, option values, technical IDs, conditions, generated row templates, child content and AI `descriptionEn` are opaque. Resolution checks the registered Chinese source for the same ID/path before translating; custom user descriptions are not translated by string coincidence.

Recompute presentation with locale in a UI memo dependency. Keep runtime/store/graph references and default-value effects bound to the canonical object. Never feed the presentation object into a document serializer or write translated captions back to page data. Paired resources live under `contracts/display/locales/{zh-CN,en-US}/`; tests require every registered built-in display path in both languages. `contracts/display/generate-inventory.cjs` is a maintainer authoring helper requiring a compiled schema; do not run it while translators edit resources. Review its candidate English and source inventories before accepting translations.

Gateway `sql-run.runParamTypes` 是静态的命名参数类型映射，目前仅支持 `CLOB`。声明值须为字符串或 null，空串为 SQL NULL；重复占位符独立绑定。此配置不改变原 SQL、结果参数、普通参数或事务，也不接收请求提供的 JDBC 类型或 Java 对象。

`collectTableDesignStructureIssues` / `assertTableDesignStructure` define the current live V2 tableDesign envelope and canonical ColumnDef placement. These structural checks preserve input bytes and do not prove native source existence. The backend document write guard separately checks native identity and authorization, and refreshes changed source snapshots from their authoritative definitions before saving; shared table definitions are never written by document saves. Offline nodes/edges are separate proposals.

## 工作区增量合同

`types/workspace.ts` 定义应用工作区配置、navigate.to.workspace、refreshTabs 目标及宿主适配器。PageSchema 可选 workspace.title/dirty 与 lifecycle.onRefresh；字段缺失时保留原单页行为。静态校验、MCP 和 skill 使用同一合同；这些字段不授予页面或接口权限。
