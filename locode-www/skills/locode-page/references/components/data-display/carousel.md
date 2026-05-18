# Carousel

Source: `packages/schema/contracts/page`

- category: `data-display`
- runtimeType: `antd.Carousel`

## Props

- `autoplay`: boolean; expression; default=false - 是否自动切换
- `autoplaySpeed`: number; expression; default=3000 - 自动切换的间隔
- `dots`: any; expression; default=true - 是否显示面板指示点
- `dotPosition`: enum; expression; default=bottom; enum=top | bottom | left | right - 面板指示点位置
- `effect`: enum; expression; default=scrollx; enum=scrollx | fade - 动画效果函数
- `easing`: string; expression; default=linear - 动画效果
- `infinite`: boolean; expression; default=true - 是否开启无限循环
- `waitForAnimate`: boolean; expression; default=false - 是否等待动画完成

## Events

- `afterChange`: 切换面板的回调 Params: current:number.
- `beforeChange`: 切换面板的回调 Params: from:number, to:number.

## Children

- type: `nodes` - 轮播内容

