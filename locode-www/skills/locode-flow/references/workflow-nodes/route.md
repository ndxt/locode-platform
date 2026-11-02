# Workflow Route Node Contracts

Use this reference after selecting route workflow nodes for `.flow.json`.

## Shared Route Shape

All route nodes use:

- `properties.nodeType`: `R`.
- `properties.type`: the same value as the node `type`.
- `properties.routerType`: the router code for the selected node.

## `branch`

- Purpose: route by condition.
- Node `type`: `branch`.
- `properties.routerType`: `D`.
- Use when the workflow has explicit conditional paths. Ordinary nodes must first connect to this router through their sole outgoing edge.
- Every outgoing edge needs a non-empty condition. ELSE is optional and may appear at most once. Without a matching condition, keep the backend's existing no-match behavior; do not invent a fallback destination.
- Preserve existing expressions, order, targets and edge IDs when moving exits onto a router. Do not replace an operation node that still performs a business action with a router.
- Downstream approval routing uses `_approveResult_<nodeCode>`; bare `_approveResult` and `_approvals` are transient approval-node context and must not be copied onto routing edges.

## `parallel`

- Purpose: split into parallel paths.
- Node `type`: `parallel`.
- `properties.routerType`: `H`.
- Use with a downstream `converge` when parallel paths must later join.

## `instance`

- Purpose: create multiple path instances by organization, user, or variable.
- Node `type`: `instance`.
- `properties.routerType`: `G`.
- Required `multiInstType` values:
  - `D`: by organization; requires `unitExp`.
  - `U`: by user; requires `unitExp` plus role assignment fields.
  - `V`: by variable; requires `optParam`.
- For `multiInstType: "U"`, use the same `roleType` / `roleCode` / `powerExp` rules as `commonly`.

## `converge`

- Purpose: join parallel or multi-instance paths.
- Node `type`: `converge`.
- `properties.routerType`: `E`.
- Required `convergeType` values:
  - `A`: all completed.
  - `R`: at least X paths completed; requires `convergeParam`.
  - `L`: at most X paths incomplete; requires `convergeParam`.
  - `V`: completion ratio reaches X; requires `convergeParam`.

## `youli`

- Purpose: flexible/free route.
- Node `type`: `youli`.
- `properties.routerType`: `R`.
- Use only when the process needs a loose routing point that is not a normal branch, parallel split, or convergence.

### Authored flow save projection

The shared schema projection derives only missing redundant identities: root name/flowName,
id/flowCode, current node kind/type/nodeType/routerType/optType/default label and missing node
name/code, transition renderer type, and an explicitly supplied layout direction. It never
generates layout provenance or business defaults. A conflicting supplied identity is rejected
with its JSON pointer before any draft write. Custom node labels use the current editorLabel presentation field; edge label is retained in
the native JSON. A field the current transport cannot preserve is retained in author intent
and rejected with its pointer before saving, rather than dropped to make readback match. Open attrs and declared groups/stages/roles/organizes/variables
remain in flowJsonDesc even when layout is absent. Null, blank, false and zero are supplied values.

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
