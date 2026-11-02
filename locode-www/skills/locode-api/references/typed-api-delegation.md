# Typed HTTP API delegation

Use the available `mcp__locode_api__delegate` route for a suitable HTTP API (GET, POST, PUT or DELETE),
or this reference when already running as its bound API writer. Non-HTTP `S`/`T`/`M` APIs use
[ordinary authoring](api-authoring-workflow.md) with their native metadata; do not invent an HTTP
method for them. Delegation is optional; it does not expand the user's authorized targets or native
write scope.

## Parent

Supply a work order from relevant current evidence: application/module, target ID/path, create/edit
baseline, requested request/response/effect and needed dependencies. Reuse known context and read
only missing facts. An unreadable target is not proof of absence; a child cannot invent ownership
or missing business requirements. Use the advertised tool schema, not a mandatory reading list.

Call `delegate` with `{ work_order }`. Bound `context`, `read_target`, `submit`, `validate` and `diff`
tools are available only to that child, not ordinary parent discovery. The parent remains responsible
for integration and the task's actual save/runtime evidence. It need not call validate/diff solely
to earn a completion token, or stage/commit a version already synchronized by the workspace.

## Bound child

Use the bound target and current baseline; consult `context` or `read_target` when that information
is needed, not as a call-count requirement. Selected contract references are guidance. Missing
reference text is a fact to report, not an independent permission gate or reason to reload every
resource. Read only the recipe/schema/node details needed to author the actual graph.

For create mode, `authoringSkeleton.api` can provide target/module/request metadata when available;
it is scaffolding, not a passing API. Preserve the work order's actual identity, ownership, method,
route, request/response metadata and effect. In edit mode preserve unrelated current graph/metadata.
An actual unresolved business choice remains unresolved rather than being silently defaulted.

Submit the complete `{ api }` for the bound target. Use returned actual diagnostics to repair the
needed content; there is no separate initial+two-repair quota, reference character budget, or binding
TTL. Respect the user's real budget, cancellation and same-target version/write guards. Do not
rewrite unrelated files or mutate immutable business bindings just to silence a diagnostic.

The actual accepted submission/current file establishes the local result. Optional bound validate
and diff tools can help investigate a concrete issue, but are not mandatory final calls or success
stamps. Return the changed target, checks actually performed and unresolved facts. An accepted local
API, child completion or zero structural issues does not prove native persistence, publication or
business execution; the parent obtains the evidence required by the assignment.

Generic native commits and other files remain outside this bound writer's scope. Supported Script
uses its real runtime/dataset contract; no extra opt-in phrase is needed. Use `api-contract-metadata.md`
for missing metadata detail, `value-expressions.md` for typed values and `recipes/script-node.md` for
Script-specific questions; current sufficient context need not be loaded again.
