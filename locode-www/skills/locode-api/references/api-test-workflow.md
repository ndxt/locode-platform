# API test cases

Saved Test Center cases are optional and are created or executed only for requested saved-case
work, reusing existing authorization. For direct API validation, use the `gateway_run` guidance
below without creating cases. Preserve agreed or registered checks and failed/unknown results;
unavailable Test Center work does not block unrelated development or establish acceptance.

For coverage and the bounded repair/rerun loop, read
`skill://locode/references/saved-test-workflow.md`; the API-specific input and result contract follows.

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
`status` is the actual HTTP status, not a business code. JSON paths address the original response:
use `$.code` only when the API actually returns that field; a plain object/array/empty response is
not wrapped for assertions. Saving adds a missing status assertion only and does not infer output
fields from the API name. HTTP status alone is not business acceptance.
GET uses query; object-body APIs take a raw JSON object, never JSON text. `expected` is an object
with `status`, `response` and/or `template`; assertions use `target`, `operator`, and `expected`
(only `exists`/`notExists` may omit the expected value).

Each setup or cleanup step requires `method` and `path`, with its own assertions. `capture` maps
variable names to response paths, for example `{"createdId":"$.data.id"}`. Later test steps use
`"{{createdId}}"` to retain the captured value's type; this test-runner syntax is not a Gateway
node expression. In real Debug execution, `step.fileId` selects the API; omitting it reuses the
current target. `path` is a required request label, not routing to another API. For cross-API cleanup,
use the confirmed existing cleanup API's `fileId` and actual `method`, with captured test IDs.
Never invent a delete path or create a new API solely to clean up a test. If no authorized cleanup
capability is available, report that limitation; do not claim cleanup succeeded. Successful mutation
cases require isolated `AI_TEST` data and `cleanupSteps`.
Negative cases assert the actual expected error status or non-zero business code. Matching HTTP
or business rejection can pass the negative test; wrong errors, missing codes, protocol failures
and transport failures cannot. Do not turn failed writes into success assertions. Do not run
mutations without task authorization.

Saving replaces AI cases of the submitted kind by default and preserves manual/preset cases.
Read back the saved draft and case IDs before running it; after an uncertain write, read first.
Sandbox results establish only simulated behavior. Static validation, saved cases, and tool success
do not establish live execution, side-effect correctness, cleanup, or published permissions.
Keep these separate in the task ledger, with version and actual run evidence.

For direct `gateway_run` probes, read the selected draft/formal canonical request contract.
Use `mode: "draft"` for a draft and `published` only for an already published API;
draft execution can write real data and requires development permission. Draft success does not
prove published runtime access. Send body as its raw JSON value and inspect status/error/businessCode.
A scalar/missing-field failure calls for checking submitted body type and contract first; a failed
probe alone cannot establish that draft mode omits body or session context.
For POST/PUT/PATCH, `requestValidation` defaults to `contract`: declared root type or
required-body mismatches stop before sending. Set `requestValidation: "negative-test"` only when
the invalid payload is intentional; the failure diagnostic stays visible and execution permission
still applies. Saved error cases select this probe policy from their explicit error assertions.
Check `executionAttempted` and `failurePhase`; a contract-read or local validation failure cannot
prove backend rejection. `status: null` means no execution HTTP response; `businessCode` and
`failureKind` are separate. The direct probe remains an error even if a saved negative test would
accept that response. A transport failure after an execution attempt requires readback before
any mutation retry. `not-declared` means no usable root type, not contract conformance; nested field,
business, side-effect and authorization checks still require their own evidence.
