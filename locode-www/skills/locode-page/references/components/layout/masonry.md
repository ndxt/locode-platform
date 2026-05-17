# Masonry

Source: `packages/schema/contracts/page`

- category: `layout`
- runtimeType: `antd.Masonry`

## Props

- `columns`: any; expression; default=3 - 列数
- `gutter`: any; expression; default=0 - 间距
- `items`: array; expression - 瀑布流数据
- `fresh`: boolean; expression; default=false - 是否持续监听子元素尺寸变化
- `sequential`: boolean; expression; default=false - 是否按顺序排列

## Events

- `onLayoutChange`: 列排序变化回调 Params: layout:any[].

## Children

- type: `nodes` - 瀑布流子元素

