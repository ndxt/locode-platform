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
- `checkRules`: array; default=[]; setter=objectList, valueKinds=constant|template|variable - 校验规则列表；每项可用 `checkField`+`ruleId`+`params` 引用平台规则，或用 `ruleKey`+`ruleName`+`ruleFormula`+`faultMessage`+`params` 完整定义运行时规则（两种形式互斥，同一项不可混用）
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `input`: 输入; array

### Outputs

- `output`: 输出; array

## Check Rule Rows

Each row is one of two mutually exclusive forms — never mix them in the same row.

**Form A — platform rule reference** (`checkField` + `ruleId`):

- `checkField`: required string. Field/expression to validate on each target row, for example `stockNum`.
- `ruleId`: required string. Existing data check rule id.
- `params`: optional object. Rule parameters such as `{ "param1": 0 }`; use `f:<fieldExpression>` only when a rule parameter should read another field from the same row.

**Form B — complete runtime rule** (`ruleFormula` + optional metadata, no `ruleId`):

- `ruleFormula`: required string. A restricted `VariableFormula` expression evaluated against each row; `checkValue` refers to `checkField`'s value. Example: `checkValue >= 0`.
- `checkField`: required string. The target field/expression the formula validates.
- `ruleKey`: optional string. Stable key identifying this runtime rule.
- `ruleName`: optional string. Human-readable rule name.
- `faultMessage`: optional string. Safe message written when the rule fails; must not embed the concrete field value.
- `params`: optional object. Bound into the formula as named variables.

Runtime rules let a flow validate without registering platform rules. Use Form A for reusable
platform rules, Form B for flow-local one-off checks.

- Do not use `fieldName`, `ruleParams`, or `ruleParameters`; backend `CheckRuleOperation` reads
  `checkField` and `params`.

## Backend Behavior

- Rule ids are loaded from backend `F_DATA_CHECK_RULE` through `DataCheckRuleManager`; they are not a
  hard-coded Java enum.
- Platform rules are tenant-scoped at the SQL layer (`listRulesByIdsForExecution(ruleIds, topUnit)`):
  a tenant may execute its own rules and `system` public rules; it cannot read other tenants' rule
  formulas or params.
- The platform default rules come from `document/initData.sql`. Custom rule ids are allowed only
  when the current application/rule resources really contain that rule.
- Rules execute in a single pass over the data: each rule is evaluated once per row, simultaneously
  producing per-rule error details and applying any `appendResult`/`appendMsg` tags. A row that
  violates rule 1 but passes rules 2/3 is reported only for rule 1.
- A failed check is not an execution error. Backend `CheckRuleOperation` writes failed rows to the
  current node dataset, then returns a success response with the failed-row count.
- Error messages are sanitized (`safeErrorMessage` + `replaceConcreteValue`) so failed-row messages
  never carry the concrete field value or sensitive params.
- `meta.exitWhenError: true` does not stop a flow only because this node found failed rows. To block
  writes, add a branch on this node's failed-row dataset and route failures to an `end` node with
  `resultType: "error"`, or make a later execution node return/throw an actual error.

## Default Rule IDs

Use only these built-ins unless a custom rule id is confirmed from the current application:

- `between`: formula `checkValue >= param1 and checkValue <= param2`; params `param1`, `param2`.
- `email`: email format; no params.
- `idCard`: ID card format; no params.
- `isInDictionary`: formula `inDictionary(checkValue, param1)`; param `param1`.
- `length`: formula `strlen(checkValue) > param1 and strlen(checkValue) < param2`; params `param1`, `param2`.
- `match`: formula `match(param1, checkValue)`; param `param1`.
- `max`: formula `checkValue <= param1`; param `param1`.
- `min`: formula `checkValue >= param1`; param `param1`.
- `mobile`: phone/mobile format; no params.
- `regexMatch`: formula `regexMatch(param1, checkValue)`; param `param1`.
- `telephone`: mobile-phone format; no params.

Do not invent unconfirmed ids such as `ge`, `required`, or `notBlank`. For inventory validation,
use `min` with `param1` bound to the requested outbound quantity:

```json
{
  "checkField": "stockNum",
  "ruleId": "min",
  "params": {
    "param1": {
      "__type__": "variable",
      "value": "__request_body.outNum"
    }
  }
}
```
