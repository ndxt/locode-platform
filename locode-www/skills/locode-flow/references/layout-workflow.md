# Standalone workflow layout

Use only for `workflow-flow` definitions, never PageSchema ActionChains or instance data.
Layout may change coordinates and editor metadata. Preserve node/edge IDs, order, endpoints,
names, operation bindings, conditions and workflow declarations.

## Tool contract

`flow_layout` is a pure candidate generator shared by the editor and external/embedded agents:

```js
flow_layout({
  document, // The complete workflow JSON object already read or generated.
  operation: 'optimize',
  scope: { type: 'all' },
  manualRoutes: 'preserve',
});
```

`document` is the actual JSON object, not a string or a file path. Optional `direction` is
`vertical` or `horizontal`. `mainPathEdgeIds` is a presentation hint, never an ELSE/business
default. Do not infer business routing from a condition's truth value.

- `optimize` (default) protects fixed/manual elements and existing coordinates without layout
  ownership metadata. It seeks a better candidate among elements eligible for automatic layout.
- `rearrange` requests fresh positioning within the scope. Fixed elements stay fixed. Use it
  explicitly for new graphs whose placeholder coordinates are not a finished drawing.
- `route` keeps node positions and adjusts eligible edge paths.
- `scope` defaults to `{ "type": "all" }`. A selection is
  `{ "type": "selection", "nodeIds": [...], "groupIds": [...], "stageIds": [...] }`;
  omit unused lists. `stageIds` contains `stageCode` values. Pass the complete graph so the
  engine can retain outside nodes, boundary connections, containers and obstacles.
- `manualRoutes` defaults to `preserve`. Use `reset` only when the requested change includes
  replacing manual routing in this scope. It never unlocks fixed elements. Preserving a manual
  route keeps its interior shape; moving an eligible endpoint node may adapt only that end's
  connector segments. It does not implicitly fix endpoint nodes. If safe adaptation fails, retain
  the original document and report the conflict instead of silently switching the route to auto.

The result includes `document`, `quality`, `version`, `status` (`candidate`, `unchanged` or
`blocked`), `changes` (node/edge/group/stage IDs), `protection` (element ID/kind/reason), and
`metrics.before/after` (area, width, height, crossings, bends, length, local balance, displacement
and score). Report actual changes and remaining constraints; compactness and symmetry cannot
override fixed positions, readability or business invariants. A blocked result is not permission
to clear fixed/manual markers or expand the scope.

## New definitions

1. Build topology and allocate stable IDs. Placeholder coordinates may be zero; do not stage
   that intermediate graph.
2. Call `flow_layout` with `operation: "rearrange"` and `scope: { "type": "all" }`.
3. Use the complete returned document. Resolve blocking diagnostics before staging and review
   crossing/label warnings. Do not remove a business branch to silence a layout issue.
4. Within the authorized creation task, run validate → diff → stage → commit, then independently
   read back and compare business content, element protection metadata and edge geometry.

A candidate is neither a saved draft nor a published version. Readable scrolling is preferable
to a tiny whole-graph overview.

## Existing drawings

For analysis or visual improvement, read the latest complete definition and start with the
default protected optimization. Return a preview with the scope, changed/protected elements and
before/after metrics. Do not automatically commit a candidate or batch-rewrite other drawings
because the engine was upgraded. Apply it only when the user's instructions authorize applying
that layout scope; keep prior authorization and restrictions in force.

Ordinary name/condition/configuration edits preserve positions, manual ports, routes and viewport.
Missing node/group/stage layout metadata is treated as manual for optimization, without adding
markers on read. Never relabel old elements `auto` merely to make optimization move them.
Selection layout leaves unrelated elements and the viewport unchanged. It inherits the document
direction; request a whole-graph rearrangement for a direction change. Inspect diagnostics for
empty/unknown selections, partially selected containers or incompatible fixed constraints.

## Persistence and checks

Element metadata is optional node/group/stage `layout`:
`{ "version": 1, "mode": "auto" | "manual", "fixed": true | false }` (`fixed` is optional).
The backend stores it as `editorLayout` on the corresponding node/group/stage record. Root and
edge geometry use their existing `layout`/`editorLayout` contract. Keep IDs out of layout values
so publishing can remap record identities. See `flow-document-schema.md`.

With a real filesystem, `node <locode-skill-dir>/scripts/validate-locode-json.mjs <path>` runs
the shared definition checks and reports all issues without blocking saving or publication.
Geometry inspection belongs to the layout tool and its existing shared geometry module; it is
not another definition validator. Browser/IndexedDB agents use host checks instead of scripts
against virtual `/workspace`. Inspection completion is not visual or persistence acceptance.

If the tool rejects these options or returns the old result shape, report a connected MCP/Skill
version mismatch. Do not retry with a destructive legacy full-layout call or invent coordinates.
