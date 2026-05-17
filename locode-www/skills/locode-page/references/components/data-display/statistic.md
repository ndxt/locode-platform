# Statistic

Source: `packages/schema/contracts/page`

- category: `data-display`
- runtimeType: `antd.Statistic`
- usageScenario: 展示KPI数值、汇总指标、数字看板（如会议数、完成率）

## Props

- `decimalSeparator`: string; expression; default=. - 设置小数点
- `formatter`: function - 自定义数值展示
- `groupSeparator`: string; expression; default=, - 设置千分位标识符
- `loading`: boolean; expression; default=false - 数值是否加载中
- `precision`: number; expression - 数值精度
- `prefix`: SchemaNode - 设置数值的前缀
- `suffix`: SchemaNode - 设置数值的后缀
- `title`: SchemaNode - 数值的标题
- `value`: any; expression - 数值内容
- `valueStyle`: object; expression - 设置数值的样式

## Events

- none

## Children

- type: `none`

