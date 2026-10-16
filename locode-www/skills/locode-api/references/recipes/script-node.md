# Script Node

Read this recipe and select Script only when the developer explicitly requests using or editing
it. New graph logic otherwise uses native metadata CRUD, SQL, mapping and data-processing nodes.
If those cannot express the requirement, explain that capability gap first; do not silently fall
back to Script. Preserve an existing Script during unrelated edits unless its refactor is requested.

## Backend Behavior

- Backend reads `scriptType` with default `js`.
- Backend reads `scriptText`; if it is blank, execution returns success count `0` and stores no
  useful data.
- Backend compiles `scriptText` with the configured Java script runtime and calls
  `runOpt(bizModel)`. JS scripts run through GraalJS when the backend has the GraalJS dependency.
- If `runOpt` returns a non-null value, backend stores that value as the script node dataset under
  the node id.

## Minimal Config

```json
{
  "scriptType": "js",
  "scriptText": "function runOpt(bizModel) {\n  var params = bizModel.getDataSet(\"__request_params\");\n  return { id: params == null ? null : params.get(\"id\") };\n}"
}
```

## Rules

- Always generate `scriptText`, never `code`.
- Always include a `runOpt(bizModel)` function in `scriptText`.
- Do not generate `variableName`; it is a legacy preview field, not a backend call param.
- Use `bizModel.getDataSet("__request_body")` for POST/PUT body data and
  `bizModel.getDataSet("__request_params")` for GET/DELETE query params.
- Use `bizModel.getDataSet("<upstreamNodeId>")` to read data produced by previous nodes.
- Current login data comes from backend session roots, not from request body:
  `bizModel.getDataSet("__session_user")` is a Java `UserInfo` bean, and the current user's
  display name is `UserInfo.userName` / `getUserName()`. When a script needs an operator/creator
  name, use a helper that supports Java bean getters such as `getUserName()`. Do not rely only on
  `sessionUser.userName` or let the frontend provide the operator name.
- If the upstream node is `sql-query`, the dataset is a Fastjson/Java object or array. Normal
  Gateway expressions use converted camelCase such as `node_sql.stockNum`, but JS helpers that read
  row objects should tolerate converted and raw aliases such as `stockNum`, `stock_num`, and
  `STOCK_NUM`.
- Make `runOpt` return the exact value downstream nodes need. Downstream/end references should use
  the script node id, not an invented variable name.
- Prefer `scriptType: "js"`. Use `python` only when the runtime environment is known to include the
  Python/Jython dependency.

## Input types and behavioral verification

- Match the confirmed request contract before coercion. A `number`/`integer` field must reject
  numeric strings, booleans and arbitrary objects; `Number(value)` or `parseFloat(value)` is
  conversion, not a type check. Accept finite JS numbers, or verified native Java Number values
  through the configured engine's actual type binding; require an integer for `integer`.
  Do not treat an object with a numeric `valueOf`/string representation as a native number.
- Distinguish a JS Array from a verified native Java List/JSONArray. Java Maps/JSONObjects can
  also expose `get`/`size`, and a JSON object can contain `length` and indexed keys. None of
  those members alone proves an array. Use `Array.isArray` for JS arrays and the actual native
  type binding for lists; do not use class-name substring matching or accept arbitrary
  array-like objects. If the engine/type binding is unknown, record that limitation rather
  than inventing a permissive test.
- Missing required data, invalid types, ranges or counts need an explicit rejection path with
  useful field/context information. Verify that the selected script/API error policy propagates
  that rejection; a returned failed-row object or caught exception is not automatically an
  API error. Optional defaults apply only under the contract's confirmed missing/null rules.
- Follow the confirmed arithmetic/rounding order. Rounding intermediate values can change
  results when inputs have more decimal places than displayed amounts; document unresolved
  precision/order decisions instead of inferring them from a sample.
- Check normal results and representative missing/invalid inputs against the same confirmed
  requirements, including types, bounds and declared-only response fields. Metadata, example
  output and structural validation do not prove the script enforces those rules. An execution
  error alone is not proof of intentional validation; distinguish explicit business rejection
  from a missing function, unsupported Java interoperation or incidental runtime error.
  Use [semantic-acceptance.md](../semantic-acceptance.md) for authorized runtime verification;
  browser/mock observations remain separate from native acceptance.

## Anti-Patterns

- Do not write `{ "code": "return 1;", "variableName": "result" }`.
- Do not write script text that only contains statements such as `return 1;`; backend calls
  `runOpt`, so the function must exist.
- Do not reference frontend preview globals such as `request.body`; backend script receives
  `bizModel`, not the preview sandbox arguments.
- Do not write current-user scripts that only do
  `bizModel.getDataSet("__session_user").userName`; backend may expose the session object as a
  Java bean, so generated code must support `getUserName()`.
