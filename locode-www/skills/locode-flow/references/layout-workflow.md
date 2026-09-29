# Standalone workflow layout

Use only for `workflow-flow` definitions, never PageSchema ActionChains. Layout changes node
coordinates and editor metadata; node/edge IDs, order, endpoints, names, operation bindings and
condition expressions remain business data and must stay unchanged during relayout.

## New definition or requested relayout

1. Build the actual topology and allocate stable IDs. Temporary numeric positions may all be
   zero before layout; do not stage that intermediate graph.
2. Call `flow_layout` with `{ document, direction?: "vertical" | "horizontal",
mainPathEdgeIds?: [...] }`. It returns `{ document, quality, version }` and performs no project
   write. Pass the full workflow document, including existing groups/stages when applicable.
3. Use the complete returned document. Resolve node overlap and edges crossing node bodies
   before staging. Review crossing/label warnings; zero crossings are not possible for every
   graph. Do not silence a diagnostic by deleting a condition or business path.
4. Run `artifact_validate` → `artifact_diff` → `artifact_stage` → authorized `artifact_commit`.
   Read the saved definition independently and compare business invariants plus layout metadata.
   A successful layout call is not a saved draft or a published version.

The engine keeps a clear main path, separate branch regions and outer return channels. Prefer
readable scrolling over forcing a large graph into one tiny overview. Choose direction from the
existing document or user request. `mainPathEdgeIds` is an optional presentation hint identifying
connected edges; it does not choose ELSE or change runtime routing. Do not guess the main business
outcome by reading an expression's truth value.

## Existing drawings and manual adjustments

Retain saved positions, ports, edge layout and viewport for ordinary property/condition edits.
Only an explicit relayout resets manual geometry. Endpoints stay attached to nodes; orthogonal
segment drags move a horizontal segment vertically or a vertical segment horizontally. The editor
supports undo and restoring an individual edge to automatic routing.

Store geometry in optional root `layout` and edge `layout`, not in node/edge business properties.
The backend codec stores root and per-transition `editorLayout`; per-edge anchors contain no
embedded node or edge IDs, so publication may remap IDs safely. See `flow-document-schema.md`.

## Local/offline checks

With a real filesystem, `node scripts/validate-flow-json.mjs <path>` runs the bundled shared
geometry checker as well as topology checks. For an existing document audit use `--existing` to
report geometry as warnings while still enforcing topology. Web/IndexedDB agents use `flow_layout`
and artifact validation; they do not run filesystem scripts against virtual `/workspace`.

If `flow_layout` is unavailable, report the tool/version mismatch and leave generation unsubmitted
until the matching local MCP/Skill bundle is connected. Do not replace the shared engine with
manually guessed coordinates or claim visual acceptance from structural validation alone.
