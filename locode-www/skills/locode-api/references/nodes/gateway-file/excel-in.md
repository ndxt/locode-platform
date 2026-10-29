# Excel 输入

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.ExcelIn`
- kind: `excel-in`
- nodeType: `excel-in`
- category: `gateway-file`
- description: 读取 Excel 文件

## Config Props

- `excelFile`: object; required; default={"__type__":"filePath","value":""}; setter=file, valueKinds=filePath|fileId|variable - excel文件
- `sheet`: string; required; default=0; setter=typedValue, valueKinds=constant|variable - sheetName （文字）或者 sheetIndex（数字）
- `beginRow`: number; default=0 - 开始行
- `endRow`: number; default=-1 - 结束行
- `headerInRow`: boolean; default=false - true | false 标题是否在行头
- `headerRow`: number; default=0; dependsOn={"field":"headerInRow","op":"truthy"} - 标题行 headerInRow = true
- `beginColumn`: number; default=0; dependsOn={"field":"headerInRow","op":"truthy"} - 开始列 headerInRow = true
- `endColumn`: number; default=-1; dependsOn={"field":"headerInRow","op":"truthy"} - 结束列 headerInRow = true
- `columnFieldMap`: object; default={}; setter=mapTable, valueKinds=constant|template; dependsOn={"field":"headerInRow","op":"falsy"} - 列字段映射
- `mergedCellUserUpper`: boolean; required; default=false - true | false true 合并单元格使用上一行的值， false 为null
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
