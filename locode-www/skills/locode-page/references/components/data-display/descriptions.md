# Descriptions

Source: `packages/schema/contracts/page`

- category: `data-display`
- runtimeType: `antd.Descriptions`
- usageScenario: 展示详情键值对信息（如事项基本信息、订单详情）

## Props

- `title`: SchemaNode - 描述列表的标题
- `extra`: SchemaNode - 描述列表的操作区域，显示在右上方
- `bordered`: boolean; expression; default=false - 是否展示边框
- `column`: any; expression; default=3 - 一行的 DescriptionItems 数量
- `layout`: enum; expression; default=horizontal; enum=horizontal | vertical - 描述布局
- `size`: enum; expression; enum=default | middle | small - 设置列表的大小
- `colon`: boolean; expression; default=true - 是否显示 label 后面的冒号
- `items`: array; expression - 描述列表项内容
- `labelStyle`: object - 自定义标签样式（已废弃）
- `contentStyle`: object - 自定义内容样式（已废弃）

## Events

- none

## Children

- type: `nodes` - Descriptions.Item 列表

