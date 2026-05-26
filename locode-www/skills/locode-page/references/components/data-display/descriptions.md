# Descriptions

Source: `packages/schema/contracts/page`

- category: `data-display`
- runtimeType: `antd.Descriptions`
- usageScenario: 展示详情键值对信息（如事项基本信息、订单详情）

## Props

- `dataSource`: any; expression - 详情数据源对象，例如 `{{ state.detail }}`；子级 `Descriptions.Item.props.name` 会从这里取值。
- `title`: SchemaNode - 描述列表的标题
- `extra`: SchemaNode - 描述列表的操作区域，显示在右上方
- `bordered`: boolean; expression; default=false - 是否展示边框
- `column`: any; expression; default=3 - 一行的 DescriptionItems 数量
- `layout`: enum; expression; default=horizontal; enum=horizontal | vertical - 描述布局
- `size`: enum; expression; enum=default | middle | small - 设置列表的大小
- `colon`: boolean; expression; default=true - 是否显示 label 后面的冒号
- `items`: array; expression - 描述列表项配置。编辑器中优先通过 Descriptions.Item 子节点维护。
- `labelStyle`: object - 自定义标签样式（已废弃）
- `contentStyle`: object - 自定义内容样式（已废弃）

## Events

- none

## Children

- type: `nodes` - Descriptions.Item 列表

## Binding Pattern

- 详情页应把 `Descriptions.props.dataSource` 绑定到详情对象，例如 `{{ state.leaveDetail }}`。
- 每个 `Descriptions.Item` 用 `props.name` 写字段路径，例如 `applicant` 或 `department.name`。
- 不要把 `{{ state.leaveDetail.applicant }}` 这类字段表达式重复写到 `Descriptions.Item.children`；`children` 只用于自定义展示内容。

## Example

```json
{
  "component": "Descriptions",
  "props": {
    "dataSource": "{{ state.leaveDetail }}",
    "bordered": true
  },
  "children": [
    {
      "component": "Descriptions.Item",
      "props": { "label": "申请人", "name": "applicant" }
    }
  ]
}
```
