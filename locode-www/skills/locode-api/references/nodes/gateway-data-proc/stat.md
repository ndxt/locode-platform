# 分组统计

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.Stat`
- kind: `stat`
- nodeType: `stat`
- category: `gateway-data-proc`
- description: 对列表数据集进行分组统计，类似 SQL 的 GROUP BY

## Config Props

- `data`: object; default={"**type**":"variable","value":""}; setter=typedValue, valueKinds=variable|template - 数据集名.变量名
- `groupBy`: array; default=[]; setter=stringList - fieldName，fieldName2，fieldName3
- `calcFields`: array; default=[]; setter=objectList - calcFields 列表
- `profile`: boolean; default=false - 显式启用字段质量剖析；启用时 calcFields 可省略
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `input`: 输入; array

### Outputs

- `output`: 统计结果; array

## Profile

未配置 `profile`（或为 false）时走普通分组统计：按 `groupBy` 分组，对 `calcFields` 做
count/sum/min/max/mean 等聚合。

`profile: true` 显式启用字段质量剖析，此时 `calcFields` 可省略，改为逐字段输出 null 计数、
blank 计数、distinct 数、长度统计、采样值、分位数等剖析指标。剖析是**有界**的，默认上限：

- `maxRows`：最多剖析 100000 行（上限 1000000）
- `maxFields`：最多剖析 100 个字段（上限 1000），超出按原顺序截断
- `sampleSize`：每字段最多采样 20 个值（上限 1000）
- `maxDistinct`：每字段最多 10000 个不同值（上限 1000000）

后端 `profile` 还接受配置对象以覆盖上述上限，例如
`{ "profile": { "maxFields": 200, "maxRows": 50000 } }`（编辑器默认按 boolean 录入，需要精细
上限时用 JSON 写入）。剖析结果记录 `algorithmVersion: "stat-profile-v1"`，并在超出采样、distinct
或行上限时标记 `truncated`、不扩张内存。
