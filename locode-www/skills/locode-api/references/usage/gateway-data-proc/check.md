# 数据校验 — Usage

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
- The bootstrap seed for platform default rules is
  `locode-background-apis/src/main/resources/db/bootstrap/referenceData.sql`. Use a custom rule id
  only when the current application or rule resources contain it.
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
