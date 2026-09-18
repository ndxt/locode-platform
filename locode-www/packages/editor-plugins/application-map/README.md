# Application Map Editor Plugin

Application-level interface and user-function map for the Locode shell. It replaces the built-in
`sitemap` placeholder with a virtualized outline, large-graph workbench, and two-level inspector.

`createApplicationMapPlugin({ showWorkbench: false })` disables the activity, sidebar, workbench,
inspector and user-facing commands, including the builtin sitemap placeholder. The hidden plan-session
bridge remains callable and existing map data is preserved. The host filters old map tabs on restore.

The v2 canvas displays application/entry/menu-tree/surface topology. Each entry owns one menu card;
its editable items form a flat ordered tree and each routable row has one source port. Each surface
has a fixed-size card with an ordered feature list and each feature row likewise has one source port.
Selecting a menu item or feature exposes its title and Markdown description. Both use incremental
patches for add, remove, rename, hierarchy and ordering changes.
Scanner evidence and implementation resources remain read-only. Expanding implementation
dependencies projects only that feature's API cards and cables into React Flow temporarily; those
items never enter persistence, history, layout, or baseline state. Canvas2D remains the only visible
formal-edge layer during hover and selection; React Flow contributes only transparent hit paths,
preview cables and reconnect interaction, all using the same Bézier/port geometry.

Modal and drawer surfaces are persisted as independent composite surfaces. Their embedded form,
detail, or nested-page content stays in the surface composition/evidence instead of becoming a
second topology node.

One map per application is persisted through `/app/module/applicationMap/{applicationId}`. Existing
v1 maps open in a guarded export/rebuild screen. Rebuild scans and saves a fresh v2 graph with
`replaceLegacy:true`; failed scanning or saving leaves the server's v1 state unchanged.
