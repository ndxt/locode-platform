# Dropdown

Source: `packages/schema/contracts/page`

- category: `navigation`
- runtimeType: `antd.Dropdown`

## Props

- `menu`: object; expression - 菜单配置
- `open`: boolean; expression - 菜单是否显示
- `disabled`: boolean; expression; default=false - 是否禁用
- `placement`: enum; expression; default=bottomLeft; enum=bottom | bottomLeft | bottomRight | top | topLeft | topRight - 菜单弹出位置
- `trigger`: array; expression; default=["hover"] - 触发行为
- `arrow`: boolean; expression; default=false - 下拉框箭头是否可见
- `destroyOnHidden`: boolean; expression; default=false - 关闭时销毁

## Events

- `onOpenChange`: 菜单显示状态改变时调用 Params: open:boolean, info:object.

## Children

- type: `node` - 触发元素

