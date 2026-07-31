# 文件鉴权

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.FileAuth`
- kind: `file-auth`
- nodeType: `file-auth`
- category: `gateway-file`
- description: 文件权限鉴权

## Config Props

- `userCode`: array; default=[]; setter=typedValue, valueKinds=template|constant - [userCode1, userCode2, ...], // // 可以是单个用户:单个字符串，也可以是多个用户：字符串数组
- `fileId`: array; default=[]; setter=typedValue, valueKinds=template|constant - [fileId1, fileId2, ...], // 可以是单个文件:单个字符串，也可以是多个文件：字符串数组
- `autoDesc`: string; setter=typedValue, valueKinds=constant|template - 授权描述
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `file`: 文件; any
- `user`: 用户; object

### Outputs

- `result`: 结果; object
