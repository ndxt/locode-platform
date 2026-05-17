# Anchor

Source: `packages/schema/contracts/page`

- category: `navigation`
- runtimeType: `antd.Anchor`

## Props

- `affix`: boolean; expression; default=true - 固定模式
- `bounds`: number; expression; default=5 - 锚点区域边界
- `targetOffset`: number; expression - 锚点滚动偏移量
- `offsetTop`: number; expression; default=0 - 距离顶部偏移
- `showInkInFixed`: boolean; expression; default=false - 固定模式下是否显示小圆点
- `direction`: enum; expression; default=vertical; enum=vertical | horizontal - 锚点方向
- `items`: array; expression - 数据配置
- `replace`: boolean; expression; default=false - 是否替换历史记录

## Events

- `onChange`: 监听锚点链接改变 Params: currentActiveLink:string.
- `onClick`: 点击锚点链接触发 Params: e:MouseEvent, link:object.

## Children

- type: `none` - 使用 items 配置

