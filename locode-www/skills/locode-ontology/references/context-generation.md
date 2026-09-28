# Context and artifact handoff

Use summary → selected object full → bounded neighborhood. `version` is the current response field; do not require a fabricated `ontologyVersion`. Preserve available source versions, but do not claim missing metadata was verified. Respect truncation and application scope throughout retrieval.

When the published storage ID is unknown, discover the current module with `ontology_scope` first. Follow `nextOffset` while `hasMore` is true; the default page size is 50. Keep the same module and restart if publications or permissions change, because pagination is not a cross-request snapshot. Then select the relevant ontology and use summary/full rather than fetching every model definition.

When an application uses ontology, hand the consuming skill a compact record:

- Accessible ontologyId and returned version; selected object/action identifiers.
- Identity, relevant properties, relationships, implementation/projection artifact IDs.
- Source evidence and unconfirmed assumptions; diagnostics and truncation if present.

API generation uses action contracts and property types; DB design compares source bindings with actual metadata rather than silently replacing physical design. Page generation uses only visible fields and available actions. Flow generation uses reviewed lifecycle transitions, not inferred table-state values. Refer to locode-api, locode-db, locode-page or locode-flow for each artifact's own schema and editing workflow.

Missing ontology: continue ordinary artifact design when ontology is optional. Access denied: report the unavailable context and continue only work that does not rely on it. Inferred draft: propose reviewable mappings without claiming published business semantics. Empty search: refine business aliases or inspect an authorized known object; never assume absence from a single bounded result.

The ontology tools provide definition discovery, draft diagnostics and explicit non-executing generation/preflight. Keep business execution and publication as distinct operations with their own permissions and evidence.

## Persist evidence of the model's effect

For model-backed generation, keep a compact mapping in the task plan or a linked design document
and update it with each delivered stage. Include the selected draft file ID/revision/hash or
published ontology ID/version as actually observed, the requirement source, model element ID,
target artifact ID and field/node, design decision, and validation/backend readback result.
Do not invent missing versions or mark an inferred constraint as approved.

| Model input                                   | Check its actual effect on the saved artifact                                                                                                                                                          |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Objects, properties and relationships         | DB storage bindings, physical/runtime name mapping, types, keys, cardinality, required/default/reference fields and dictionaries. Distinguish a relation from an approved physical foreign-key design. |
| Properties, actions and visibility            | Page form/list/detail fields as appropriate to that page, code/display bindings, API references, validation, visible actions and role-dependent behavior.                                              |
| Action inputs, outputs, rules and permissions | DDE API parameters/results, validation and authorization nodes, SQL/script conditions, metadata IDs, dictionary codes and error/transaction handling required by the action.                           |
| States, transitions, actors and permissions   | Flow nodes, branches, actor resolution, state writeback, rejection/cancellation and consistency/recovery behavior supported by the reviewed lifecycle.                                                 |

Classify each relevant element as implemented/reused and verified, pending/unverified, or requiring
a decision. Record why an element is intentionally outside a target's purpose. Do not claim
coverage because an object name occurs in generated JSON. If requirements add semantics absent
from the ontology, record their source and the model gap; do not silently treat them as model facts.
If sources conflict, retain both pieces of evidence, defer only dependent decisions and continue
independent work. Structural validation and draft readback do not establish runtime semantic
correctness; report which behavior checks were actually performed and which remain outstanding.

When source revisions change, reassess the affected mappings and dependent artifacts before
reusing earlier completion evidence. For multi-stage tasks, synchronize this mapping document and
the root plan with the backend using `skill://locode/references/durable-task-workflow.md`.

For supported reviewed draft generators (lifecycle/approval/query), read `skill://locode-ontology/references/reviewed-generation.md` only when using those tools.

## Compare the agreed scope

- Every required change needs a confirmed requirement/model rule, the affected artifact and property/node, and an observed mismatch. Separate verified gaps, checks still pending, and optional improvements.
- Check each artifact's purpose. A master-record query page need not show every detail property; inspect an existing detail/form artifact before claiming it is missing or proposing another one.
- A fixed business value does not by itself require a non-null database column. Compare the actual write contract and confirmed model constraints; do not silently strengthen required fields or other rules.
- Preserve existing IDs and unrelated manual layout/labels. A rule already implemented should be reused. If evidence is missing or access is denied, report it as unverified rather than absent.
