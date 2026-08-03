# 文件合并

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.FileMerge`
- kind: `file-merge`
- nodeType: `file-merge`
- category: `gateway-file`
- description: 合并多个文件

## Config Props

- `file`: object; default={"**type**":"variable","value":""}; setter=variable - 文件数据源，可以是一个文件，也可以是多个文件
- `fileType`: string; default=pdf - 文件类型，pdf、txt、jpeg 等 String 目前支持 pdf
- `fileName`: string; setter=typedValue, valueKinds=constant|template - 合并后的文件名 String
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `files`: 文件列表; array

### Outputs

- `file`: 合并后的文件; any
