# `@shenbi/editor-plugin-app-settings`

Locode 应用设置工作台插件。

## 负责内容

- 左侧活动栏底部的设置入口
- `settings` workbench view
- 应用基础信息、资源、字典、规则、角色、版本等设置页 UI
- 对应的 Locode host command id 常量

## 边界

- 这是业务插件，不属于 `@shenbi/editor-ui` 宿主层
- 宿主只负责渲染 workbench view 与 activity item
- Locode shell / preview 负责提供后端命令绑定
