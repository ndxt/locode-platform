# Workflow editor

The workflow plugin owns definition/instance rendering, editing, history and backend conversion.
It consumes the pure `@shenbi/workflow-layout` engine shared with external MCP and the built-in agent.
Layout business rules and ELK routing must not be duplicated in this plugin.

## Layout and persistence

- `flow-layout-worker.ts` runs layout/routing in a dedicated worker. The client terminates it on cancellation or timeout. Canvas application checks both a revision and the editable graph snapshot, so an inspector edit, undo, or document replacement wins over late results.
- Normal cards are 136×58; start, end and routing nodes are 32×32 circles. Shared geometry supplies size and perimeter anchors. Compact text sits beside vertical flows and below horizontal flows.
- Canonical `document.layout` and `edge.layout` are presentation metadata. Backend conversion stores them as root and per-transition `editorLayout`. Edge-owned ports are authoritative; hydration reconstructs handles from the current edge ID after publishing remaps IDs.
- Point arrays contain both endpoint anchors. Definition and instance views use the same persisted polyline and label point. Legacy files can derive display paths without entering history or becoming dirty.
- Selected edge segments can be translated on an 8px grid. Pointer cancellation/Escape discard the preview; a completed gesture creates one history action. Port movement and node movement update anchors and reroute after a snapshot check. Explicit full layout resets manual routes; ordinary save does not.
- Existing saved viewports are restored. Initial unsaved views keep at least 70% zoom; the explicit fit action and image export include labels and outer return channels.

## Checks

```sh
pnpm --filter @shenbi/editor-plugin-workflow test
pnpm --filter @shenbi/editor-plugin-workflow type-check
```

Regression coverage includes shared-engine/backend round trips, transition ID remapping,
manual routing, cancellation, delayed workers, topology constraints and lane boundaries.
