# Progress

Source: `packages/schema/contracts/page`

- category: `feedback`
- runtimeType: `antd.Progress`

## Props

- `format`: function - 内容的格式函数
- `percent`: number; expression; default=0 - 当前进度百分比
- `showInfo`: boolean; expression; default=true - 是否显示进度数值或状态图标
- `size`: any; expression; default=default - 进度条尺寸
- `status`: enum; expression; enum=success | exception | normal | active - 进度条的状态
- `steps`: number; expression - 进度条总步数
- `strokeLinecap`: enum; expression; default=round; enum=round | square | butt - 进度条端点形状
- `strokeWidth`: number; expression - 进度条线的宽度
- `strokeColor`: any; expression - 进度条的颜色
- `trailColor`: string; expression - 未完成的分段的颜色
- `type`: enum; expression; default=line; enum=line | circle | dashboard | block - 进度条类型
- `circleWidth`: any; expression - 圆形进度条线的宽度（仅 circle/dashboard）
- `success`: object; expression - 成功的进度条相关配置
- `gapDegree`: number; expression - 仪表盘进度条缺口角度
- `gapPosition`: enum; expression; enum=top | bottom | left | right - 仪表盘进度条缺口位置

## Events

- none

## Children

- type: `none`

