# Page ActionChain workflow

Read `skill://locode-flow/references/flow-schema.md` for locations/shape and `skill://locode-flow/references/flow-patterns.md` for the relevant query, submit, delete, detail, dialog or error-handling pattern. Read `skill://locode-flow/references/nodes/index.md`, then only the selected Action node contracts.

- Keep ActionChains as arrays, never graph-style nodes/edges. Put reusable user actions in `methods`, startup logic in `lifecycle.onMount` / `onLoad`, reactive logic in `watchers[].handler`, and datasource callbacks in `dataSources.*.onSuccess` / `onError` / `onFinally`.
- Every node type and config field, including nested ActionChains, must match its selected contract. Do not copy PageSchema arrays into a workflow-flow document.
- Use `callGateway` for backend calls; use direct `fetch` only when requested. Static `callGateway.gatewayFileId` uses the actual API document's 12-character lowercase hex ID, not a guessed path or node ID.
- Validate Form input before submitting. Confirm destructive actions. Wrap submit/delete/multi-step async work in `tryCatch`, with loading cleanup in `finally`.
- Select condition/loop/batch/debounce/throttle/delay only when the behavior needs it.

For a concrete shape, select one of `skill://locode-flow/references/examples/query-flow.json`, `skill://locode-flow/references/examples/submit-flow.json`, or `skill://locode-flow/references/examples/delete-flow.json`. Check the saved page's actual inputs, API references and result handling; exercise success and relevant failure behavior before reporting runtime acceptance.
