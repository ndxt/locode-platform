# 对象读取

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.ObjRead`
- kind: `obj-read`
- nodeType: `obj-read`
- category: `gateway-file`
- description: 读取序列化对象

## Config Props

- `file`: object; required; default={"__type__":"filePath","value":""}; setter=file, valueKinds=filePath|fileId|variable - 文件数据源，支持 JSON 和 XML 格式
- `fileType`: enum; default=json; enum=json | xml; setter=enum - 文件类型，json 或 xml，默认为 json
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

- `object`: 对象; object
