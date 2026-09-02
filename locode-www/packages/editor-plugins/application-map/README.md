# Application Map Editor Plugin

Application-level interface and user-function map for the Locode shell. It replaces the built-in
`sitemap` placeholder with a virtualized outline, large-graph workbench, and two-level inspector.

The v2 canvas displays application/entry/menu/surface topology. Each surface has fixed-size cards
with an ordered feature list; selecting a feature exposes only its title and Markdown description.
Features can be added, removed, or reordered by drag-and-drop through incremental feature patches.
Scanner evidence and implementation resources remain read-only. Expanding implementation
dependencies projects only that feature's API cards and cables into React Flow temporarily; those
items never enter persistence, history, layout, or baseline state.

One map per application is persisted through `/app/module/applicationMap/{applicationId}`. Existing
v1 maps open in a guarded export/rebuild screen. Rebuild scans and saves a fresh v2 graph with
`replaceLegacy:true`; failed scanning or saving leaves the server's v1 state unchanged.
