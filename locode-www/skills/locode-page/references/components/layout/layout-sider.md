# Layout.Sider

Source: `packages/schema/contracts/page`

- category: `layout`
- runtimeType: `antd.Layout.Sider`

## Props

- `breakpoint`: enum; enum=xs | sm | md | lg | xl | xxl - 触发响应式布局的断点
- `collapsed`: boolean; expression - 当前收起状态
- `collapsedWidth`: number; default=80 - 收缩宽度
- `collapsible`: boolean; default=false - 是否可收起
- `defaultCollapsed`: boolean; default=false - 默认收起状态
- `reverseArrow`: boolean; default=false - 翻转折叠提示箭头的方向
- `theme`: enum; default=dark; enum=light | dark - 主题
- `trigger`: SchemaNode - 自定义触发器
- `width`: number; default=200 - 宽度
- `zeroWidthTriggerStyle`: object - 零宽度触发器样式

## Events

- `onBreakpoint`: 触发响应式布局断点回调 Params: broken:boolean.
- `onCollapse`: 收起/展开回调 Params: collapsed:boolean, type:'clickTrigger' | 'responsive'.

## Children

- type: `nodes` - Sider 内容

