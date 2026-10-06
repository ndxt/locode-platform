# Logic Flow UI

该包提供页面方法、生命周期、监听器与数据源的可视化逻辑编辑组件及辅助 API。
当前入口 `@shenbi/editor-plugin-logic-flow` 导出 `LogicOverlay` 等实现，由页面上下文面板使用。

本包不注册导航、工作台视图或底部面板；宿主在当前页面的编辑流程中组合这些组件。

界面使用共享 `@shenbi/i18n` 实例的 `logicFlow` namespace，支持已打开面板实时切换
`zh-CN/en-US`。方法、生命周期、监听器和数据源的固定标签，以及 JSON 本地校验说明，
来自本包成对资源；取消、关闭、删除等通用动作复用 `common`。动作选择和参数帮助通过
`resolveActionPresentation` 读取显式展示元数据，插入仍使用原始 action contract 的
`defaultTemplate`。用户方法名、表达式、参数值、动作 type、分支 key 和 AI 英文描述保留原值。
切换语言不调用 schema patch，也不清空当前搜索或 JSON 草稿。
