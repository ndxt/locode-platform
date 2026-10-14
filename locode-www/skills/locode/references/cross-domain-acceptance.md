# Cross-domain acceptance

Use for requirement-to-artifact mapping and semantic acceptance, with or without ontology. Reuse
the existing plan/design notes and runtime batch ledger; do not create another task list or force
an ontology/full application into a single-artifact edit.

## A compact evidence row per requirement

| Record          | Required facts                                                                                                                                                                                                        |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Source          | Stable requirement key, source ID/path/section and observed revision/hash; when model-backed, actual selected draft ID/revision/hash or published ontology ID/version and element IDs. Missing versions stay unknown. |
| Intended effect | Confirmed behavior, acceptance condition and adoption/reuse reason; distinguish inference and optional improvements.                                                                                                  |
| Targets         | Actual artifact IDs, fields/nodes/pointers, current versions and dependencies. Unallocated IDs remain pending. One requirement can map to several targets and vice versa.                                             |
| Evidence        | Layer checked, version/readback time, tool/test/trace reference, expected/observed result, status and recovery point. Link bulky output rather than copying it into checkpoints.                                      |

Reconcile both requirement coverage and per-domain target counts. Unknown/discovered work stays
pending in the denominator. Each relevant requirement/model element is implemented/reused with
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

For long tasks use `durable-task-workflow.md`: process 1–3 dependency-ready targets through read,
modify, validate, save, independent readback and plan synchronization/readback. Register only
host-supported paths in the ledger; keep unsupported DB/runtime checks in the existing plan.
A plan document alone does not implement an automatic completion gate.

Record stable requirement IDs, expected behavior and target/evidence mappings in ordinary Markdown
or the existing requirement document. Do not add `task-requirements` JSON to the plan as a format
or execution prerequisite. Host-supported target predicates belong to the browser runtime ledger;
actual test/trace results belong to their existing services and are referenced from plan progress.
Use stable task headings such as `### T01 采购审批` and clauses such as
`- 核对：T01-A01 审批人由金额分支正确选择`; retain those IDs during wording/order changes. Read the
complete plan first, then register its saved workspace path as a target and as
`TodoWrite.batch.requirementSource`. Pass the selected task's explicit acceptance IDs in
`batch.requirementIds`; if a task has no acceptance IDs, use its task ID with a concrete completion
condition. Allocate actual host-supported predicates through
`batch.requirementAllocations:[{id,checks:[{target,pointer,equals}]}]`, or the advertised `contains` /
`equalsFrom` predicate. These allocations stay in the browser ledger; no JSON block is added to
Markdown. Source and targets both need independent `verify`; source readiness alone cannot accept
mapped checks. Unallocated checks remain unresolved and their inventory survives
compaction; target verification is required before mapped checks can be accepted. A local mapping
is explicit evidence allocation, not a model-supplied completion flag. Reread/verify the current
Markdown source after semantic changes; stale allocations do not become evidence for changed rules.
No machine parser proves the completeness of extracting natural-language requirements. Reconcile
the agreed scope and missing evidence explicitly before claiming overall completion.

Keep the full agreed requirement inventory through compaction and phases. A developer can change
scope with a short recorded reason; do not silently omit unfinished work to report success.
Read the current source clauses before relying on a summary. Changed business rules reopen their
affected mappings; unrelated wording does not invalidate unrelated work. Unknown target IDs,
unsupported checks or missing runtime observations stay unverified.

For cross-artifact values, use `{pointer, equalsFrom: {target, pointer, source}}` in a target check
or add its destination `target` in a source requirement check. Declare the upstream path in the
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

Handoff retains the full goal/denominator summary, unresolved requirement keys, source/target
versions, next batch and exact evidence references. Load only that batch's source clauses, model
elements and artifact details; retain full mapping and older output in saved evidence instead of
every prompt. Final completion needs all agreed checks and the synchronized plan; unresolved
layers retain their concrete recovery point.
