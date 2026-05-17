# Container

Source: `packages/schema/contracts/page`

- category: `layout`
- runtimeType: `shenbi.Container`

## Props

- `direction`: enum; expression; default=column; enum=row | row-reverse | column | column-reverse - 主轴方向
- `gap`: number; expression; default=0 - 子项间距（px）
- `wrap`: enum; expression; default=nowrap; enum=nowrap | wrap | wrap-reverse - 是否换行
- `style`: object; expression - 透传 CSSProperties

## Events

- none

## Children

- type: `mixed` - 容器子节点

