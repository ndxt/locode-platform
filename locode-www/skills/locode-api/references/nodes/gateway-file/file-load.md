# 文件加载

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.FileLoad`
- kind: `file-load`
- nodeType: `file-load`
- category: `gateway-file`
- description: 加载文件内容

## Config Props

- `fileId`: array; default=[]; setter=typedValue, valueKinds=template|constant - [fileId1, fileId2, ...], // 可以是单个文件:单个字符串，也可以是多个文件：字符串数组
- `isPreview`: boolean; default=false - true | false, 是否是获取预览文件， 默认值为false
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

### Outputs

- `content`: 内容; any
