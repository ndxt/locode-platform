# Collapse.Panel

Source: `packages/schema/contracts/page`

- category: `data-display`
- runtimeType: `antd.Collapse.Panel`

## Props

- `collapsible`: enum; expression; enum=header | icon | disabled - 可折叠区域
- `extra`: SchemaNode - 自定义渲染每个面板右上角的内容
- `forceRender`: boolean; expression; default=false - 强制渲染面板内容
- `header`: SchemaNode - 面板头内容
- `key`: string; required - 对应 activeKey
- `showArrow`: boolean; expression; default=true - 是否展示当前面板上的箭头

## Events

- none

## Children

- type: `nodes` - 面板内容

