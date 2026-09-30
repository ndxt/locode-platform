---
name: locode-flow
description: Creates, reviews, and validates Locode page ActionChain JSON, standalone workflow .flow JSON, and workflow instance list/graph behavior when an AI agent needs page methods, lifecycle flows, watchers, datasource callbacks, action nodes, approval workflows, todo approval pages, workflow-flow files, process instance lists, runtime instance graphs, node progress, or workflow instance operations.
---

# Locode Flow

Use for page ActionChain logic, standalone workflow definitions, or workflow instance diagnosis. These are separate contracts: ActionChains are arrays inside PageSchema; `.flow.json` definitions use `type: "workflow-flow"` with nodes/edges; runtime graphs are read-only views, not definitions.

Keep page layout in `locode-page`, cross-artifact coordination in `locode`, and Gateway APIs in `locode-api`. Produce only the requested artifact or guidance; do not add implementation code or documentation unless requested.

## Select the task path

Read the matching guide, then only its relevant contracts and smallest example:

| Task                                                                                 | Required guide                      |
| ------------------------------------------------------------------------------------ | ----------------------------------- |
| Page methods, lifecycle, watchers, datasource callbacks, query/submit/delete actions | `references/action-workflow.md`     |
| Approval/business workflow `.flow.json`, definition changes                          | `references/definition-workflow.md` |
| Instance list, runtime graph, progress, logs or node operations                      | `references/instance-workflow.md`   |

For an existing live definition/page/API, locate its actual ID with `file_search`, read with `file_read`, and inspect `artifact_diff` before replacement. Preserve required scope and existing identities. For multi-stage creation or modification, follow `skill://locode/references/durable-task-workflow.md`; validate, save, independently reread the latest backend version, then update the plan. Generated/local files and successful tool calls alone do not establish runtime acceptance.

## Validation

For generated definitions or ActionChains, check `references/checklist.md` and `references/validation-rules.md`. In Web/IndexedDB or virtual `/workspace`, inspect the real content inline; do not run shell/Node validators or delegate merely to run them. Report manual findings and unresolved checks explicitly.

Only for a real local filesystem root, run `node <skill-dir>/scripts/validate-flow-json.mjs <output-root>`; report script success only after exit 0. A structural check does not verify assignment, branch behavior or terminal business state. Runtime diagnosis follows the instance guide instead of validating logs as definition files.

When ontology is part of the task, load `locode-ontology` and follow `skill://locode-ontology/references/context-generation.md`. Preserve reviewed transition mappings and source version; do not infer approval rules from table-state values. Without ontology, continue ordinary work.

## Standalone workflow topology

A saved workflow is version0 draft and cannot prove runnable start/approval. Use
`mcp__locode_artifact__publish` with the original `fileId` and `fileType: "flow"` for a fresh
read-only preview, then its exact `nextAction.input` within the authorized release scope.
Confirmed publication requires `locode` and `locode-flow`. Independently observe matching native
publication; unknown write responses require readback, never blind replay. Publication alone does
not prove actor permissions, field mapping or business/flow dual terminal states.

Before writing a `.flow.json`, select its actual business module and set `attrs.moduleId`.
Preserve the saved owner when editing. A workspace directory, root `moduleId`, or stage argument
does not set workflow ownership; see `references/definition-workflow.md`.

For `.flow.json`, ordinary nodes (including start and approval C nodes) have at most one outgoing edge; end has none and start has no incoming edge. Multiple outgoing edges belong only to route nodes. Keep operation nodes intact and insert a branch after them for conditional outcomes. This rule does not apply to page ActionChains.

Branch conditions must be non-empty; ELSE is optional and unique. Preserve existing conditions and targets during repair, including when no condition matches; never choose a fallback business destination without a requirement. Read `references/workflow-nodes/route.md` and `references/approval-flow-patterns.md` before changing topology. MCP validation/staging/commit enforce the shared topology rules; do not bypass a rejection by changing artifact identity.

## Standalone workflow layout

For new definitions or layout work, read `references/layout-workflow.md`. New graphs explicitly
use `flow_layout(operation: "rearrange", scope: {type: "all"})` before validate/diff/stage/commit
and independent readback. Existing drawings default to protected `optimize` previews; inspect
changed/protected elements and quality before applying an authorized scope. Missing ownership
metadata is manual; do not overwrite it to bypass protection. Fixed elements stay fixed and
manual routes are preserved unless their reset was requested. The editor and MCP share these
rules. Do not invent coordinates or apply these rules to ActionChains/runtime instance data.
