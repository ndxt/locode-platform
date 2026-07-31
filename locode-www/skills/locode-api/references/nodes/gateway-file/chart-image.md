# 图表图片

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.ChartImage`
- kind: `chart-image`
- nodeType: `chart-image`
- category: `gateway-file`
- description: 生成图表图片

## Config Props

- `data`: object; default={"**type**":"variable","value":""}; setter=variable - 变量， 数据集就用这个
- `title`: string; default= - 图表标题 String
- `chartType`: enum; default=bar; enum=bar | pie | line; setter=enum - 图表类型：柱状图 bar, 饼状图 pie, 折线图 line
- `width`: number; default=400; setter=typedValue, valueKinds=constant|template - 图片宽度 int 默认400
- `height`: number; default=300; setter=typedValue, valueKinds=constant|template - 图片高度 int 默认300
- `style`: object; default={}; setter=json - { 图表样式 JSONObject , 这部分比较复杂， }
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `data`: 数据; array

### Outputs

- `image`: 图片; any
