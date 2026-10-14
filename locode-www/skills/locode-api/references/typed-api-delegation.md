# Typed API delegation

Use this route for an explicitly selected API profile pilot when the current host advertises
`mcp__locode_api__delegate`, or when already running as its bound `locode-api-writer` child.
Other API work follows the ordinary authoring route. Tool availability does not make this
profile the default or authorize new native writes.

## Delegating parent

Read this route and the API Skill entry first. Discover only the live evidence needed for one
work order: current application/generation, existing module, exact target ID/name/path and
create/edit baseline, confirmed requirements/request/response/effect, and selected dependency
versions/fields. Use the tool's advertised schema for the full input shape. For create mode the
target must be confirmed absent; a search miss or unreadable baseline is insufficient.

Do not first generate the graph or load its full schema, authoring workflow, every node contract
or unrelated Skills. Read selected domain material only if it is needed to resolve the work
order itself. Missing requirements, module ownership, dependencies or effect evidence are
blockers; a child cannot infer them. Existing canonical identity/context/DB tools remain the
source of evidence. Select a minimal `nodeKinds` set; the delegate verifies current versions and
captures actual selected contracts/metadata, not an invented schema snapshot.

Call `mcp__locode_api__delegate` with `{ work_order }`. The no-argument `context`, `read_target`,
`submit`, `validate` and `diff` tools in this namespace require a bound child and are not the
parent's discovery tools. Do not call them before delegation to probe for a context.

After the receipt, independently inspect the exact local target and use canonical artifact
validation/diff before parent-owned staging/commit under existing authorization. Read only
contracts needed to investigate concrete diagnostics. Child completion and local validation
do not prove native storage, publication or business acceptance; saved-content readback and
authorized runtime acceptance remain separate. Upstream changes or ambiguous results require
reviewing the current baseline; preserve the original blocker instead of silently rerunning.

## Bound child

Load only `locode` and `locode-api`. Call `mcp__locode_api__context` once for the immutable
work order, current native baseline and selected contract resources. For edit mode also call
`mcp__locode_api__read_target` once. Use this bound context instead of the ordinary authoring
workflow's broad discovery or native `context_get`/save operations, which are unavailable here.

In create mode reuse `authoringSkeleton.api` and its digest from this bound context. The shared
compiler fills the reviewed target identity, module, request method/route, complete canonical
metadata and a known object request-body root. Array and other unresolved roots remain pending
until supported handling is confirmed. Complete the business nodes, connections and
explicit end output; the disconnected skeleton is authoring material, not a passing API. An
unresolved `requestBodyRoot` remains a blocker for evidence, never a reason to choose a default.
Edit mode does not supply a create skeleton and must preserve the exact read target.

The parent or an external development MCP client can obtain the same authoring scaffold with
`mcp__locode_api__skeleton` and `{ work_order }`, after loading locode/locode-api. It independently
rechecks native application/module/target absence and selected dependency versions, and returns
the scaffold digest and real baseline hashes. It performs no workspace write, native save,
publication or business execution. Its availability does not select the API profile by default;
the bound child already has the scaffold and should not call this parent tool again.

Read [api-contract-metadata.md](api-contract-metadata.md) for the platform's metadata rules,
reusing its full text if already delivered. Read [api-gateway-schema.md](api-gateway-schema.md)
only when its necessary rules are not already present in the bound context; follow the exact
selected node/recipe resource URIs as needed. A digest without text is not the contract body.
Do not load the full node catalog or all recipes. For a script, read
[script-node.md](recipes/script-node.md) and its selected node usage. For typed output values,
including `end.config.returnData`, follow [value-expressions.md](value-expressions.md).

Generate the single complete persisted `api-gateway` object for the reviewed target/request.
Use the exact bound fields:

- `api.id = workOrder.target.fileId`, `api.name = workOrder.target.name`; the name is the bound
  file name, not a translated display label.
- `api.meta.moduleId = workOrder.moduleId`.
- `start.config.httpMethod = workOrder.request.method`;
  `start.config.path = api.meta.routeUrl = workOrder.request.path`. The start path does not
  replace native `meta.routeUrl`.
- `api.meta.taskType` is `G` for GET, `P` for POST, `U` for PUT, or `D` for DELETE.
- Preserve `workOrder.contract.parameters`, `requestBody` and `responses` exactly as
  `api.extProps.params`, `requestBody` and `responses`, and `contract.effect` as
  `api.extProps["x-agent"].execution.effect`. Do not enrich their immutable schema during a repair.
  `extProps.parameters` is not a native descriptor field and is rejected even alongside correct
  `params`; do not retain it as an alias.

Submit only `{ api }` through `mcp__locode_api__submit`. The runtime allows the initial submission
and at most two focused repair submissions. It checks the candidate with the current static
Gateway validator before the atomic local write. A rejected candidate preserves the last accepted
draft and its historical checks, returns bounded rule/field diagnostics, and blocks successful
delivery until an explicitly corrected candidate is accepted. Rechecking the old draft does not
resolve the rejected proposal. Static preflight does not replace the final canonical validate/diff
or establish business acceptance. Fix the reported content issue while preserving all
other bindings and the complete contract; return blockers when those bindings need to change.
After the final submission, call the bound `validate` and `diff` with empty objects and require
both to succeed for that version. Every repair invalidates earlier checks; a previously passing
version cannot establish completion for a later submission. Return the target, checks, requirement
coverage and blockers to the parent. Generic writes, nested agents, native commits and other files
are outside this child contract. Structural success does not establish input validation or runtime
behavior.
