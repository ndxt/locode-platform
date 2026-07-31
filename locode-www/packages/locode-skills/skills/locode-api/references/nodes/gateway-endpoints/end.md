# 返回结果

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.End`
- kind: `end`
- nodeType: `end`
- category: `gateway-endpoints`
- description: API 出口节点，返回执行结果

## Config Props

- `resultType`: enum; default=model; enum=state | data | file | raw | error | dump | model; setter=enum - 返回类型：状态对象=返回执行状态包装对象；数据结果=返回“返回数据”字段指定的数据；文件结果=返回文件下载/输出结果；原始数据=不做标准包装，按原始值返回；错误结果=按错误响应返回指定内容；调试转储=返回流程调试上下文；模型结果=返回全部流程模型数据。
- `returnData`: object; default={"**type**":"variable","value":""}; setter=typedValue, valueKinds=constant|template|variable|variable-template - 返回数据或数据集引用，resultType 为 data/raw/file/error 时常用
- `resultOptions`: string; default= - 兼容旧字段，等同 resultType
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `result`: 返回值; any

### Outputs

- none

## File Return

- For generated file downloads set `config.resultType` to `file`.
- `config.returnData` must be a variable reference to the file-producing node id only, for example
  `{ "__type__": "variable", "value": "node_excel" }`.
- Do not write `node_excel.file`; the edge handle carries the file value, while `returnData` points
  at the backend dataset variable name.
