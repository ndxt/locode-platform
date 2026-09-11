# Context and artifact handoff

Use summary → selected object full → bounded neighborhood. `version` is the current response field; do not require a fabricated `ontologyVersion`. Preserve available source versions, but do not claim missing metadata was verified. Respect truncation and application scope throughout retrieval.

When an application uses ontology, hand the consuming skill a compact record:

- Accessible ontologyId and returned version; selected object/action identifiers.
- Identity, relevant properties, relationships, implementation/projection artifact IDs.
- Source evidence and unconfirmed assumptions; diagnostics and truncation if present.

API generation uses action contracts and property types; DB design compares source bindings with actual metadata rather than silently replacing physical design. Page generation uses only visible fields and available actions. Flow generation uses reviewed lifecycle transitions, not inferred table-state values. Refer to locode-api, locode-db, locode-page or locode-flow for each artifact's own schema and editing workflow.

Missing ontology: continue ordinary artifact design when ontology is optional. Access denied: report the unavailable context and continue only work that does not rely on it. Inferred draft: propose reviewable mappings without claiming published business semantics. Empty search: refine business aliases or inspect an authorized known object; never assume absence from a single bounded result.

The current five tools provide definition discovery and draft diagnostics, not an action execution gateway. Keep business execution and publication as distinct operations with their own permissions and evidence.
