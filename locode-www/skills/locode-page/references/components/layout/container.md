# Container

Source: `packages/schema/contracts/page`

- category: `layout`
- runtimeType: `shenbi.Container`

## Props

- `variant`: enum; expression; default=default; enum=default | query - 容器布局；query 仅用于查询条件区，统一最小 220px 等宽网格、8px 12px 间距及无内边距标签。省略时保留普通弹性布局。
- `direction`: enum; expression; default=column; enum=row | row-reverse | column | column-reverse - 主轴方向
- `gap`: number; expression; default=0 - 子项间距（px）
- `wrap`: enum; expression; default=nowrap; enum=nowrap | wrap | wrap-reverse - 是否换行
- `style`: object; expression - 透传 CSSProperties

## Events

- none

## Children

- type: `mixed` - 容器子节点
