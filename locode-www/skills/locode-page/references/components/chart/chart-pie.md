# Chart.Pie

Source: `packages/schema/contracts/page`

- category: `chart`
- runtimeType: `Chart.Pie`
- usageScenario: 展示各部分占总体的比例关系，适用于部门占比、类别分布、资源分配等场景；innerRadius >0 时变为环图

## Props

- `data`: array; required; expression - 数据源，每项包含 angleField 和 colorField 对应的字段
- `angleField`: string; required - 角度（数值）字段名，决定各扇形大小
- `colorField`: string; required - 颜色/分类字段名，区分各扇形
- `innerRadius`: number; expression - 内半径（0-1），大于 0 时变为环形图（donut）
- `title`: any; expression - 图表标题
- `height`: number; expression - 图表高度（px），默认 300
- `autoFit`: boolean; expression; default=true - 是否自适应容器宽度
- `legend`: any; expression - 图例配置
- `tooltip`: any; expression - 提示信息配置
- `label`: any; expression - 数据标签（扇形上的文字）
- `style`: any; expression - 扇形绘制属性
- `theme`: string; expression - 主题，"light" / "dark"

## Events

- `onReady`: 图表渲染完成的回调 Params: chart:Chart.

## Children

- type: `none`

