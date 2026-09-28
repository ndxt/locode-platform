# Redis 写入

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.RedisWrite`
- kind: `redis-write`
- nodeType: `redis-write`
- category: `gateway-data`
- description: 写入数据到 Redis

## Config Props

- `databaseId`: string; required; setter=commandEnum, command=locode.database.listBoundResourceOptions - REDIS 数据库资源ID
- `key`: string; required; default=; setter=typedValue, valueKinds=template|constant - 数据的key
- `expireTime`: number; default=0 - 数据有效期
- `expireTimeUnit`: enum; enum=S | M | H | D | N; setter=enum - 数据有效期单位，可选值：秒（S） | 分钟（M） | 小时（H） | 天（D） | 永不过期（N）
- `data`: object; default={"__type__":"variable","value":""}; setter=typedValue, valueKinds=variable|template|variable-template - 写入的数据
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `data`: 数据; object

### Outputs

- `result`: 写入结果; object
