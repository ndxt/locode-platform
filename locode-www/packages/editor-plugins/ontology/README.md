# 模型文件编辑

本体研发从“文件”栏目进入，文件类型 `ontology`、扩展名 `.ontology.json`、文档类型 `ontology`。
插件仅注册文件 canvas renderer，不注册独立导航、侧栏或工作台页面。

当前复用 `@shenbi/editor-ui/json-document-editor` 的文档内容、保存、只读和撤销/重做机制，提供模型表单与 JSON 两种视图；通过 workspace 提交正文和目录。
在线创建时按名称选择模块，通用模块存在时默认选中；目录与模块独立，每模块仍只有一个顶层逻辑模型。
模型发布继续使用本体领域校验和批准流程，文件保存不能发布。

表单支持新增对象、属性、关系，维护名称、说明、属性类型、必填、单位、小数位数、枚举引用、敏感级别、主键以及关系端点/基数。新增对象的主键、新增关系的端点和基数须由用户明确填写。已有语义 ID 不在表单中改名或删除；这些操作须结合后续引用诊断处理，完整定义仍可通过 JSON 编辑。

每次表单操作只更新对应字段，保留来源、约束、动作、生命周期及扩展字段。类型变更不自动删除精度规则，冲突会提示修正。表单/JSON 共用一份文本历史并注册宿主撤销/重做；外部内容替换或关闭文件后历史重新初始化，不建立全局模型缓存。未完成的 JSON 保留在宿主工作副本中，但格式错误会阻止保存，不能切入表单假装已修复。

表单只做基本结构和输入保护，完整诊断使用现有后端校验。文件下方提供“校验已保存草稿”和“暂存设计评审”：

- 校验前通过 workspace 元数据解析真实文档 ID，并比较已保存正文；不假定 VFS 文件 ID 等于后台文档 ID，不把本地保存状态当成后台同步成功。
- 校验针对模块合并草稿，包含其他分组；先后核对分组修订和 workspace 修订，保留完整草稿及原始诊断字段。评审元数据变动也会使校验失效。
- 未保存、作用域不匹配、读取失败、修订变化或阻断诊断均不能暂存。只读文件可以读取诊断，不能暂存。请求期间编辑器暂时只读，切换文件/内容后的旧响应不再使用。
- 暂存传递已核对的 `expectedRevisions`，由服务端重新校验并发；回执检查 reviewId、contentHash、status 和 draftRevisions。成功后需刷新或重开文件同步后台变化，不自动覆盖正文。结果不确定时须先核实，不直接重复写入。

暂存不是批准或发布，也不确认推断事实。诊断到具体元素的定位、显式评审确认、真实登录保存/刷新重开、跨文件历史和并发冲突仍需后续完成。

已删除无生产入口的独立 Studio 原型、模拟数据和专用状态。
后续按 `document/model-design/ontology-development-plan.md` 在文件编辑器内补齐诊断定位与评审确认，复用已有服务。
需求开发与表结构设计整合是后续方向，不在本次实现范围。

验证命令（在 `locode-www` 执行）：

```bash
pnpm --filter @shenbi/editor-plugin-ontology test
pnpm --filter @shenbi/editor-plugin-ontology type-check
pnpm --filter @shenbi/editor-ui exec vitest run src/ui/JsonDocumentEditor.test.tsx
pnpm --filter @shenbi/editor-ui type-check
pnpm lint:plugin-context-boundaries
```

这些检查验证组件与宿主协议，不替代真实后台保存、并发冲突和业务评审验收。
