# Requirement drafting, clarification and change

Use the requested format or the existing requirement document. For a new document, organize the
business goal and boundary, actors/use cases, requirement clauses, information/rules, acceptance
conditions, sources and unresolved decisions so a developer can review them. Include only sections
that serve this application; an isolated clarification does not need a full template.

## Reviewable clauses

Assign stable IDs such as `REQ-001` when the source does not already supply them. Preserve existing
IDs during edits; split/merge clauses with explicit predecessor links instead of recycling IDs.
Each clause should identify:

- Source and location, observed source version, and whether it is confirmed, proposed or pending.
- Actor, trigger/precondition, requested action and observable result.
- Relevant fields/units, required/default behavior, state transitions, role/data scope and exceptions.
- Acceptance condition that distinguishes successful behavior from a plausible-looking artifact.

For example: an adopted clause says an authorized storekeeper can save a receipt containing two
distinct items; after reopening, both quantities and their units match the submitted values. A
failure case says invalid quantities are rejected without partially saving the receipt. Use these
conditions only if supported by the actual requirement; do not infer transactions or prohibitions
from the example.

Avoid vague clauses such as "supports management" or "page works". Relevant performance targets,
retention, accessibility or external integration constraints need measurable values supplied or
reviewed by the developer. Otherwise retain a question rather than inventing an SLA.

Keep research-derived proposals separate from agreed delivery scope. A statement that is inferred
from data samples remains an assumption until adopted. Reuse built-in users, units, roles and
workflow capabilities when applicable; configuring their business use is different from rebuilding
those systems. Ontology is not required for a complete requirements document.

For page delivery, retain an explicit PC, mobile-only or PC-and-mobile requirement and its actual
source. If no surface was requested, record PC as the platform default, not a developer-confirmed
requirement, and do not ask merely to confirm that default. Existing mobile pages, examples and
approval/personnel use cases do not imply mobile-only scope. Explicit conflicting surface choices
need clarification for the affected pages. Hand off the choice/source and separate acceptance for
explicit dual-surface work to `skill://locode/references/business-delivery-workflow.md`; editing an
existing page preserves its surface unless the developer explicitly requests conversion.

## Clarifications

Ask for the decision and its business consequence, using concrete alternatives where helpful.
Prioritize contradictions and choices that change data identity, permissions, workflow states or
scope. Record the developer's decision and affected IDs; do not ask again for an already resolved
choice. Continue unblocked clauses rather than suspending the whole document.

Reconcile every requested capability and significant source clause with an adopted requirement,
a proposed/pending clause, or an explicit exclusion and reason. Partial source extraction cannot
establish complete coverage. Requirement confirmation belongs to the developer; do not label a
draft approved based on extraction, formatting or a tool receipt.

## Changes and development handoff

Record the change source, prior and new clause, decision/reason and affected requirement IDs in
the existing document's change record. Rejected or superseded requirements keep their IDs and
history. Do not delete unimplemented clauses merely to improve completion counts.

When an implementation plan exists, link the accepted change and affected artifact IDs/dependencies
into that plan; re-open only evidence affected by the changed clause. Reuse
`skill://locode/references/cross-domain-acceptance.md` for its existing requirement-source and
versioned mapping contract. Acceptance wording belongs in the requirements; implementation checks
and actual artifact identities are bound in the plan once discovered. Unknown targets remain
pending. Do not maintain another editable progress ledger in the requirements document.

The handoff identifies the confirmed scope/source version, requirement IDs, adopted rules,
acceptance clauses, optional ontology choice and unresolved dependencies. A requirement may be
implemented by reusing an existing platform capability; record the evidence of that reuse during
development rather than generating an unnecessary duplicate.

## Saving and starting development

In embedded ShenBi, use the visible workspace `Write`/`Read` tools to save Markdown. New `.md`
files synchronize automatically, default to `docType:"requirement"` and receive a host-allocated
storage ID. After synchronization, discover `mcp__locode_file__read` by exact `ToolSearch` `names`
and call it with `{path:"<workspace-relative path>",fileType:"md"}`. Compare its complete backend
`source` with the intended text and retain the returned identity/type. Local Read or a save receipt
alone does not establish backend persistence. A matching synchronized document needs no extra
artifact stage/commit. Before editing an existing file, read its complete workspace contents in
the current run; remote readback does not satisfy the `Edit` read guard.

External MCP clients save Markdown through `mcp__locode_artifact__validate` →
`mcp__locode_artifact__diff` → `mcp__locode_artifact__stage` → `mcp__locode_artifact__commit`, using
their advertised `artifacts` envelope with complete `source`, `fileType:"md"`, path and stable
storage ID. Read back the complete backend source. Embedded artifact operations instead use
`paths`; follow `skill://locode/references/durable-task-workflow.md` when one is needed. Preserve
existing IDs and document types in either route.

When the request also includes modules or a development plan, load `locode` and
`skill://locode/references/business-delivery-workflow.md` before dependent work. Discover the
needed tools by exact `ToolSearch` `names`, including `mcp__locode_module__create` and
`mcp__locode_plan__read`. A new business module uses one stable 22-character ID for preview,
authorized `confirmWrite:true` creation and independent readback; a folder is not a module.
Plan read discovers existing native Markdown plans; it does not create one. Embedded `Write` cannot
set `docType:"plan"`. For a requested new embedded plan, load `locode` and use the browser-only
`mcp__locode_plan_host__create_plan` with project-relative `path`, complete `source` and
`expectedAbsent:true`; alternatively use the IDE's plan entry. Retain its actual document ID and
require confirmed backend readback before reporting saved. Existing paths are refused, not silently
reclassified; pending sync resumes the same ID instead of creating another document. A plan request
is not implementation/model-publication authorization.
Overall and optional local plans use `docType:"plan"` and the developer's chosen folders. Tailor
SOP help using `skill://locode/references/sop-plan-guidance.md`; do not require ontology or a full
process. A selected detailed plan can drive continuous same-session work while the IDE is open.
