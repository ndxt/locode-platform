# Chart.Bar

Source: `packages/schema/contracts/page`

- category: `chart`
- runtimeType: `Chart.Bar`
- usageScenario: 水平方向柱状图，适用于类别名称较长、排行榜、横向对比场景

## Props

- `data`: array; required; expression - 数据源
- `xField`: string; required - 数值字段名（水平轴）
- `yField`: string; required - 分类字段名（垂直轴）
- `colorField`: string - 颜色分组字段
- `title`: any; expression - 图表标题
- `height`: number; expression - 图表高度（px），默认 300
- `autoFit`: boolean; expression; default=true - 是否自适应容器宽度
- `stack`: any; expression - 堆叠配置
- `group`: any; expression - 分组配置
- `legend`: any; expression - 图例配置
- `tooltip`: any; expression - 提示信息配置
- `label`: any; expression - 数据标签
- `style`: any; expression - 图形绘制属性
- `theme`: string; expression - 主题，"light" / "dark"

## Events

- `onReady`: 图表渲染完成的回调 Params: chart:Chart.

## Children

- type: `none`

