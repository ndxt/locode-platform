# 文件检查

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.FileCheck`
- kind: `file-check`
- nodeType: `file-check`
- category: `gateway-file`
- description: 检查文件

## Config Props

- `file`: object; required; default={"__type__":"filePath","value":""}; setter=file, valueKinds=filePath|fileId|variable - 文件数据源
- `checkType`: enum; enum=fileSize | xmlSchema | imageSize | txtTemplate | readability; setter=enum - 检查类型：fileSize(文件大小) | xmlSchema(XML Schema) | imageSize(图片尺寸) |txtTemplate（Txt文件模版) | readability（文件可读性）
- `ruleExpr`: string; dependsOn={"field":"checkType","op":"in","values":["fileSize","imageSize"]} - 规则表达式，用于 fileSize (变量fileSize) 和 imageSize （变量 width、height、dpi ）
- `schemaFile`: object; default={"__type__":"filePath","value":""}; setter=file, valueKinds=filePath|fileId|variable; dependsOn={"field":"checkType","value":"xmlSchema"} - Schema 文件ID，用于 xmlSchema
- `templateFile`: object; default={"__type__":"filePath","value":""}; setter=file, valueKinds=filePath|fileId|variable; dependsOn={"field":"checkType","value":"txtTemplate"} - Txt Template 文件，用于 txtTemplate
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

- `result`: 结果; object
