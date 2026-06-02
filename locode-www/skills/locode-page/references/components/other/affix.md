# Affix

Source: `packages/schema/contracts/page`

- category: `other`
- runtimeType: `antd.Affix`

## Props

- `offsetBottom`: number; expression - 距离窗口底部达到指定偏移量后触发
- `offsetTop`: number; expression; default=0 - 距离窗口顶部达到指定偏移量后触发
- `target`: function - 设置 Affix 需要监听其滚动事件的元素

## Deprecated Props

Do not generate these props in new JSON. They are listed only for migrating existing JSON.

- `onChange`: function; deprecated; 请使用 onVisibleChange - 固定状态改变时触发的回调函数（已废弃）

## Events

- `onVisibleChange`: 固定状态改变时触发的回调函数 Params: visible:boolean.

## Children

- type: `node` - 固定内容
