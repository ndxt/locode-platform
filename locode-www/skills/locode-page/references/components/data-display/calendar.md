# Calendar

Source: `packages/schema/contracts/page`

- category: `data-display`
- runtimeType: `antd.Calendar`
- usageScenario: 日期选择、排班与考勤月历；children 可作为月视图日期格的可视化模板

## Props

- `cellRender`: function - 追加自定义单元格内容；函数返回的 SchemaNode 会自动渲染
- `fullCellRender`: function - 完整替换单元格内容；配置 children 模板时由模板优先
- `defaultValue`: any; expression - 默认展示的日期
- `disabledDate`: function - 不可选择的日期
- `fullscreen`: boolean; expression; default=true - 是否全屏显示
- `showWeek`: boolean; expression; default=false - 是否显示周数
- `headerRender`: function - 自定义头部内容
- `locale`: object; expression - 日历国际化配置
- `mode`: enum; expression; default=month; enum=month | year - 初始模式
- `validRange`: array; expression - 设置可以切换的日期范围
- `value`: any; expression - 展示日期
- `classNames`: object; expression - Calendar 语义化结构 className
- `styles`: object; expression - Calendar 语义化结构样式

## Deprecated Props

Do not generate these props in new JSON. They are listed only for migrating existing JSON.

- `dateFullCellRender`: function; deprecated; 请使用 fullCellRender - 自定义单元格渲染（已废弃）
- `dateCellRender`: function; deprecated; 请使用 cellRender - 自定义日期单元格附加内容（已废弃）
- `monthFullCellRender`: function; deprecated; 请使用 fullCellRender - 自定义月份单元格完整内容（已废弃）
- `monthCellRender`: function; deprecated; 请使用 cellRender - 自定义月份单元格附加内容（已废弃）

## Events

- `onChange`: 展示日期变化回调 Params: date:any.
- `onSelect`: 点击选择日期回调 Params: date:any, info:object.
- `onPanelChange`: 日期面板变化回调 Params: date:any, mode:string.

## Children

- type: `nodes` - 月视图日期格可视化模板；表达式可读取 calendarDate、calendarInfo、originNode
