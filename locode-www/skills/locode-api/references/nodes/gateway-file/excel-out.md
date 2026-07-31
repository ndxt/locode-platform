# Excel 输出

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.ExcelOut`
- kind: `excel-out`
- nodeType: `excel-out`
- category: `gateway-file`
- description: 写入 Excel 文件

## Config Props

- `data`: object; required; default={"**type**":"variable","value":""}; setter=typedValue, valueKinds=variable|template|variable-template - 数据集名.变量名
- `optType`: enum; default=blank; enum=blank | append | template | jxls; setter=enum - 导出方式
- `fileName`: string; required; setter=typedValue, valueKinds=constant|template; dependsOn={"field":"optType","op":"ne","value":"append"} - excel文件名
- `templateFile`: object; required; default={"**type**":"fileId","value":""}; setter=file, valueKinds=filePath|fileId|variable; dependsOn={"any":[{"field":"optType","value":"template"},{"field":"optType","value":"jxls"}]} - 模版文件
- `excelFile`: object; required; default={"**type**":"fileId","value":""}; setter=file, valueKinds=filePath|fileId|variable; dependsOn={"field":"optType","value":"append"} - 现有excel文件
- `mergeCellColumnRange`: string; dependsOn={"field":"optType","op":"ne","value":"append"} - 合并单元格列范围 2,3, AA-AC 支持枚举和范围设置， 0 和 空表示没有合并的列
- `sheetName`: string; required; default=Sheet1; setter=typedValue, valueKinds=constant|variable; dependsOn={"any":[{"field":"optType","value":"template"},{"field":"optType","value":"append"}]} - sheetName （文字）或者 sheetIndex（数字）
- `asTemplate`: boolean; default=false; dependsOn={"field":"optType","value":"append"} - 是否作为模版
- `beginRow`: number; default=0; dependsOn={"any":[{"field":"optType","value":"template"},{"field":"asTemplate","op":"truthy"}]} - 开始行
- `columnFieldMap`: object; default={}; setter=mapTable, valueKinds=constant|template; dependsOn={"field":"headerInRow","op":"ne","value":"jxls"} - 列字段映射
- `toPdf`: boolean; default=false - true | false 文件是否转换为pdf
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `data`: 数据; array

### Outputs

- `file`: 文件; any

## Download Usage

- `excel-out` writes a `FileDataSet`; to download it from a Gateway API, connect
  `excel-out.file -> end.result` and set `end.config.resultType` to `file`.
- For normal business exports use `optType: "blank"` and a plain object `columnFieldMap` whose keys
  are Excel headers and values are upstream camelCase fields.
- Backend output is `.xlsx`; do not force `.xls` in generated file names.
