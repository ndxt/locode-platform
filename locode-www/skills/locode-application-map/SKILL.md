---
name: locode-application-map
description: Plans, reads, validates, stages, and commits Locode application maps when an AI agent needs an application skeleton, recursive menu/page/module/interaction/API relationships, baseline-aware generation constraints, existing-application map completion, or planned-node binding for generated Locode resources.
---

# Locode Application Map

Use the application map as the application-level design contract. Keep human intent in `spec`,
real resource references in `binding`, and scanner facts in read-only `observed`.

## Workflow

1. Call `context_get`. Read `applicationMap.revision`, `baselineVersion`, node count, and drift count.
2. Call `application_map_get` before planning or generating pages, APIs, or menus:
   - Omit `nodeIds` for the full graph.
   - Pass `nodeIds` and a small `depth` for a focused neighborhood.
   - Set `includeBaseline:true` only when the confirmed snapshot is needed.
3. Preserve node ids, custom relations, manual positions, and existing `spec` text when modifying a
   map. Add planning nodes with `syncStatus:"planned"` and no fabricated binding.
4. Call `application_map_validate` and resolve all errors. Treat
   `MAP_BASELINE_DEVIATION` as a soft warning that requires an explicit business reason, not as a
   hard blocker.
5. Call `application_map_stage` with the current `expectedRevision`. Present its structured diff
   and diagnostics to the user.
6. Call `application_map_commit` only after explicit confirmation. Never use MCP tools to confirm
   a baseline; baseline confirmation remains a human editor action.

## Modeling Rules

- Model `application -> entry -> menu -> page -> module` with recursive interaction children.
- Use interaction nodes with `interactionKind` `modal`, `drawer`, or `confirm`.
- Use `contains`, `routes`, `opens`, `embeds`, `navigates`, `calls`, or `custom` edges. Cycles and
  shared targets are valid; never force the graph into a tree.
- Keep ordinary controls and layout containers inside module field/implementation descriptions.
  Create module nodes only for semantic business blocks such as forms, tables, detail sections,
  tabs, statistics, charts, or nested pages.
- Persist API nodes but allow them to remain folded. Do not duplicate one API node for repeated
  calls to the same real API.
- Record unresolved dynamic navigation or expressions as diagnostics. Never guess a target.

## Generation Binding

When staging a page, mobile page, React Page, API, or menu that realizes a planned node:

- Pass `applicationMapNodeId` on the artifact or menu operation.
- Pass `deviationReason` when the generated resource intentionally differs from the confirmed
  baseline.
- Review baseline warnings before committing. They do not prevent the commit.
- Expect successful resource commits to bind the planned node automatically. A binding conflict
  is a follow-up warning and must not be resolved by overwriting an existing binding silently.

## Safety

- A stage is temporary and revision-bound. Re-read and re-stage after a stale revision error.
- Do not replace manual `spec`, custom nodes, positions, ignored source keys, or custom edges with
  scanner output.
- Do not put credentials, tokens, connection strings, or production data samples in node specs or
  observed metadata.
