---
name: locode-application-map
description: Plans, reads, validates, stages, and commits Locode v2 application maps when an AI agent needs interface topology, page-level user feature points, implementation-resource references, baseline-aware generation constraints, or generated Locode resource binding.
---

# Locode Application Map

Use the application map as an interface-and-user-function design contract. A feature point is one
complete page-level user intent: trigger → optional API calls → data change → component feedback.
It is not an Ontology Function, although it may link to an Ontology Action in a future version.
Keep human intent in titles and `descriptionMarkdown`, bindings in `binding`, and scanner facts in
read-only `observed.evidence`.

## Workflow

1. Call `context_get`. Read `applicationMap.schemaVersion`, revision, baseline version, surface and
   feature counts, implementation resource count, and drift count.
2. Call `application_map_get` before planning or generating pages, APIs, or menus:
   - Omit `nodeIds` for the full graph.
   - Pass `nodeIds`/`featureIds` and a small `depth` for focused context.
   - Set `includeImplementationResources:true` only when implementation dependencies are needed.
     `includeApiNodes` is a deprecated compatibility alias.
   - Set `includeBaseline:true` only when the confirmed snapshot is needed.
3. Preserve node/feature ids, feature order, custom relations, manual positions, and existing
   Markdown. Add planning items with `syncStatus:"planned"` and no fabricated binding/evidence.
4. Call `application_map_validate` and resolve all errors. Treat
   `MAP_BASELINE_DEVIATION` as a soft warning that requires an explicit business reason, not as a
   hard blocker.
5. Call `application_map_stage` with `schemaVersion:2` and the current `expectedRevision`. Present
   node, feature, transition, and implementation-resource diffs.
6. Call `application_map_commit` only after explicit confirmation. Never use MCP tools to confirm
   a baseline; baseline confirmation remains a human editor action.

## Modeling Rules

- Model topology with only `application`, `entry`, `menu`, and `surface` nodes. A surface uses
  `surfaceKind` `page`, `modal`, or `drawer`.
- Keep Form, Table, Descriptions, Chart, Model, and embedded-page composition in read-only surface
  evidence. A modal/drawer and its inner form/page are one composite surface. A simple confirm or
  toast belongs in the feature's execution description.
- Put ordered page-level use cases in `surface.features`; do not create React Flow nodes for them.
- Use `contains`, `routes`, `opens`, `navigates`, or `custom` transitions. A transition caused by a
  feature must set `sourceFeatureId` to a feature owned by its source surface.
- Keep APIs in `implementationResources`; feature API evidence references the resource id. Do not
  create or persist API topology nodes.
- Record unresolved dynamic navigation or expressions as diagnostics. Never guess a target.

## Generation Binding

When staging a page, mobile page, React Page, API, or menu:

- Pass `applicationMapNodeId` for page surfaces and menus.
- Pass `applicationMapResourceId` for API implementation resources.
- Pass `deviationReason` when the generated resource intentionally differs from the confirmed
  baseline.
- Review baseline warnings before committing. They do not prevent the commit.
- Expect successful resource commits to bind the planned node automatically. A binding conflict
  is a follow-up warning and must not be resolved by overwriting an existing binding silently.

## Safety

- A stage is temporary and revision-bound. Re-read and re-stage after a stale revision error.
- Never mix schema versions in a stage. A v1 map is read/export compatible only; rebuild it through
  the editor before planning v2 changes.
- Do not replace human titles/Markdown, feature order, custom nodes, positions, ignored source
  keys, or custom transitions with scanner output.
- Do not put credentials, tokens, connection strings, or production data samples in Markdown or
  observed metadata.
