# Tooltip

Source: `packages/schema/contracts/page`

- category: `data-display`
- runtimeType: `antd.Tooltip`

## Props

- `arrow`: any; expression; default=true - 修改箭头的显示状态
- `color`: string; expression - 背景色
- `defaultOpen`: boolean; default=false - 默认是否显隐
- `open`: boolean; expression - 用于手动控制浮层显隐
- `overlayClassName`: string; expression - 卡片类名
- `overlayStyle`: object; expression - 卡片样式
- `overlayInnerStyle`: object; expression - 卡片内容样式
- `placement`: enum; expression; default=top; enum=top | left | right | bottom | topLeft | topRight | bottomLeft | bottomRight | leftTop | leftBottom | rightTop | rightBottom - 气泡卡片位置
- `title`: SchemaNode - 提示文字
- `trigger`: enum; expression; default=hover; enum=hover | focus | click | contextMenu - 触发行为
- `mouseEnterDelay`: number; expression; default=0.1 - 鼠标移入后延时多少才显示
- `mouseLeaveDelay`: number; expression; default=0.1 - 鼠标移出后延时多少才隐藏
- `destroyOnHidden`: boolean; expression; default=false - 关闭时是否销毁

## Events

- `onOpenChange`: 显示隐藏的回调 Params: open:boolean.

## Children

- type: `node` - 触发元素

