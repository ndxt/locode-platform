# Chart.Area

Source: `packages/schema/contracts/page`

- category: `chart`
- runtimeType: `Chart.Area`
- usageScenario: 折线与坐标轴之间区域着色，强调累计总量与趋势变化，适用于流量、销售额趋势展示

## Props

- `data`: array; required; expression - 数据源
- `xField`: string; required - X 轴字段名
- `yField`: string; required - Y 轴字段名
- `colorField`: string - 颜色分组字段，用于多面积图
- `stack`: any; expression - 堆叠配置，true 开启堆叠面积图
- `title`: any; expression - 图表标题
- `height`: number; expression - 图表高度（px），默认 300
- `autoFit`: boolean; expression; default=true - 是否自适应容器宽度
- `legend`: any; expression - 图例配置
- `tooltip`: any; expression - 提示信息配置
- `label`: any; expression - 数据标签
- `axis`: any; expression - 坐标轴配置
- `style`: any; expression - 图形绘制属性
- `theme`: string; expression - 主题，"light" / "dark"
- `slider`: any; expression - 缩略轴

## Events

- `onReady`: 图表渲染完成的回调 Params: chart:Chart.

## Children

- type: `none`

