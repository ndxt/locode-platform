# Calendar

Source: `packages/schema/contracts/page`

- category: `data-display`
- runtimeType: `antd.Calendar`

## Props

- `cellRender`: function - 自定义单元格渲染
- `defaultValue`: any - 默认展示的日期
- `disabledDate`: function - 不可选择的日期
- `fullscreen`: boolean; expression; default=true - 是否全屏显示
- `headerRender`: function - 自定义头部内容
- `mode`: enum; expression; default=month; enum=month | year - 初始模式
- `validRange`: array; expression - 设置可以切换的日期范围
- `value`: any; expression - 展示日期

## Deprecated Props

Do not generate these props in new JSON. They are listed only for migrating existing JSON.

- `dateFullCellRender`: function; deprecated; 请使用 cellRender - 自定义单元格渲染（已废弃）

## Events

- `onSelect`: 点击选择日期回调 Params: date:any.
- `onPanelChange`: 日期面板变化回调 Params: date:any, mode:string.

## Children

- type: `none`
