---
name: locode-flow
description: Creates, reviews, and validates Locode page ActionChain JSON, standalone workflow .flow JSON, and workflow instance list/graph behavior when an AI agent needs page methods, lifecycle flows, watchers, datasource callbacks, action nodes, approval workflows, todo approval pages, workflow-flow files, process instance lists, runtime instance graphs, node progress, or workflow instance operations.
---

# Locode Flow

Use for page ActionChain logic, standalone workflow definitions, or workflow instance diagnosis. These are separate contracts: ActionChains are arrays inside PageSchema; `.flow.json` definitions use `type: "workflow-flow"` with nodes/edges; runtime graphs are read-only views, not definitions.

Keep page layout in `locode-page`, cross-artifact coordination in `locode`, and Gateway APIs in `locode-api`. Produce only the requested artifact or guidance; do not add implementation code or documentation unless requested.

## Select the task path

Use the matching guide when needed; current contracts or a sufficient recipe do not require another guide/example pass:

| Task                                                                                 | Useful guide                                                                                 |
| ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| Page methods, lifecycle, watchers, datasource callbacks, query/submit/delete actions | `references/action-workflow.md`                                                              |
| Approval/business workflow `.flow.json`, definition changes                          | `references/definition-workflow.md`                                                          |
| Shared editor/Agent approval macro fragment (S/O/W/L/F)                              | `references/approval-flow-patterns.md`                                                       |
| Approval handling page fields, return and dynamic next-approver submission          | `references/approval-flow-patterns.md` and `references/examples/approval-task.page.json`     |
| Native module context, inherited definitions, BJ participant or organization roles   | [Module resources and assignments](skill://locode-flow/references/approval-flow-patterns.md) |
| Instance list, runtime graph, progress, logs or node operations                      | `references/instance-workflow.md`                                                            |
| Reviewed actual approval and business terminal state acceptance                      | `references/semantic-acceptance.md`                                                          |

For workflow-backed APIs, business todo projections or operation history, use `locode-api` and
`skill://locode-api/references/recipes/workflow-business-integration.md`. First decide whether a
projection is needed; native task usage alone does not require another todo table. Keep full
reconciliation separate from recent-update synchronization.

For an existing target use its known ID, or locate an unknown one with `file_search`. Read current content/ownership before editing when needed; `artifact_diff` is optional review, not an extra prerequisite. Preserve scope/identities. For long-task handoff use `skill://locode/references/durable-task-workflow.md` when useful; save through the actual workspace/transaction branch and obtain native readback when requested or needed. Update ordinary plan progress at agreed points when assigned. Generated/local files and successful tool calls alone do not establish runtime acceptance.

For organizational approval assignment, prefer the workflow engine's existing user–department
relations and administrative posts. Resolve the actual department scope and native administrative
post/station codes before authoring assignment fields; a title such as department manager is not
itself an application permission-role code. Use system-role assignment when the confirmed rule
explicitly requires it. Follow the assignment section in `references/approval-flow-patterns.md`;
clarify missing or ambiguous organization data without inventing assignees or creating roles.

## Validation

For generated definitions or ActionChains, check `references/checklist.md` and `references/validation-rules.md`. In Web/IndexedDB or virtual `/workspace`, inspect the real content inline; do not run shell/Node validators or delegate merely to run them. Report manual findings and unresolved checks explicitly.

Only for a real local filesystem root, run `node <locode-skill-dir>/scripts/validate-locode-json.mjs <output-root>`; report script success only after exit 0. A structural check does not verify assignment, branch behavior or terminal business state. Runtime diagnosis follows the instance guide instead of validating logs as definition files.

When ontology is part of the task, load `locode-ontology` and follow `skill://locode-ontology/references/context-generation.md`. Preserve reviewed transition mappings and source version; do not infer approval rules from table-state values. Without ontology, continue ordinary work.

## Standalone workflow topology

A saved workflow is version0 draft and cannot prove runnable start/approval. Use
`mcp__locode_artifact__publish` with the original `fileId` and `docType: "flow"` for a fresh
read-only preview, then its exact `nextAction.input` within the authorized release scope.
Publication follows the actual tool contract, not Skill-read registration. Observe matching native
publication; unknown write responses require readback, never blind replay. Publication alone does
not prove actor permissions, field mapping or business/flow dual terminal states.

Before writing a `.flow.json`, select its actual business module and set `attrs.moduleId`.
Preserve the saved owner when editing. A workspace directory, root `moduleId`, or stage argument
does not set workflow ownership; see `references/definition-workflow.md`.

For `.flow.json`, ordinary nodes (including start and approval C nodes) have at most one outgoing edge; end has none and start has no incoming edge. Multiple outgoing edges belong only to route nodes. Keep operation nodes intact and insert a branch after them for conditional outcomes. This rule does not apply to page ActionChains.

Branch conditions must be non-empty; ELSE is optional and unique. Preserve existing conditions and targets during repair, including when no condition matches; never choose a fallback business destination without a requirement. Read `references/workflow-nodes/route.md` and `references/approval-flow-patterns.md` before changing topology. MCP validation/staging/commit return the shared topology issues as visible reminders. Definition issues do not block saving or publication; retain the actual artifact identity throughout the operation.

## Standalone workflow layout

For layout work or missing useful geometry, consult `references/layout-workflow.md` and use
`flow_layout` when appropriate. A new graph with valid authored geometry does not require a layout
tool call or a validate/diff/stage/commit ceremony. Existing drawings default to protected `optimize` previews; inspect
changed/protected elements and quality before applying an authorized scope. Missing ownership
metadata is manual; do not overwrite it to bypass protection. Fixed elements stay fixed and
manual routes are preserved unless their reset was requested. The editor and MCP share these
rules. Keep meaningful geometry; do not apply standalone layout rules to ActionChains/runtime instance data.

### Authored flow save projection

The shared schema projection derives only missing redundant identities: root name/flowName,
id/flowCode, current node kind/type/nodeType/routerType/optType/default label and missing node
name/code, transition renderer type, and an explicitly supplied layout direction. It never
generates layout provenance or business defaults. A conflicting supplied identity is rejected
with its JSON pointer before any draft write. Custom node labels use the current editorLabel presentation field; edge label is retained in
the native JSON. A field the current transport cannot preserve is retained in author intent
and rejected with its pointer before saving, rather than dropped to make readback match. Open attrs and declared groups/stages/roles/organizes/variables
remain in flowJsonDesc even when layout is absent. Null, blank, false and zero are supplied values.
A stored node with a missing or null `nodeCode` has no business code. Preserve that on read and save
so its runtime variable names stay stable.

Root name is the business name authority and a title edit updates name and attrs.flowName
together. The workspace filename/path is separate: ordinary save preserves it, and an explicit
file rename or Move preserves the flow's business title. A new file's explicit path determines
its filename; a saved file's path must identify its current native workspace object. Copying a
flow creates a new identity and retains its explicit business-title rekey contract.
Workflow files authored by an Agent still supply their actual module; direct writers
may bind an omitted attrs.moduleId from an already resolved actual owner. A supplied different
module or flow ID is rejected. Unknown attrs stay in flowJsonDesc.attrs, rather than overriding
protected FlowInfo metadata.

Both codecs keep the existing formal optParam business wrappers. Current draft-only
editorOptParam preserves a supplied object, null, empty binding or formatted JSON text;
its value is never the business authority. Readback restores it only if the formal optParam
equals its current wrapper semantics; independent business mutations fail at the parameter
pointer. Native definitions without this provenance read their formal optParam normally.
Current editorTransId records a transition's authored handle identity so published ID remapping
can rebind generated handles without rewriting custom handles or dropping custom ports.
These are current presentation fields inside flowJsonDesc, not resource aliases or duplicate
business parameters. Publishing changes IDs inside the same JSON while retaining other fields;
operational node/transition tables do not expose presentation provenance.

The host prepares expected content from authored workspace source through the same pure
projection. Actual content comes from an independent native read and codec. No backend
roundtrip supplies frozen expected content, and no readback difference is mirrored into intent.
The portable definition checker consumes the generated document-validation.mjs bundle from the shared schema validateDocument source. Diagnostics are reminders and do not block saving or publication.

For workspace tab navigation or refreshTabs notifications, read [navigation usage](references/usage/nav/navigate.md) and [refresh-tabs usage](references/usage/nav/refreshtabs.md). These are optional host capabilities, not workflow approval operations.
