# Timeline

Source: `packages/schema/contracts/page`

- category: `data-display`
- runtimeType: `antd.Timeline`
- usageScenario: 展示时序动态、操作日志、历史记录、最新动态列表

## Props

- `items`: array; expression - 通过 items 配置时间轴
- `mode`: enum; expression; default=start; enum=start | alternate | end - 通过设置 mode 可以改变时间轴和内容的相对位置（start=左对齐，end=右对齐，alternate=交替）
- `pending`: SchemaNode - 指定最后一个幽灵节点是否存在或内容
- `pendingDot`: SchemaNode - 指定最后一个幽灵节点的图标
- `reverse`: boolean; expression; default=false - 节点倒序排列

## Events

- none

## Children

- type: `nodes` - Timeline.Item 子节点

