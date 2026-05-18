# Steps

Source: `packages/schema/contracts/page`

- category: `navigation`
- runtimeType: `antd.Steps`
- usageScenario: 展示流程步骤、审批进度、任务完成阶段

## Props

- `current`: number; expression; default=0 - 当前步骤，从 0 开始
- `initial`: number; expression; default=0 - 起始步骤序号
- `direction`: enum; expression; default=horizontal; enum=horizontal | vertical - 步骤条方向
- `labelPlacement`: enum; expression; default=horizontal; enum=horizontal | vertical - 标签放置位置
- `percent`: number; expression - 当前步骤的进度
- `progressDot`: any; expression; default=false - 点状步骤条
- `size`: enum; expression; default=default; enum=default | small - 步骤条大小
- `status`: enum; expression; default=process; enum=wait | process | finish | error - 当前步骤状态
- `type`: enum; expression; default=default; enum=default | dot | inline | navigation | panel - 步骤条类型
- `items`: array; expression - 配置选项卡内容
- `responsive`: boolean; expression; default=true - 屏幕宽度小于 532px 时自动垂直显示

## Events

- `onChange`: 步骤改变时触发 Params: current:number.

## Children

- type: `none` - 使用 items 配置

