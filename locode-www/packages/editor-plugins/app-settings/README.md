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

## 应用内即时通讯

基本信息的“启用即时通讯”保存为 `appSetUp.im.enabled`，缺省关闭。
开启后显示“入口位置”：右下角、左下角、顶部栏，保存为 `appSetUp.im.placement`
（`right-bottom` / `left-bottom` / `header`）。未配置或非法值按右下角处理。
关闭开关只隐藏位置选项，保留选择，重新开启后继续使用；手机沿用相同位置。
后端整字段替换 `appSetUp` / `gitConfig`，保存必须保留表单不负责的字段，
包括应用入口 `pageCode`、其他扩展配置及 `im` 下的未知字段。
运行端刷新应用配置后生效；它不是运行端本地保存的外观偏好。
