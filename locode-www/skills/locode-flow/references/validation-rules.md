# Locode Flow Validation Rules

Use these rules to interpret bundled validator output or to manually validate files when script execution is unavailable.

## Execution Modes

- Web/browser-only/IndexedDB workspaces and virtual `/workspace` paths cannot be validated by local `node` scripts.
- In Web mode, do not run `bash`, `node`, or bundled scripts; do not call Agent/subagent only to run validation.
- In Web mode, inspect visible files directly and apply these rules manually. Report `Validation: manual Web check completed` plus every issue found, or explicitly say no issues were found.
- In cwd/local mode where Node can read the real filesystem output root, the bundled validator may be used. Report completion and every returned issue after the command exits.

## Shared machine checks

Use the locode Skill's `scripts/validate-locode-json.mjs` for real local definition files.
It invokes the generated schema validateDocument bundle, the same rules as the editor and MCP.
All issues are visible reminders; saving and publication remain available even with errors or
an incomplete inspection. Exit 0 means completed inspection, not an empty report. Standalone
ActionChain fragments are reviewed in their owning page; there is no second flow-fragment checker.

## Manual authoring and runtime review

The following is domain guidance, not an additional executable check list.

- JSON must parse.
- Files ending in `.flow.json` or documents with `type: "workflow-flow"` are validated as standalone workflow documents.
- Review ActionChain fragments in their owning page definition.
- Flow fragments use an ActionChain array or an object with `body` as an ActionChain.
- Page methods must use `methods.<name>.body` arrays.
- Lifecycle hooks, watcher handlers, and datasource callbacks must be ActionChain arrays when present.
- Every action must be an object with a known `type`.
- Required fields for common action nodes must be present.
- Nested ActionChain fields must be arrays.
- Static `callGateway.gatewayFileId` values must be actual target ids.
- `delay`, `debounce`, and `throttle` wait values must be numbers.
- `.flow` documents must include `id`, `name`, `type: "workflow-flow"`, `attrs`, `nodes`, and `edges`.
- Allocate new `.flow` ids with the active ID tool; preserve existing backend flow codes.
- `.flow` node types must be one of `start`, `commonly`, `auto`, `child`, `synchro`, `end`, `branch`, `parallel`, `instance`, `converge`, or `youli`.
- `.flow` start nodes must appear exactly once; end nodes must appear at least once.
- `.flow` edges must reference existing `startNodeId` and `endNodeId`.
- `.flow` owns an actual business module through `attrs.moduleId`; required-owner and invalid-category findings are advisory report issues, not save/publish gates.
- Native role categories are GW/XZ/BJ/RO/EN/SF (NO means intentionally no assignment). The presence of a category/code does not prove actual assignees or permissions.
- `.flow` `commonly` nodes must include `optCode`, `optType`, and `roleType`; `roleType: "EN"` requires `powerExp`, and other non-`NO` role types require `roleCode`.
- `.flow` `commonly` `optParam.approve` authoring guidance: `mode` is one of `S/O/W/L/F`; `W/L` need `param`; F needs a confirmed first approver through `param` or normal node assignment. `W` `param` is a decimal number that is `> 0` and an integer when `>= 1` (vote count or `0`–`1` ratio; `1.0`, `.5`, `2` are valid); `reject` is one of `end/toStart/toPrev/route`; `maxChainLength` and `urge.dailyLimit` are positive integers. The shared definition report contains reminders and does not block publication.
- L's ordered list preserves non-adjacent repeats and collapses adjacent repeats only; do not apply S/O/W/F's history/initiator dedup to L. These are runtime rules, not proof supplied by structural validation.
- For simultaneous multiple approvers, `.flow` S/O/W nodes use an `instance` with `multiInstType: "U"`; a single resolved approver can use C directly. Serial modes L/F use C without the parallel wrapper. The shared macros always include their result branch; hand-authored single-step approval can omit it when no outcome routing is required.
- `.flow` `commonly` nodes with `optParam.approve` must declare a non-empty `properties.nodeCode`; any exit-edge condition referencing `_approveResult_<X>` must use the node's current nodeCode as `X` — after a rename, stale references silently evaluate to false and a PASS would fall to the `else` reject edge.
- `.flow` `auto`, `child`, `synchro`, `instance`, and `converge` nodes are checked against the workflow plugin's required property rules.

## Known Limits

Geometry inspection is part of layout operations, separate from the shared definition report. Review
`FLOW_LAYOUT_NODE_OVERLAP`, `FLOW_LAYOUT_EDGE_NODE_HIT`, and missing routes
(`FLOW_LAYOUT_UNROUTED_EDGE`) or detached/non-orthogonal routes (`FLOW_LAYOUT_INVALID_ROUTE`),
and malformed explicit node/group/stage ownership (`FLOW_LAYOUT_INVALID_ELEMENT_METADATA`);
crossings and label collisions as layout diagnostics. Existing definitions (backend-resolved
updates in MCP) retain geometry. Definition diagnostics never block saving or publication; layout inspection never
rewrites business content or implicitly runs auto-layout.

Candidate layout adds operation/scope protection checks. `blocked` preserves the source document;
do not clear fixed/manual flags or enlarge a selection to force success. Compare the reported
changed IDs and before/after metrics, and verify untouched elements plus node/group/stage
`editorLayout` after an authorized save. Ordinary read/validation never infers new ownership.
Omitted ownership remains compatible. Explicit metadata must contain only `version: 1`,
`mode: "auto" | "manual"`, and optional Boolean `fixed`; the layout tool rejects malformed inputs.

The validator checks structure and common workflow conventions. It does not prove visual behavior, real Gateway availability, backend persistence, workflow instance runtime behavior, or business authorization.

## Workflow Instance Manual Checks

The bundled validator does not validate instance list or instance graph behavior because those are runtime workbench views rather than generated JSON documents. Check these manually:

- Instance list entries use `workflow.instances` and pass `flowCode`.
- Instance graph entries use `workflow.instance` and pass `flowInstId`.
- Workflow plugin UI calls `FLOW_HOST_COMMAND_IDS` commands rather than backend endpoints.
- Instance list create/operate payloads match `FlowInstanceCreateInput`, `FlowInstanceListQuery`, and `FlowInstanceOperationPayload`.
- Instance graph result handling accepts `flow`, `flowInst`, `viewFlowInst`, `nodeRecords`, `nodeViews`, and `stageList`.
- Node operations include `nodeInstId`; task reassignment includes `applicationId` and `toUser`.
- Runtime state is not written back into design-time `.flow.json` documents.
- Standalone workflow ordinary nodes (start, commonly, auto, child, synchro) have at most one outgoing edge; end has no outgoing edge and start has no incoming edge. Only route nodes may have multiple outgoing edges. Validate after resolving group boundary mappings.
- Branch conditions are non-empty; ELSE is optional and unique. Do not normalize existing expressions to ELSE.
- Approval `reject: "route"` requires the C node's sole exit to a branch with pass and reject paths; use persisted `_approveResult_<nodeCode>` there. Reject transient `_approveResult` / `_approvals` on downstream branches and stale approval nodeCode references.
