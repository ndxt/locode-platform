# 本体论模型文件编辑

从文件树打开 `.ontology.json`，插件注册 `ontology` 画布与 `ontology-properties` Inspector，不另设工作台入口。后端接口、`locode.business-ontology/v1` 正文、并发校验和设计评审规则保持原有约定；文件保存不代表发布或业务授权。

## 编辑入口

- 一条工具栏包含对象/动作/权限图层、对象及字段搜索、新增对象、新增关系、属性栏和更多操作。JSON 位于高级入口；切换不会创建新模型副本。
- 单击对象或关系在宿主 Inspector 维护基础属性、关系端点与基数；无选区展示模型概况。来源、动作、权限、状态图和待澄清问题按组展开。状态图可在弹框放大浏览，不编辑生命周期规则。
- 点击节点字段立即打开底部抽屉、滚动并编辑对应名称单元格。双击对象或“编辑属性”打开完整字段表。抽屉复用 `editor-ui/editor-drawer`，表格使用 ER 相同版本的 `react-data-grid`；类型、必填、主键、单位、精度可直接维护，字段配置弹框保留来源、约束及未知扩展。类型变化不自动删除已有精度等业务规则。
- 新增及拖动连接点打开确认弹框。ID、名称、方向、基数由用户确认后一次性写入正文；取消、Esc、关闭不写正文，并恢复触发控件焦点。已有语义 ID 的修改仍通过 JSON 核对引用。
- 现有动作名称/说明/前置条件表达式和权限条件在 Inspector 编辑；复合规则、绑定等保留 JSON 入口。

## 复制与删除

Ctrl/Meta+C 复制选中对象、关系，以及两个端点均选中的内部关系。不会收集选区外的动作、权限、溯源和评审结果。Ctrl/Meta+V 打开结构化核对弹框，修改新 ID、名称与端点，明确映射后确认；只改写声明的关系端点，未知扩展保留原文并提供核对入口。

Delete 打开删除确认。对象、关系和字段均保守检查剩余正文中的引用，不自动级联。命中列表展示实际 JSON 路径、值及定位入口，区分明确引用与需要人工核对的文本命中。主键引用也须先处理；存在命中不允许直接删除。

## 画布与会话

V/H 切换选择与平移，空格临时平移；支持框选、Shift/Ctrl/Meta 多选、缩放、网格吸附。Shift+1 适配全图，Shift+2 保持缩放居中，Shift+3 定位选中。更多菜单包含横向自动布局、重置布局。动作/权限图的关系只读，仍可浏览、选择和缩放；不可编辑操作说明原因。

`OntologySessionStore` 由工作区创建并注入插件，通过已有 TabManager 订阅清理关闭文件。它保存每文件的视图、图层、搜索、选区、抽屉和视口，不缓存业务正文。Inspector 绑定只在编辑器挂载期间存在。旧文件关闭后的回调不能重新写入新会话。

正文由 `useJsonDocumentSession` 连接宿主工作副本和历史。连续输入以焦点为编辑批次，表格每次提交一个单元格、弹框每次确认各形成一次撤销；保存、撤销及切换前结束批次。无效 JSON 留在工作副本但禁止保存；原 `JsonDocumentEditor` 继续复用同一 hook。

布局通过已有 storage accessor 的 `ontology-layout` 命名空间保存。键仍为租户/应用/用户/文件数组序列化；v2 值包含 `positions`（语义对象 ID 坐标）和各图层 `viewports`，兼容旧坐标对象。拖动结束、平移和缩放防抖自动保存，错误可重试，迟到读取不覆盖用户操作。个人布局不使正文变脏；离线且无完整用户作用域时保留打开文件的内存会话。

本体论请求 Inspector 时传 `minCanvasWidth: 600`。宿主按可用宽度临时隐藏停靠 AI；会话保持挂载，提供恢复按钮，用户主动恢复优先。空间充足、关闭属性栏或离开文件时恢复；浮动面板不受影响，不改持久布局偏好。

## 校验与评审

底部常驻简短状态、问题数量及下一步操作，详情可展开。禁用按钮显示具体原因。诊断优先定位对象/字段/关系/已有动作和权限，按模型声明的 `group` 标注分组；未能唯一定位的合并诊断保留路径和完整草稿，不猜测归属。

原有并发保护保持：通过 workspace 元数据解析远端文档 ID，核对已保存正文和前后分组/workspace 修订；暂存传 `expectedRevisions`，确认传已有 `reviewId/contentHash/comment`。验证回执状态、内容哈希和修订；成功后同步并重新校验，不自动覆盖工作副本，不自动重试不确定的写入。只读可查看诊断，不能暂存/批准。整个流程不发布模型、不确认推断事实，也不授予执行权限。

## 验证

```bash
pnpm --filter @shenbi/editor-plugin-ontology test
pnpm --filter @shenbi/editor-ui exec vitest run src/ui/JsonDocumentEditor.test.tsx src/ui/EditorDrawer.test.tsx src/hooks/useInspectorSpacePolicy.test.tsx
pnpm --filter @shenbi/editor-plugin-database-er test
pnpm --filter @shenbi/editor-plugin-gateway test
pnpm --filter @shenbi/preview exec playwright test e2e/ontology.spec.ts
pnpm lint:plugin-context-boundaries
pnpm type-check
pnpm build
```

Preview 的 `ontology-e2e.html` 使用隔离内存模型和模拟 AI 会话，覆盖实际宿主与 ER/Gateway 对照；视觉矩阵为 1366×768、1920×1080 的四种主题。测试不写真实后台业务数据，不能代替业务签认与生产评审。
