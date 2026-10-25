# 调用模块

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.CallModule`
- kind: `call-module`
- nodeType: `call-module`
- category: `gateway-http`
- description: 调用指定子 API 并返回结果数据集

## Config Props

- `optApiId`: string; required; default= - 子 API 的 ID
- `requestParams`: object; default={}; setter=typedValue, valueKinds=constant|template|variable|variable-template|json-string|json-string-template - 传给子 API 的请求参数对象；子 API 从 `__module_params` 读取
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `input`: 执行输入; any - 确定执行先后；子 API 与业务参数从 config.optApiId 和 config.requestParams 读取

### Outputs

- `result`: 返回结果; any
