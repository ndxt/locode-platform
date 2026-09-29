# `@shenbi/workflow-layout`

独立工作流的共享布局引擎，供编辑画布、外置 MCP 与内置 Agent 使用；不用于页面 ActionChain。

- `layoutWorkflow(document, { direction?, mainPathEdgeIds? })` 返回新文档、引擎版本及几何诊断。输入与业务属性、条件和数组顺序保持不变。主线由最短起止路径或显式展示提示选择，算法不解释条件。
- `routeWorkflow(document)` 只重新计算端口和折线，保留节点坐标及未变更端点的手动路径。
- `inspectWorkflowLayout(document)` 是独立纯几何检查器；`@shenbi/workflow-layout/geometry` 入口不依赖 ELK，可用于离线 Skills 校验。

普通节点为 136×58，开始、结束和路由为直径 32 的圆。圆外文字预留 120×32；纵向放右侧，横向放下侧。端口坐标投影到真实圆周。分层占位计入徽标和外置文字，标签在全部路径确定后统一避让。

采用两组确定性的 ELK 正交布局候选；只有连通的主线可居中，循环边走外围通道。候选先比较重叠、穿节点、标签碰撞与交叉，再比较折点、总长度和占地。路由先尝试有限可见通道，必要时使用最多 6000 状态的 A\*。超过 250 节点或 600 边返回诊断，不进行布局；浏览器宿主应在 Worker 中执行，并在取消或文档版本变化时终止/丢弃结果。

跨包展示契约由 `@shenbi/schema` 的 `WorkflowEdgeLayout`、`WorkflowDocumentLayout` 及 normalizer 提供。边布局的 points 包含起止锚点，metadata 不嵌入节点/边 ID，允许后台发布重新分配 ID。旧文件没有此字段时可计算展示，不应因此标记编辑器为脏。

布局更新后执行 `pnpm --filter @shenbi/workflow-layout build`。发布入口使用 dist，避免 Node/MCP TypeScript 项目把浏览器源码带入编译根目录。
