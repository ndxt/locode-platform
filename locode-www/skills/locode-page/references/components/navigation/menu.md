# Menu

Source: `packages/schema/contracts/page`

- category: `navigation`
- runtimeType: `antd.Menu`

## Props

- `items`: array; expression - 菜单内容
- `mode`: enum; expression; default=vertical; enum=horizontal | vertical | inline - 菜单类型
- `theme`: enum; expression; default=light; enum=light | dark - 主题
- `selectedKeys`: array; expression - 当前选中的菜单项 key
- `defaultSelectedKeys`: array; default=[] - 初始选中的菜单项 key
- `openKeys`: array; expression - 当前展开的子菜单 key
- `defaultOpenKeys`: array - 初始展开的子菜单 key
- `inlineCollapsed`: boolean; expression - inline 模式的折叠状态
- `inlineIndent`: number; expression; default=24 - inline 模式的子菜单缩进
- `multiple`: boolean; expression; default=false - 是否允许多选
- `selectable`: boolean; expression; default=true - 是否允许选中
- `triggerSubMenuAction`: enum; expression; default=hover; enum=hover | click - SubMenu 展开/关闭的触发行为

## Events

- `onClick`: 点击菜单项时的回调 Params: info:object.
- `onSelect`: 选中菜单项时的回调 Params: info:object.
- `onDeselect`: 取消选中菜单项时的回调 Params: info:object.
- `onOpenChange`: Sub Menu 展开关闭的回调 Params: openKeys:string[].

## Children

- type: `none` - 使用 items 配置

