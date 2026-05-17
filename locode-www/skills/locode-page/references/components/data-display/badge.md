# Badge

Source: `packages/schema/contracts/page`

- category: `data-display`
- runtimeType: `antd.Badge`

## Props

- `color`: string; expression - 自定义小圆点的颜色
- `count`: any; expression - 展示的数字
- `dot`: boolean; expression; default=false - 不展示数字，只有一个小红点
- `offset`: array; expression - 设置状态点的位置偏移
- `overflowCount`: number; expression; default=99 - 展示封顶的数字值
- `showZero`: boolean; expression; default=false - 当数值为 0 时，是否展示 Badge
- `size`: enum; expression; default=default; enum=default | small - 在设置了 count 时有效，设置小圆点的大小
- `status`: enum; expression; enum=success | processing | default | error | warning - 设置 Badge 为状态点
- `text`: SchemaNode - 在设置了 status 时有效，设置状态点的文本
- `title`: string; expression - 设置鼠标放在状态点上时显示的文字
- `styles`: object; expression - 设置样式

## Events

- none

## Children

- type: `node` - 包裹元素

