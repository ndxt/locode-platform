# Tour

Source: `packages/schema/contracts/page`

- category: `data-display`
- runtimeType: `antd.Tour`

## Props

- `arrow`: any; expression; default=true - 是否显示箭头
- `current`: number; expression; default=0 - 当前处于第几步
- `defaultCurrent`: number; default=0 - 默认处于第几步
- `indicatorsRender`: function - 自定义指示器
- `open`: boolean; expression; default=true - 是否开启
- `steps`: array; required; expression - 引导步骤
- `type`: enum; expression; default=default; enum=default | primary - 引导类型
- `zIndex`: number; expression - Tour 的层级

## Events

- `onChange`: 步骤改变时的回调 Params: current:number.
- `onClose`: 关闭 Tour 时的回调 Params: current:number.
- `onFinish`: 完成 Tour 时的回调

## Children

- type: `none`

