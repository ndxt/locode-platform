# Script Node

Use this only when built-in Gateway nodes cannot express the transformation. Prefer metadata,
SQL, and data-processing nodes for ordinary CRUD, filtering, mapping, and sorting.

## Backend Behavior

- Backend reads `scriptType` with default `js`.
- Backend reads `scriptText`; if it is blank, execution returns success count `0` and stores no
  useful data.
- Backend compiles `scriptText` and calls `runOpt(bizModel)`.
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
- Make `runOpt` return the exact value downstream nodes need. Downstream/end references should use
  the script node id, not an invented variable name.
- Prefer `scriptType: "js"`. Use `python` only when the runtime environment is known to include the
  Python/Jython dependency.

## Anti-Patterns

- Do not write `{ "code": "return 1;", "variableName": "result" }`.
- Do not write script text that only contains statements such as `return 1;`; backend calls
  `runOpt`, so the function must exist.
- Do not reference frontend preview globals such as `request.body`; backend script receives
  `bizModel`, not the preview sandbox arguments.
