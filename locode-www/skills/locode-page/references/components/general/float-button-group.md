# FloatButton.Group

Source: `packages/schema/contracts/page`

- category: `general`
- runtimeType: `antd.FloatButton.Group`

## Props

- `open`: boolean; expression - 菜单是否可见（配合 trigger 使用）
- `closeIcon`: SchemaNode - 自定义关闭按钮图标
- `shape`: enum; expression; default=circle; enum=circle | square - 子按钮形状
- `trigger`: enum; expression; enum=click | hover - 触发菜单的行为
- `placement`: enum; expression; default=top; enum=top | left | right | bottom - 菜单弹出位置

## Events

- `onOpenChange`: 菜单打开状态变化回调 Params: open:boolean.
- `onClick`: 点击按钮时的回调 Params: event:MouseEvent.

## Children

- type: `nodes` - FloatButton 列表

