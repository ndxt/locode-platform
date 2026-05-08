# 右侧 Inspector 总览

右侧 Inspector 根据当前文件类型和选中对象展示配置标签。页面组件、接口节点和流程节点都有各自的配置面板，文档按文件类型和标签拆分。

## 页面设计器

- [页面属性](./inspector/page-props)：页面组件的业务参数和复杂属性。
- [页面事件](./inspector/page-events)：页面组件事件、事件辅助和动作链。
- [页面高级](./inspector/page-logic)：页面组件渲染条件、循环和显示控制。
- [页面样式](./inspector/page-style)：页面组件样式对象和样式表达式。

## 接口编排

- [接口节点属性](./inspector/api-props)：Gateway 节点的入参、出参和节点配置。
- [接口节点逻辑](./inspector/api-logic)：Gateway 节点的上下文引用、执行条件和错误处理。

## 流程管理

- [流程节点属性](./inspector/flow-props)：流程节点名称、类型和节点参数。
- [流程节点逻辑](./inspector/flow-logic)：流程节点执行逻辑、上下文和条件控制。

## 空状态

如果右侧 Inspector 为空，通常表示当前没有选中可配置对象，或当前文件类型没有贡献右侧配置面板。先点击画布上的组件或节点，再查看对应标签。
