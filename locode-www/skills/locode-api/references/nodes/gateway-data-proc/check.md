# 数据校验

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.Check`
- kind: `check`
- nodeType: `check`
- category: `gateway-data-proc`
- description: 对数据集中的数据按照规则进行校验，返回校验不通过的数据和错误信息

## Config Props

- `targetData`: object; required; expression; default={"**type**":"leftValue","value":""}; setter=leftValue - 待校验的数据
- `appendResult`: boolean; default=false - 是否在源数据中追加校验结果
- `resultFieldName`: string; default=\_\_check_rule_result; dependsOn={"field":"appendResult","op":"truthy"} - 校验结果属性标签 boolean 值
- `appendMsg`: boolean; default=false - 是否在源数据中追加校验结果描述
- `msgFieldName`: string; default=\_\_check_rule_result_msg; dependsOn={"field":"appendMsg","op":"truthy"} - 校验结果描述属性标签
- `ruleRefTableMate`: array; default=[]; setter=commandEnum, command=locode.database.listMetadataTableOptions - 表 ID，可以是多个
- `checkRules`: array; default=[]; setter=objectList, valueKinds=constant|template|variable - 校验规则列表；每项使用 `checkField`、`ruleId`、`params`
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。

## Ports

### Inputs

- `input`: 输入; array

### Outputs

- `output`: 输出; array

## Check Rule Rows

- `checkField`: required string. Field/expression to validate on each target row, for example `stockNum`.
- `ruleId`: required string. Existing data check rule id.
- `params`: optional object. Rule parameters such as `{ "param1": 0 }`; use `f:<fieldExpression>` only when a rule parameter should read another field from the same row.
- Do not use `fieldName`, `ruleParams`, or `ruleParameters`; backend `CheckRuleOperation` reads `checkField` and `params`.
