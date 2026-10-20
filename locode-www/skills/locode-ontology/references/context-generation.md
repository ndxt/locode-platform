# Context and artifact handoff

Resolve the evidence path first. For a selected draft, read its actual file ID/source and preserve
the required review/hash/revisions; use supported reviewed-draft generation contracts. An inferred
draft can guide a plan or reviewable mappings, but does not supply missing approval evidence.
For published discovery, use summary → selected object full → bounded neighborhood. Publication is
not a blanket gate on all planning or artifact generation, and choosing ontology does not authorize
publishing it. Retain the selected draft rather than substituting a different published model.

`version` is the published response field; do not require a fabricated `ontologyVersion`. Preserve available source versions, but do not claim missing metadata was verified. Respect truncation and application scope throughout retrieval.

When the published storage ID is unknown, discover the current module with `ontology_scope` first. Follow `nextOffset` while `hasMore` is true; the default page size is 50. Keep the same module and restart if publications or permissions change, because pagination is not a cross-request snapshot. Then select the relevant ontology and use summary/full rather than fetching every model definition.

An ontology elsewhere in the application does not select it for ordinary DB, page, API or flow work.
When the task explicitly adopts a model or edits existing ontology bindings, hand the consuming
skill a compact record:

- Selected draft file ID/review/hash/revisions, or accessible published ontologyId/returned version;
  selected object/action identifiers. Keep these two evidence paths distinct.
- Identity, relevant properties, relationships, implementation/projection artifact IDs.
- Source evidence and unconfirmed assumptions; diagnostics and truncation if present.

API generation uses action contracts and property types; DB design compares source bindings with actual metadata rather than silently replacing physical design. Page generation uses only visible fields and available actions. Flow generation uses reviewed lifecycle transitions, not inferred table-state values. Refer to locode-api, locode-db, locode-page or locode-flow for each artifact's own schema and editing workflow.

Missing ontology: continue ordinary artifact design when ontology is optional. Access denied: report the unavailable context and continue only work that does not rely on it. Inferred draft: propose reviewable mappings without claiming published business semantics. Empty search: refine business aliases or inspect an authorized known object; never assume absence from a single bounded result.

The ontology tools provide definition discovery, draft diagnostics and explicit non-executing generation/preflight. Keep business execution and publication as distinct operations with their own permissions and evidence.

## Persist evidence of the model's effect

Use `skill://locode/references/cross-domain-acceptance.md` for the shared requirement/element →
artifact field/node → version-bound evidence mapping and domain semantic checks. Keep the actual
selected draft ID/revision/hash or published ontology ID/version; never invent missing versions
or promote inferred constraints to approved rules. Record effects on the saved downstream artifacts,
not merely that the model was read. Persist this in the existing plan/design notes, not a second ledger.

For supported reviewed draft generators (lifecycle/approval/query), read `skill://locode-ontology/references/reviewed-generation.md` only when using those tools.
