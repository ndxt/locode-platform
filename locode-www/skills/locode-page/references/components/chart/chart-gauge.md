# Chart.Gauge

Source: `packages/schema/contracts/page`

- category: `chart`
- runtimeType: `Chart.Gauge`
- usageScenario: 展示单一指标的达成进度或比率，适用于 KPI 完成率、系统使用率、业务目标进度等场景

## Props

- `data`: object; required; expression - 数据对象，格式：{ target: number, total: number, percent?: number, thresholds?: number[] }
- `title`: any; expression - 图表标题
- `height`: number; expression - 图表高度（px），默认 300
- `autoFit`: boolean; expression; default=true - 是否自适应容器宽度
- `legend`: any; expression - 图例配置
- `tooltip`: any; expression - 提示信息配置
- `label`: any; expression - 标签配置
- `style`: any; expression - 样式配置，支持 arc/pin/pointer/text 前缀属性
- `theme`: string; expression - 主题，"light" / "dark"

## Events

- `onReady`: 图表渲染完成的回调 Params: chart:Chart.

## Children

- type: `none`

