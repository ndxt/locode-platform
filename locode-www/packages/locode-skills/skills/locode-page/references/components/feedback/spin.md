# Spin

Source: `packages/schema/contracts/page`

- category: `feedback`
- runtimeType: `antd.Spin`

## Props

- `delay`: number; expression - 延迟显示加载效果的时间
- `fullscreen`: boolean; expression; default=false - 是否全屏显示
- `indicator`: SchemaNode - 加载指示符
- `percent`: number; expression - 进度百分比（0-100）
- `size`: enum; expression; default=default; enum=small | default | large - 组件大小
- `spinning`: boolean; expression; default=true - 是否加载中
- `description`: SchemaNode - 自定义描述文案
- `wrapperClassName`: string; expression - 包装器的类属性

## Deprecated Props

Do not generate these props in new JSON. They are listed only for migrating existing JSON.

- `tip`: SchemaNode; deprecated; 请使用 description 替换 - 自定义描述文案（已废弃）

## Events

- none

## Children

- type: `nodes` - 包裹的内容
