# QRCode

Source: `packages/schema/contracts/page`

- category: `data-display`
- runtimeType: `antd.QRCode`

## Props

- `bgColor`: string; expression; default=transparent - 背景色
- `bordered`: boolean; expression; default=true - 是否有边框
- `color`: string; expression; default=#000 - 二维码颜色
- `errorLevel`: enum; expression; default=M; enum=L | M | Q | H - 纠错等级
- `icon`: string; expression - 二维码中图片的地址
- `iconSize`: any; expression; default=40 - 二维码中图片的大小
- `size`: number; expression; default=160 - 二维码大小
- `status`: enum; expression; default=active; enum=active | expired | loading - 二维码状态
- `value`: string; required; expression - 扫描后的地址

## Events

- `onRefresh`: 点击刷新按钮的回调

## Children

- type: `none`

