# Cross-domain acceptance

Use for reviewing intended behavior against delivered artifacts, with or without ontology. Reuse
the existing plan/design notes and relevant tool evidence; do not create another task list or force
an ontology/full application into a single-artifact edit.

## Useful evidence in ordinary notes

Use a short table or prose when it helps the assigned review. Numbering and mapping are optional;
ordinary requirements and plans do not need a machine-readable inventory or ID allocation.

| Record          | Required facts                                                                                                                                                                                         |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Source          | Relevant source ID/path/section and observed revision/hash; when model-backed, actual selected draft ID/revision/hash or published ontology ID/version and element IDs. Missing versions stay unknown. |
| Intended effect | Confirmed behavior, acceptance condition and adoption/reuse reason; distinguish inference and optional improvements.                                                                                   |
| Targets         | Actual artifact IDs, fields/nodes/pointers, current versions and dependencies. Unallocated IDs remain pending. One requirement can map to several targets and vice versa.                              |
| Evidence        | Layer checked, version/readback time, tool/test/trace reference, expected/observed result, status and recovery point. Link bulky output rather than copying it into checkpoints.                       |

Review the complete assigned scope and the actual delivered artifacts. Unknown/discovered work
remains explicit. Each relevant behavior/model element is implemented/reused with
evidence, pending/unverified, dependency-blocked, or explicitly excluded with its agreed reason.
A name in JSON or an object count is not coverage; missing evidence is not an absent implementation.
Inspect existing detail/form artifacts before proposing replacements. Preserve IDs and manual work.
Requirements absent from the ontology keep their source/model gap; conflicts block only dependent
decisions. Do not strengthen rules without evidence (fixed value does not imply NOT NULL).

Separate local generation/structure, backend draft save/readback, metadata/publication/DDL and
semantic/runtime acceptance. A receipt, todo or hash proves only its own layer. Check latest source
and target versions; reopen affected mappings/dependents after change without restarting unrelated
work. When allocating/resolving identities, read `artifact-identity.md`; an ER node is not metadata.

## Runtime checks, only when needed

For a vertical slice, carry actual IDs/values through storage → API → page → optional workflow.
Read only the acceptance recipe for the domains being verified; their existing schema/checklists
still own structural rules. Mapping-only handoff does not need every runtime recipe.

| Domain   | Semantic/runtime recipe                                     |
| -------- | ----------------------------------------------------------- |
| DB       | `skill://locode-db/references/semantic-acceptance.md`       |
| API      | `skill://locode-api/references/semantic-acceptance.md`      |
| Page     | `skill://locode-page/references/semantic-acceptance.md`     |
| Workflow | `skill://locode-flow/references/semantic-acceptance.md`     |
| Ontology | `skill://locode-ontology/references/validation-security.md` |

Use authorized isolated test data and track cleanup IDs. Read uncertain writes before retrying.
If the host cannot observe a behavior, leave it unverified; do not report zero defects or block
independent work because one decision/runtime is unavailable.

## Compact recovery

For explicitly delegated long tasks use `durable-task-workflow.md`: process dependency-ready
targets through read, modify, review/test, save and independent readback. Update ordinary plan
progress at the agreed points when assigned. Use host-supported target checks when useful;
retain unsupported runtime observations in ordinary notes with their verification limits.
A plan document alone does not implement an automatic completion gate.

Record source clauses, expected behavior, actual targets and evidence in ordinary Markdown or the
existing requirement document. Optional numbering helps discussion; do not make a parsed task/check
inventory, a plan-as-verification-target or a machine allocation a prerequisite for development.
Use the existing runtime's actual supported target checks where useful; plan prose never supplies
machine completion. Actual tests and traces remain in their owning services and can be referenced
from progress. Reconcile agreed behavior and missing evidence before claiming overall completion;
no parser proves complete understanding of natural-language requirements.

Keep the full agreed requirement inventory through compaction and phases. A developer can change
scope with a short recorded reason; do not silently omit unfinished work to report success.
Read the current source clauses before relying on a summary. Changed business rules reopen their
affected mappings; unrelated wording does not invalidate unrelated work. Unknown target IDs,
unsupported checks or missing runtime observations stay unverified.

For cross-artifact values, use `{pointer, equalsFrom: {target, pointer, source}}` in a target check.
Declare the upstream path in the
destination's `dependencies`; `source` defaults to `actual` (saved document), while `identity`
selects native identity fields returned by the host. Locode artifact identities expose `fileId`,
`fileType` and available `moduleId`; DB identities expose `resourceId`, `tableId` and `layer`.
Compare a page's API reference to upstream `identity` `/fileId`, or null/default/state fields to
upstream `actual` pointers. Do not copy a display name or invent an ID. Reference checks cannot
mix with literal predicates. Missing values, absent dependencies or failed fresh reads cannot pass;
two absent fields are not equality. Only referenced values are held during the verification pass,
and native identity plus content determines the bound version. A replaced identity needs fresh
review even when content is identical. Separate reads do not provide a cross-resource transaction.

For module-scoped `.ontology.json` targets, the host verifies the actual saved document plus
the module's merged draft diagnostics and revision map. Content checks use `/definition/...`;
`/revisions`, `/mergedContentSha256` and `/diagnostics` describe the inspected context. Identity
`/fileId` is the native document ID, distinct from `/definition/ontologyId`. Backend-managed
revision/state/review fields are not frozen write intent, but remain in actual evidence and can
be checked explicitly. Error diagnostics or observed changes during collection cannot pass.
Warnings stay visible; draft verification does not approve or publish the model, or verify its
implementations and runtime behavior. Application-shared scope needs its own supported adapter.

Handoff retains the assigned goal, unresolved work, source/target versions, next action and exact
evidence references. Load only the next task's source clauses, model elements and artifact details;
retain older output in saved evidence instead of
every prompt. Final delivery needs the agreed checks; report a requested plan update separately
and retain unverified layers with their concrete next action. A plan-save failure does not undo
saved artifacts or block independent authorized work.
