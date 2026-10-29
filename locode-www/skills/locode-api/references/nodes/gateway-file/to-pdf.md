# 转 PDF

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.ToPdf`
- kind: `to-pdf`
- nodeType: `to-pdf`
- category: `gateway-file`
- description: 转换为 PDF 文件

## Config Props

- `file`: object; required; default={"__type__":"filePath","value":""}; setter=file, valueKinds=filePath|fileId|variable - 文件数据源，支持 doc、docx、xls、xlsx、ofd、pdf 等格式，可以是一个或多个文件
- `fileType`: string; default=docx - 文件类型，如 doc、docx、xls、xlsx，当文件名没有扩展名时使用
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

- `pdf`: PDF; any
