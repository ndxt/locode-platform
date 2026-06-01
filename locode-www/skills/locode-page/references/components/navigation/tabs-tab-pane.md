# Tabs.TabPane

Source: `packages/schema/contracts/page`

- category: `navigation`
- runtimeType: `antd.Tabs.TabPane`

## Props

- `key`: string - 对应 activeKey
- `label`: SchemaNode - 选项卡头显示文字
- `tab`: SchemaNode - 旧版选项卡头显示文字
- `icon`: SchemaNode - 选项卡头显示图标
- `disabled`: boolean; expression; default=false - 禁用此选项卡
- `closable`: boolean; expression; default=true - 是否显示关闭按钮
- `closeIcon`: SchemaNode - 自定义关闭图标
- `forceRender`: boolean; expression; default=false - 被隐藏时是否渲染 DOM 结构
- `destroyOnHidden`: boolean; expression; default=false - 隐藏时销毁 DOM
- `destroyInactiveTabPane`: boolean; expression; default=false - 隐藏时销毁 DOM（已废弃）

## Events

- none

## Children

- type: `nodes` - 选项卡内容
