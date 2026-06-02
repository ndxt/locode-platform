# Divider

Source: `packages/schema/contracts/page`

- category: `layout`
- runtimeType: `antd.Divider`

## Props

- `dashed`: boolean; expression; default=false - 是否虚线
- `orientation`: enum; expression; default=horizontal; enum=horizontal | vertical - 分割线方向
- `orientationMargin`: any; expression - 标题位置偏移
- `plain`: boolean; expression; default=false - 文字是否显示为普通正文样式
- `variant`: enum; expression; default=solid; enum=dashed | dotted | solid - 分割线样式

## Deprecated Props

Do not generate these props in new JSON. They are listed only for migrating existing JSON.

- `type`: enum; expression; default=horizontal; enum=horizontal | vertical; deprecated - 分割线方向（已废弃，请用 orientation）

## Events

- none

## Children

- type: `text` - 标题文字
