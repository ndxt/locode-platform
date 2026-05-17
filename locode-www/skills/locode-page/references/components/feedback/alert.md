# Alert

Source: `packages/schema/contracts/page`

- category: `feedback`
- runtimeType: `antd.Alert`

## Props

- `action`: SchemaNode - 自定义操作项
- `banner`: boolean; expression; default=false - 是否用作顶部公告
- `closable`: boolean; expression; default=false - 是否显示关闭按钮
- `closeIcon`: SchemaNode - 自定义关闭 Icon
- `closeText`: SchemaNode - 自定义关闭按钮
- `description`: SchemaNode - 警告提示的辅助性文字介绍
- `icon`: SchemaNode - 自定义图标
- `message`: SchemaNode; required - 警告提示内容
- `showIcon`: boolean; expression; default=false - 是否显示辅助图标
- `type`: enum; expression; default=info; enum=success | info | warning | error - 指定警告提示的样式

## Events

- `onClose`: 关闭时触发的回调函数 Params: e:MouseEvent.
- `afterClose`: 关闭动画结束后触发的回调函数

## Children

- type: `none`

