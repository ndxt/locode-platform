# Descriptions.Item

Source: `packages/schema/contracts/page`

- category: `data-display`
- runtimeType: `antd.Descriptions.Item`

## Props

- `name`: any; expression - 绑定父级 Descriptions.dataSource 中的字段，支持 applicant 或 department.name。
- `label`: SchemaNode - 内容的描述
- `span`: any; expression; default=1 - 包含列的数量

## Deprecated Props

Do not generate these props in new JSON. They are listed only for migrating existing JSON.

- `labelStyle`: object; deprecated; 请使用 styles.label 替换 - 自定义标签样式（已废弃）
- `contentStyle`: object; deprecated; 请使用 styles.content 替换 - 自定义内容样式（已废弃）

## Events

- none

## Children

- type: `mixed` - 内容/绑定值
