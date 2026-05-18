# Watermark

Source: `packages/schema/contracts/page`

- category: `feedback`
- runtimeType: `antd.Watermark`

## Props

- `content`: any; expression - 水印内容
- `font`: object; expression - 文字样式
- `gap`: array; expression; default=[100,100] - 水印之间的间距
- `image`: string; expression - 图片源（建议导出 2 倍或 3 倍图）
- `offset`: array; expression - 水印距离容器左上角的偏移量
- `rotate`: number; expression; default=-22 - 水印绘制时旋转的角度
- `width`: number; expression - 水印的宽度
- `height`: number; expression - 水印的高度
- `inherit`: boolean; expression; default=true - 是否继承父元素的水印

## Events

- none

## Children

- type: `nodes` - 需要添加水印的内容

