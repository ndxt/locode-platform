# WorkflowInstanceGraph

Source: `packages/schema/contracts/page`

- category: `data-display`
- runtimeType: `locode.WorkflowInstanceGraph`
- usageScenario: 在业务页面的弹窗或抽屉中只读展示流程实例节点、连线和运行状态
- description: 读取 Gateway view-flow(flowGraph) 返回的 { flow, nodes } 并渲染只读流程实例图。

## Props

- `data`: any; required; expression - 流程图数据，支持 { flow, nodes }、Gateway data 包装或对应 JSON 字符串。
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
