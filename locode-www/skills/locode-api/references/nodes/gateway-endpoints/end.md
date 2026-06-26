# 返回结果

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.End`
- kind: `end`
- nodeType: `end`
- category: `gateway-endpoints`
- description: API 出口节点，返回执行结果

## Config Props

- `resultType`: enum; default=model; enum=state | data | file | raw | error | dump | model; setter=enum - 返回类型：model|state|data|raw|file|error|dump，默认model
- `returnData`: object; default={"**type**":"variable","value":""}; setter=typedValue, valueKinds=constant|template|variable|variable-template - 返回数据或数据集引用，resultType 为 data/raw/file/error 时常用
- `resultOptions`: string; default= - 兼容旧字段，等同 resultType
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。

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
