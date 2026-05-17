# Splitter

Source: `packages/schema/contracts/page`

- category: `layout`
- runtimeType: `antd.Splitter`

## Props

- `orientation`: enum; expression; default=horizontal; enum=horizontal | vertical - 布局方向
- `lazy`: boolean; expression; default=false - 懒加载模式

## Events

- `onResize`: 面板大小变化回调 Params: sizes:number[].
- `onResizeStart`: 拖拽开始回调 Params: sizes:number[].
- `onResizeEnd`: 拖拽结束回调 Params: sizes:number[].
- `onCollapse`: 展开/折叠回调 Params: collapsed:boolean[], sizes:number[].

## Children

- type: `nodes` - Splitter.Panel 列表

