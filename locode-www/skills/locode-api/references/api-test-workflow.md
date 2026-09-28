# API test cases

Use `test_read_api_test_context` for the current draft identity, method, path, request root and
existing cases. Use the advertised `test_save_api_test_cases` schema; it is the parameter authority.
Every case needs `name` and `content.kind`. Do not invent `request`, `input`, `expect`, `url`, or
stringified `content` wrappers. Invalid fields/steps/assertions are rejected, not silently omitted.

For a graph check, save `{ "name": "Graph", "content": { "kind": "api-static", "checks": ["graph", "ports"] } }`.
For an actual request, use `kind: "api"`, `executionMode: "remoteDebug"` and the exact target
method/path. A minimal read case is:

```json
{
  "name": "Read contract",
  "content": {
    "kind": "api",
    "executionMode": "remoteDebug",
    "method": "GET",
    "path": "/actual-path-from-context",
    "query": {},
    "assertions": [
      { "target": "status", "operator": "equals", "expected": 200 },
      { "target": "$.code", "operator": "equals", "expected": 0 }
    ]
  }
}
```

Replace the path/parameters using evidence and add response-shape and business assertions.
GET uses query; object-body APIs take a raw JSON object, never JSON text. `expected` is an object
with `status`, `response` and/or `template`; assertions use `target`, `operator`, and `expected`
(only `exists`/`notExists` may omit the expected value).

Each setup or cleanup step requires `method` and `path`, with its own assertions. `capture` maps
variable names to response paths, for example `{"createdId":"$.data.id"}`. Later test steps use
`"{{createdId}}"` to retain the captured value's type; this test-runner syntax is not a Gateway
node expression. Never invent IDs for cleanup. Successful mutation cases require isolated
`AI_TEST` data and `cleanupSteps`.
Negative cases assert the actual expected error status or non-zero business code; do not turn
failed writes into success assertions. Do not run mutations without task authorization.

Saving replaces AI cases of the submitted kind by default and preserves manual/preset cases.
Read back the saved draft and case IDs before running it; after an uncertain write, read first.
Sandbox results establish only simulated behavior. Static validation, saved cases, and tool success
do not establish live execution, side-effect correctness, cleanup, or published permissions.
Keep these separate in the task ledger, with version and actual run evidence.

For direct `gateway_run` probes, POST/PUT/PATCH read the selected draft/formal canonical request
contract before execution. `requestValidation` defaults to `contract`: declared root type or
required-body mismatches stop before sending. Set `requestValidation: "negative-test"` only when
the invalid payload is intentional; the failure diagnostic stays visible and execution permission
still applies. Saved error cases select this probe policy from their explicit error assertions.
Check `executionAttempted` and `failurePhase`; a contract-read or local validation failure cannot
prove backend rejection. A transport failure after an execution attempt requires readback before
any mutation retry. `not-declared` means no usable root type, not contract conformance; nested field,
business, side-effect and authorization checks still require their own evidence.
