# CSV 读取

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.CsvRead`
- kind: `csv-read`
- nodeType: `csv-read`
- category: `gateway-file`
- description: 读取 CSV 文件

## Config Props

- `file`: object; required; default={"__type__":"filePath","value":""}; setter=file, valueKinds=filePath|fileId|variable - CSV 文件数据源
- `firstRowAsHeader`: boolean; default=true - true | false 是否第一行是标题行
- `header`: number; default=1; dependsOn={"field":"firstRowAsHeader","op":"truthy"} - column1,column2,column3 CSV 文件的列名，多个列用逗号分隔
- `charset`: enum; default=UTF-8; enum=UTF-8 | GBK | GB2312 | ISO-8859-1 | US-ASCII; setter=enum - UTF-8 | GBK | GB2312 CSV 文件编码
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

- `data`: 数据; array
