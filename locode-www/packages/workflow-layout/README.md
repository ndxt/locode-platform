# `@shenbi/workflow-layout`

独立工作流的共享布局引擎，供编辑画布、外置 MCP 与内置 Agent 使用；不用于页面 ActionChain。

- `layoutWorkflow(document, options?)` 生成预览，不写入或保存项目。默认 `operation: 'optimize'`，只移动显式标为自动的节点；旧文件缺少位置来源时按手工位置保护，不补写元数据。`operation: 'rearrange'` 允许重新安排手工位置，但仍保护 `fixed`。`operation: 'route'` 只处理连线，所有节点保持原样。
- `scope` 为 `{type:'all'}`（默认）或 `{type:'selection', nodeIds?, groupIds?, stageIds?}`；`resolveWorkflowLayoutScope` 是三端共用的选区展开规则，`stageIds` 对应 `stageCode`。选择分组或泳道会展开到成员，显式固定区域还会保护全部成员及内部连线。空选区返回原图及诊断，不扩大为全图。选区外节点、容器和无关边保持原样。
- `manualRoutes: 'preserve'`（默认）保留手工路径；节点移动后只在安全时适配端段，中间折点不改。不安全时返回原图及诊断。`manualRoutes: 'reset'` 允许重算选区关联的手工路径，但不能绕过固定容器或改变选区外锚点。
- 可选 `direction` 仅能在全图 `rearrange` 中改变；`document.layout.direction` 是权威展示方向，`attrs.layoutDirection` 仅为旧格式读取回退，不改写。`mainPathEdgeIds` 是展示提示，主线否则由最短起止路径确定；算法不解释条件，不改变业务属性或数组顺序。
- 返回 `{document, quality, version, status, changes, protection, metrics}`。`status` 为 `candidate | unchanged | blocked`；`changes` 列出节点、边、分组、泳道 ID；`protection` 给出类型及保护原因；`metrics.before/after` 包含占地、宽高、交叉、折点、线长、局部不均衡度、位移及评分。接受、撤销、取消和过期结果丢弃由宿主负责。
- `routeWorkflow(document, options?)` 是 `operation: 'route'` 的便利入口。
- `inspectWorkflowLayout(document)` 是独立纯几何检查器；`@shenbi/workflow-layout/geometry` 入口不依赖 ELK，可用于离线 Skills 校验。

普通节点为 136×58，开始、结束和路由为直径 32 的圆。圆外文字预留 120×32；纵向放右侧，横向放下侧。端口坐标投影到真实圆周。分层占位计入徽标和外置文字，标签在全部路径确定后统一避让。

起止节点的实体同样是障碍，仅允许锚点接触边界。回线和自环不会沿原端口方向穿回节点内部；几何检查对圆使用真实圆形距离，对矩形检查内部相交，合法圆周锚点和端段不误报。

引擎版本为 `1.1.0`。最多六个候选：原图、BK、Network Simplex、局部均衡、紧凑、均衡紧凑。固定内容先从排布图中排除，仅为可移动子图计算 ELK 候选；再在原区域附近对自由连通块作有限平移，检查固定障碍、边界锚点、分层方向及容器边界。没有空间时保留原图，不执行“全图重排后恢复固定坐标”。局部选区采用连通块平移，不能保证每一种狭窄空间都能找到可行形变；此时明确返回约束诊断。

候选先淘汰节点重叠、穿节点、标签冲突及保护约束冲突，再优先减少交叉。其余合格候选内归一化评分：占地 0.20、主轴长度 0.10、局部不均衡度 0.25、折点 0.15、线长 0.15、位移 0.15。低分优先，原图同样参评，不强制接受更差布局。均衡只用于汇合前互不共享节点的兄弟区域，循环不镜像；原条件、默认出口和边顺序不参与业务推断。

路由先尝试有限可见通道，必要时使用每边最多 6000 状态的 A\*，整个请求共享 60000 状态及 8 秒预算；ELK 子图规模最多 250 节点、600 边。预算到达后停止新候选和寻路，返回已验证候选或原图诊断。纯几何检查另限制总路径点数 20000，超限不会启动成对检查。浏览器必须在 Worker 中执行；ELK 单次计算不能由本层同步抢占，取消由宿主终止 Worker 实现。

跨包展示契约由 `@shenbi/schema` 的 `WorkflowElementLayout`、`WorkflowEdgeLayout`、`WorkflowDocumentLayout` 及 normalizer 提供。节点、分组和泳道使用 `{version:1, mode:'auto'|'manual', fixed?:boolean}`；显式非法标记会被几何校验拒绝。边布局的 points 包含起止锚点，metadata 不嵌入节点/边 ID，允许后台发布重新分配 ID。旧文件没有此字段时可计算展示，不应因此标记编辑器为脏。

浏览器通过 `browser` 条件导出直接使用 `src`，Vite 开发服务器和布局 Worker 无需预先生成本包的 `dist`。

Node/MCP 默认入口与类型声明使用 `dist`，避免 TypeScript 项目把布局源码带入编译根目录。布局更新后，在 Node/MCP 中使用前执行 `pnpm --filter @shenbi/workflow-layout... build`，同时构建所需的 schema 依赖。
