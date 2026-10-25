# Page ActionChain workflow

Read `skill://locode-flow/references/flow-schema.md` for locations/shape and `skill://locode-flow/references/flow-patterns.md` for the relevant query, submit, delete, detail, dialog or error-handling pattern. Read `skill://locode-flow/references/nodes/index.md`, then only the selected Action node contracts.

- Keep ActionChains as arrays, never graph-style nodes/edges. Put reusable user actions in `methods`, startup logic in `lifecycle.onMount` / `onLoad`, reactive logic in `watchers[].handler`, and datasource callbacks in `dataSources.*.onSuccess` / `onError` / `onFinally`.
- Every node type and config field, including nested ActionChains, must match its selected contract. Do not copy PageSchema arrays into a workflow-flow document.
- Use `callGateway` for a selected Gateway API; its static `gatewayFileId` is the actual API document's backend ID, not a guessed path or node ID. Use direct `fetch` when appropriate and the real endpoint is verified.
- Reuse Form validation and suitable UI confirmation where needed. Use `tryCatch`/`finally` for
  actual error handling or loading cleanup; not every simple native call needs extra wrapper nodes.
- Select condition/loop/batch/debounce/throttle/delay only when the behavior needs it.

For business workflow start/submit/approval, reuse existing native workflow capabilities. Prefer
a thin business save chain: when persistence requires a Gateway API, the existing
`create-flow`/`submit-flow` operators may participate in that necessary business save. The page
calls the business save, without a separate workflow wrapper for every operation. Do not rebuild
workflow assignment, progression or recovery as business nodes, or claim success-receipt replay
or cross-resource atomicity without a supported platform contract.

Read the current page/runtime's verified native workflow integration contract before binding an
action; Gateway node names are not PageSchema Action types. Direct page HTTP is not required by
native workflow reuse.

Honor a requested direct native call only through an actually available, authorized runtime entry.
A management REST endpoint guarded by `requireAdmin` is not an ordinary employee runtime entry;
admin/IDE success does not establish employee approval acceptance. If the required runtime entry
is unavailable, report that concrete platform gap instead of inventing an endpoint or substituting
admin access. A custom Gateway workflow API is appropriate when the requested business needs
that integration; it needs no special opt-in phrase or extra confirmation.

For a concrete shape, select one of `skill://locode-flow/references/examples/query-flow.json`, `skill://locode-flow/references/examples/submit-flow.json`, or `skill://locode-flow/references/examples/delete-flow.json`. Check the saved page's actual inputs, API references and result handling; exercise success and relevant failure behavior before reporting runtime acceptance.
