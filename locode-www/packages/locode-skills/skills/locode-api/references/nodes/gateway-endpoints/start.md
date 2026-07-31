# 开始

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.Start`
- kind: `start`
- nodeType: `start`
- category: `gateway-endpoints`
- description: API 入口节点，接收请求参数
- maxInstances: 1

## Config Props

- `httpMethod`: string; default=GET; setter=text - HTTP 方法镜像，以接口级 taskType 为准
- `path`: string; default=/; setter=text - 路由镜像，以接口级 routeUrl 为准
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- none

### Outputs

- `request`: 请求参数; object
