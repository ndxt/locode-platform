---
name: locode-application-map
description: Plans, reads, progressively generates, validates, stages, and commits Locode application maps when an AI agent needs document-driven website-map creation, selected-branch continuation, logical page topology, page types, user feature points, planned API references, per-node checkpoints, baseline-aware generation constraints, or generated Locode resource binding.
---

# Locode Application Map

Use the product's v3 planning workflow while preserving the `schemaVersion:2` wire format. Treat
the application map as an interface-and-user-function design contract. A feature point is one
complete page-level user intent: trigger → optional API calls → data change → component feedback.
It is not an Ontology Function, although it may link to an Ontology Action in a future version.
Keep human intent in titles and `descriptionMarkdown`, bindings in `binding`, and scanner facts in
read-only `observed.evidence`.

## Workflow

1. Call `context_get`. Read `applicationMap.schemaVersion`, revision, baseline version, surface and
   feature counts, implementation resource count, and drift count.
2. Call `application_map_get` before planning or generating pages, APIs, or menus:
   - Omit `nodeIds` for the full graph.
   - Pass `nodeIds`/`featureIds`/`menuItemIds` and a small `depth` for focused context.
   - A full read contains all implementation resources and returns `projection.stageable:true`.
   - A focused read is bounded context, includes resources referenced by retained features, and
     returns `projection.stageable:false`. Never send that projected graph directly to stage.
   - Set `includeBaseline:true` only when the confirmed snapshot is needed.
3. For every structured planning task, use only the progressive plan operations described in
   [progressive-node-planning.md](references/progressive-node-planning.md). For requirements
   attachments or a map created from zero, first follow
   [document-driven-planning.md](references/document-driven-planning.md). The required order is
   `get → plan_begin → one plan_apply_patch per editable node → plan_stage`.
4. Preserve node/feature/menu-item ids, feature/menu order and hierarchy, custom relations, manual
   positions, and existing Markdown. Add planning items with `syncStatus:"planned"` and no
   fabricated binding/evidence.
5. During structured planning, never call ordinary `application_map_validate`,
   `application_map_stage`, or `application_map_commit`; `application_map_plan_stage` performs the
   final validation and produces the review stage. Those ordinary tools are only for explicit,
   non-progressive direct map edits.
6. After `plan_stage`, wait for the user to click the editor's “确认写入地图” action. Never commit
   or confirm a baseline automatically; baseline confirmation remains a human editor action.

## Modeling Rules

- Model topology with only `application`, `entry`, `menu`, and `surface` nodes. Each entry owns one
  menu-tree node; menu items are an ordered flat array with optional `parentItemId`, not topology
  nodes. A page route from a menu must set `sourceMenuItemId`.
- Surfaces use `surfaceKind:"page"`, `"modal"`, or `"drawer"`. Modal/drawer surfaces are independent
  composite interaction contexts and keep their embedded form/detail/page content inside the node.
- Use the extensible `pageType` as the single primary page classification. Prefer `list`, `form`,
  or `detail` initially. Preserve unknown nonblank values. Scanner candidates live only in
  `observed.metadata.inferredPageType`; an explicit human/AI `pageType` wins.
- Keep Form, Table, Descriptions, Chart, Model, and embedded-page composition in read-only surface
  evidence. A modal/drawer and its inner form/page are one composite surface. A simple confirm or
  toast belongs in the feature's execution description.
- Put ordered page-level use cases in `surface.features`; do not create React Flow nodes for them.
- Use `contains`, `routes`, `opens`, `navigates`, or `custom` transitions. A transition caused by a
  feature must set `sourceFeatureId` to a feature owned by its source surface. A menu route must set
  `sourceMenuItemId` to an item owned by its source menu tree. These fields are mutually exclusive.
  Put the action title in `edge.label`; `edge.presentation` is read-only legacy compatibility and
  new relations derive modal/drawer behavior from the target surface.
- Keep APIs in `implementationResources`; planned dependencies go in
  `feature.implementationResourceIds`. Scanner-observed calls stay read-only in
  `feature.observed.evidence`. Never mix the two. A planned API may omit `binding` until generated.
- Record unresolved dynamic navigation or expressions as diagnostics. Never guess a target.

## Generation Binding

When staging a page, mobile page, React Page, API, or menu:

- Pass `applicationMapNodeId` for page/modal/drawer surfaces.
- Pass `applicationMapMenuItemId` for menu operations; legacy `applicationMapNodeId` remains a
  compatibility fallback only.
- Pass `applicationMapResourceId` for API implementation resources.
- Pass `deviationReason` when the generated resource intentionally differs from the confirmed
  baseline.
- Review baseline warnings before committing. They do not prevent the commit.
- Expect successful resource commits to bind the planned node automatically. A binding conflict
  is a follow-up warning and must not be resolved by overwriting an existing binding silently.
- Offer three realization modes: page only, API only, or one-click node. One-click node must
  validate and stage missing APIs first; stop before page generation if any API fails. Stage all
  resulting artifacts for a single review before committing.

## Safety

- A stage is temporary and revision-bound. Re-read and re-stage after a stale revision error.
- Planning sessions are current-device checkpoints with a 24-hour sliding expiry. Do not treat a
  proposal preview as the formal map or update formal `syncStatus` with runtime AI progress.
- Never mix schema versions in a stage. A v1 map is read/export compatible only; rebuild it through
  the editor before planning v2 changes.
- Do not replace human titles/Markdown, feature order, custom nodes, positions, ignored source
  keys, or custom transitions with scanner output.
- Do not put credentials, tokens, connection strings, or production data samples in Markdown or
  observed metadata.
