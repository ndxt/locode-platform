# Chart.Line

Source: `packages/schema/contracts/page`

- category: `chart`
- runtimeType: `Chart.Line`
- usageScenario: 展示数据连续变化趋势，适用于时间序列、月度/季度趋势分析、多指标对比折线

## Props

- `data`: array; required; expression - 数据源，数组对象，每项包含 xField 和 yField 对应的字段
- `xField`: string; required - X 轴对应的数据字段名
- `yField`: string; required - Y 轴对应的数据字段名
- `colorField`: string - 颜色分组字段名，用于多折线图
- `title`: any; expression - 图表标题，支持字符串或配置对象
- `height`: number; expression - 图表高度（px），默认 300
- `autoFit`: boolean; expression; default=true - 是否自适应容器宽度
- `legend`: any; expression - 图例配置，false 隐藏图例
- `tooltip`: any; expression - 提示信息配置
- `label`: any; expression - 数据标签配置
- `axis`: any; expression - 坐标轴配置对象
- `style`: any; expression - 图形绘制属性，如线条颜色、宽度等
- `theme`: string; expression - 主题，支持 "light" / "dark"
- `slider`: any; expression - 缩略轴配置
- `scrollbar`: any; expression - 滚动条配置

## Events

- `onReady`: 图表渲染完成的回调 Params: chart:Chart.

## Children

- type: `none`

