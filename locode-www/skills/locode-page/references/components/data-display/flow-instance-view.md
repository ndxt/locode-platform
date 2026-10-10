# FlowInstanceView

Source: `packages/schema/contracts/page`

- category: `data-display`
- runtimeType: `locode.FlowInstanceView`
- usageScenario: 在业务页面的弹窗或抽屉中只读展示流程实例节点、连线和运行状态
- description: 按 flowInstId 加载真实实例快照，使用流程设计器的只读实例视图展示流程和节点办理记录。

## Props

- `data`: any; expression - 实例接口返回的快照对象，包含 flowInstId、flow、nodes、nodeRecords、nodeViews 和 viewFlowInst。
- `flowInstId`: string; expression - 流程实例 ID；未提供 data 时，组件据此调用 Locode 实例图接口自加载。
- `flowCode`: string; expression - 流程代码，可选；与 flowInstId 一起提供可增强实例图定义识别。
- `height`: number; expression; default=520 - 组件高度，最小按 240px 渲染。
- `fitView`: boolean; expression; default=true - 首次渲染时是否自动缩放以完整显示全部节点。
- `showMinimap`: boolean; expression; default=false - 是否显示右下角流程缩略图。
- `showLegend`: boolean; expression; default=true - 是否显示流程名称和状态图例。
- `emptyText`: string; expression; default=暂无流程图数据 - 没有流程图数据时的提示文本。
- `style`: object; expression - 组件根容器的行内样式。
- `className`: string; expression - 组件根容器的 CSS 类名。

## Events

- none

## Children

- type: `none`
