 CRUD 页面构建体验优化方案

 背景

 当前用户构建一个简单的 CRUD 页面（如考勤审批列表），需要手动完成：添加 7+ 个 state 变量、编写 10+
 个方法（每个方法包含多步 action chain）、拖拽组件到画布、逐个绑定属性和事件、创建 gateway API
 文件。整个流程重复性高、点击次数多，存在明显的优化空间。

 ---
 Tier 1：快速优化（每项 < 1 天）

 1.1 State/Params 内联重命名

 - 现状：修改 state 变量名只能删除重建
 - 方案：在 VariableEditorPanel 中增加名称编辑字段，提交时执行 rename + patch schema
 - 文件：packages/editor-ui/src/panels/PagePanel.tsx（VariableEditorPanel 组件）

 1.2 方法复制按钮

 - 现状：方法列表只有删除，无法复制已有方法
 - 方案：在方法 DataItem 旁添加复制图标，clone MethodDef body 并生成 {name}Copy
 - 文件：packages/editor-ui/src/panels/PagePanel.tsx（方法列表渲染区域）

 1.3 问题面板可点击导航

 - 现状：问题面板的错误信息是静态文本，不可交互
 - 方案：利用 EditorDiagnostic.anchors 中已有的 methodKey、actionPath、nodeId，点击错误行跳转到对应方法/动作/节点
 - 文件：packages/editor-ui/src/ui/Console.tsx（ProblemsPanel 组件）

 1.4 批量添加 State

 - 现状：每次只能添加一个 state 变量
 - 方案：增加"批量添加"入口，接受 JSON 对象（如 { loading: false, tableData: [], pagination: {...} }），一次性创建所有变量
 - 文件：packages/editor-ui/src/panels/PagePanel.tsx（handleAddState 附近）

 1.5 DataItem 双击内联编辑

 - 现状：编辑 state 变量需要打开 overlay 面板
 - 方案：双击 DataItem 直接进入内联编辑模式，修改名称和默认值
 - 文件：packages/editor-ui/src/panels/PagePanel.tsx（DataItem 组件）

 ---
 Tier 2：中等影响（每项 1-3 天）

 2.1 方法模板 / 预设（最高优先级）

 - 现状：每个 CRUD 页面需要从零构建 10+ 个方法
 - 方案：
   - 新建
 method-templates.ts，定义常用方法模板（查询列表、提交表单、打开弹窗、关闭弹窗、搜索、重置、分页切换、删除确认、批量操作）
   - 每个模板接受参数（如 { stateKey, gatewayFileId }）返回 MethodDef
   - "添加方法"按钮改为下拉菜单："空方法" / "从模板创建..."
 - 文件：
   - 新建：packages/editor-ui/src/panels/method-templates.ts
   - 修改：packages/editor-ui/src/panels/PagePanel.tsx

 2.2 CRUD State 预设

 - 现状：每次手动添加 loading、tableData、pagination 等标准变量
 - 方案：State 区域增加"预设"按钮，提供 CRUD 列表页、表单页、详情页等预设，一键生成标准 state 集合
 - 文件：packages/editor-ui/src/panels/PagePanel.tsx

 2.3 表格列从数据推断生成

 - 现状：Table columns 需要逐列手动创建
 - 方案：TableColumnsField 增加"从 JSON 生成"按钮，粘贴一条示例数据自动生成列配置（key → title 自动转换）
 - 文件：packages/editor-plugins/setter/src/SetterPanel.tsx（TableColumnsField 组件）

 2.4 Gateway 响应自动映射

 - 现状：callGateway 的 onSuccess 里需要手动写 setState
 - 方案：当 onSuccess 子链为空时，显示"快速映射"按钮，根据 gateway 输出 schema 自动生成 setState 动作
 - 文件：packages/editor-plugins/logic-flow/src/LogicFlowPanel.tsx（SubChainLane 空状态）

 2.5 问题面板快速修复

 - 现状：错误信息无修复建议
 - 方案：扩展 EditorDiagnostic 支持 fixes 数组，常见修复如：缺少 state 变量 → 一键创建、方法未定义 →
 一键创建空方法、gateway 文件不存在 → 一键创建
 - 文件：
   - packages/editor-ui/src/ui/Console.tsx
   - 各诊断 provider

 ---
 Tier 3：高影响（每项 3+ 天）

 3.1 CRUD 页面脚手架向导

 - 一站式向导生成完整 CRUD 页面：选择实体字段 → 选择功能（搜索/分页/弹窗表单/批量操作）→ 选择 API 模式 → 预览并生成
 - 产出完整 PageSchema + 组件树 + gateway 文件桩
 - 文件：新建 packages/editor-ui/src/panels/CrudScaffoldWizard.tsx

 3.2 AI 驱动的方法生成

 - 利用已有的 AI 集成（page-builder-orchestrator、buildActionPromptSummary），支持自然语言描述生成方法 action chain
 - 文件：packages/ai-agents/src/orchestrators/

 3.3 表单自动绑定

 - 检测 Form 组件的 Form.Item 子节点，自动匹配 state 中的字段并绑定 value/onChange
 - 文件：packages/editor-plugins/setter/src/SetterPanel.tsx

 ---
 推荐实施顺序

 按影响/成本比排序：

 1. 1.1 State 内联重命名 — 解决最常见的挫败感
 2. 1.2 方法复制 — 实现简单，节省实际时间
 3. 1.3 问题面板导航 — 低成本高可见度
 4. 2.1 方法模板 — CRUD 工作流中单项影响最大的功能
 5. 2.2 CRUD State 预设 — 与方法模板自然配对
 6. 1.4 批量添加 State — 高级用户的替代方案
 7. 2.3 表格列推断 — 减少主要的繁琐操作
 8. 1.5 双击内联编辑 — 体验打磨
 9. 2.5 快速修复 — 需要扩展诊断系统
 10. 2.4 Gateway 响应映射 — 需要 gateway schema 内省
 11. 3.1 CRUD 向导 — 基于模板的终极功能
 12. 3.2 AI 方法生成 — 利用已有 AI 基础设施
 13. 3.3 表单自动绑定 — 需要深度组件树分析

 ---
 关键文件

 ┌─────────────────┬───────────────────────────────────────────────────────────┐
 │      区域       │                         文件路径                          │
 ├─────────────────┼───────────────────────────────────────────────────────────┤
 │ State/Params UI │ packages/editor-ui/src/panels/PagePanel.tsx               │
 ├─────────────────┼───────────────────────────────────────────────────────────┤
 │ 方法/动作编辑   │ packages/editor-plugins/logic-flow/src/LogicFlowPanel.tsx │
 ├─────────────────┼───────────────────────────────────────────────────────────┤
 │ 属性/事件绑定   │ packages/editor-plugins/setter/src/SetterPanel.tsx        │
 ├─────────────────┼───────────────────────────────────────────────────────────┤
 │ 问题面板        │ packages/editor-ui/src/ui/Console.tsx                     │
 ├─────────────────┼───────────────────────────────────────────────────────────┤
 │ 诊断 Store      │ packages/editor-ui/src/store/diagnosticStore.ts           │
 ├─────────────────┼───────────────────────────────────────────────────────────┤
 │ Action 契约     │ packages/schema/contracts/action-contracts.ts             │
 ├─────────────────┼───────────────────────────────────────────────────────────┤
 │ AI 编排器       │ packages/ai-agents/src/orchestrators/                     │
 └─────────────────┴───────────────────────────────────────────────────────────┘

 验证方式

 - 每项改动后在编辑器中打开考勤审批列表页面，实际操作验证
 - 运行 pnpm lint 确保代码规范
 - 运行 pnpm -r build 确保构建通过
