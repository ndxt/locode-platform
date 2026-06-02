# JS 脚本

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.Script`
- kind: `script`
- nodeType: `script`
- category: `gateway-data-proc`
- description: 利用 Java 嵌入式脚本引擎（JS 运行时为 GraalJS）通过脚本进行处理

## Config Props

- `scriptType`: enum; default=js; enum=python | js; setter=enum - python | js
- `scriptText`: string; required; setter=textarea - js/python 脚本，必须包含 runOpt(var bizModel) 函数
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。

## Ports

### Inputs

- `input`: 输入; any

### Outputs

- `output`: 输出; any

## Hard Rules

- Generate `config.scriptText`; do not generate legacy `config.code`.
- Do not generate `config.variableName`. The backend stores a non-null script return value under
  the script node id, not under a separate variable name.
- `scriptText` must define `runOpt(bizModel)`. Backend compiles the text and calls exactly
  `runOpt` with the current `BizModel`.
- Return the data that downstream nodes or the end node should use. If `runOpt` returns `null` or
  `scriptText` is blank, backend returns success count `0` and does not store useful node data.
- Access request/body data through `bizModel.getDataSet("__request_params")`,
  `bizModel.getDataSet("__request_body")`, or upstream node ids such as
  `bizModel.getDataSet("node_query")`.
- When reading a `sql-query` result dataset, returned SQL column labels have already been converted
  from `snake_case` to camelCase. For example, `SELECT stock_num ...` is read as
  `stock.get("stockNum")`; do not use `stock.get("stock_num")`.
- In an end node, return the script node id, for example
  `{ "__type__": "variable", "value": "node_script" }`; do not return a deleted legacy
  `variableName`.

## Minimal Config

```json
{
  "scriptType": "js",
  "scriptText": "function runOpt(bizModel) {\n  var body = bizModel.getDataSet(\"__request_body\");\n  return body;\n}"
}
```
