# 日志写入

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.LogWrite`
- kind: `log-write`
- nodeType: `log-write`
- category: `gateway-system`
- description: 写入日志

## Config Props

- `logType`: enum; default=normal; enum=compare | normal; setter=enum - 日志类型：compare(差异比较) | normal(普通日志)，默认normal
- `logLevel`: enum; default=0; enum=0 | 1 | 2 | 3; setter=enum - 日志级别：0(信息) | 1(错误) | 2(警告) | 3(调试) | 4(同机构可见) | 5(仅自己可见)，默认0
- `optTag`: string; setter=typedValue, valueKinds=template|constant - 业务标签，业务对象的关键字，不能为空
- `optMethod`: string; setter=typedValue, valueKinds=constant|template - 操作方法，默认使用当前apiId
- `optContent`: string; setter=typedValue, valueKinds=template|constant - 日志内容描述 不能为空
- `unitCode`: string; setter=typedValue, valueKinds=template|constant - 日志归宿部门
- `newValue`: string; setter=typedValue, valueKinds=template|constant - 新值（更新后的值）
- `oldValue`: string; setter=typedValue, valueKinds=template|constant - 旧值（更新前的值）
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `log`: 日志; object

### Outputs

- `result`: 结果; object
