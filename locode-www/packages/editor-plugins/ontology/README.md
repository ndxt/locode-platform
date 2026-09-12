# 模型文件编辑

本体研发从“文件”栏目进入，文件类型 `ontology`、扩展名 `.ontology.json`、文档类型 `ontology`。
插件仅注册文件 canvas renderer，不注册独立导航、侧栏或工作台页面。

当前复用 `@shenbi/editor-ui/json-document-editor` 的 JSON 编辑、保存与只读机制；通过 workspace 提交正文和目录。
创建时选择目录与模块作用域，模块留空使用应用通用模块；每模块仍只有一个顶层逻辑模型。
模型发布继续使用本体领域校验和批准流程，文件保存不能发布。

已删除无生产入口的独立 Studio 原型、模拟数据和专用状态。
后续按 `document/model-design/ontology-development-plan.md` 在文件编辑器内逐步补齐真实模型维护，复用现有表单与诊断组件。
需求开发与表结构设计整合是后续方向，不在本次实现范围。
