# JS 脚本

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.Script`
- kind: `script`
- nodeType: `script`
- category: `gateway-data-proc`
- description: 利用 Nashorn（Java 嵌入式 JavaScript 引擎）通过 JS 脚本进行处理

Before generating with this contract, read [Usage rules](skill://locode-api/references/usage/gateway-data-proc/script.md).

## Config Props

- `scriptType`: enum; default=js; enum=python | js; setter=enum - python | js
- `scriptText`: string; required; setter=code - js/python 脚本，必须包含 runOpt(var bizModel) 函数
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `input`: 输入; any

### Outputs

- `output`: 输出; any
