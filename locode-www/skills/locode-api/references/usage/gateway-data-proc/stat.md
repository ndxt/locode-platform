# 分组统计 — Usage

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
