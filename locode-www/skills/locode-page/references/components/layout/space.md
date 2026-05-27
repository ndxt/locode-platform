# Space

Source: `packages/schema/contracts/page`

- category: `layout`
- runtimeType: `antd.Space`
- usageScenario: 控制相邻元素间距（如按钮组、标签组），不适合用作动态/历史记录列表容器

## Props

- `align`: enum; expression; enum=start | end | center | baseline - 对齐方式
- `direction`: enum; expression; default=horizontal; enum=vertical | horizontal - Deprecated. Use `orientation` instead.
- `orientation`: enum; expression; default=horizontal; enum=vertical | horizontal - 间距方向
- `size`: any; expression; default=small - 间距大小，可传 small | middle | large | number | [水平, 垂直]
- `split`: SchemaNode - Deprecated. Use `separator` instead.
- `separator`: SchemaNode - 自定义分隔符
- `wrap`: boolean; expression; default=false - 是否自动换行，仅在 horizontal 时有效

## Events

- none

## Children

- type: `nodes` - 子元素列表
