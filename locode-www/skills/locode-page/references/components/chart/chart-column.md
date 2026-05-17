# Chart.Column

Source: `packages/schema/contracts/page`

- category: `chart`
- runtimeType: `Chart.Column`
- usageScenario: 展示各类别之间的数据对比，适用于月度销售额、部门人数、品类排行等场景

## Props

- `data`: array; required; expression - 数据源，数组对象，每项包含 xField 和 yField 对应的字段
- `xField`: string; required - X 轴分类字段名
- `yField`: string; required - Y 轴数值字段名
- `colorField`: string - 颜色分组字段，用于分组/堆叠柱状图
- `title`: any; expression - 图表标题
- `height`: number; expression - 图表高度（px），默认 300
- `autoFit`: boolean; expression; default=true - 是否自适应容器宽度
- `stack`: any; expression - 堆叠配置，true 开启堆叠
- `group`: any; expression - 分组配置，true 开启分组
- `legend`: any; expression - 图例配置
- `tooltip`: any; expression - 提示信息配置
- `label`: any; expression - 柱子上的数据标签
- `axis`: any; expression - 坐标轴配置
- `style`: any; expression - 柱子绘制属性
- `theme`: string; expression - 主题，"light" / "dark"

## Events

- `onReady`: 图表渲染完成的回调 Params: chart:Chart.

## Children

- type: `none`

