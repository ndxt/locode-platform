# Application Map

Pure TypeScript contracts and deterministic helpers for Locode application maps.

Schema v2 is an interface-and-user-function projection rather than a technical resource graph:

- topology contains `application`, `entry`, one `menu` tree per entry, and `surface` nodes;
- menu items are an ordered flat tree (`parentItemId`) inside the menu node; `routes` edges use
  `sourceMenuItemId` to connect a page to the exact item;
- a surface is a `page`, `modal`, or `drawer` and owns ordered `features`;
- a feature is one user intent described as Markdown: trigger → optional API calls → data change →
  component feedback;
- Form, Table, Model, chart, and embedded-page details are scanner-owned component evidence;
- APIs live in `implementationResources` and are referenced by feature evidence, not persisted as
  topology nodes;
- transitions may carry either `sourceFeatureId` or `sourceMenuItemId` (never both), so the map
  records the exact feature or menu item that caused navigation.

The package owns v1/v2 boundary validation, v2 fingerprints and diffs, and non-destructive rescans.
Rescans replace machine-owned `observed` facts while preserving human titles, Markdown,
feature/menu-item order, hierarchy, manual layout, and manual relationships. Early v2 graphs with
one topology node per menu item are deterministically normalized into menu trees at the draft and
baseline boundary without changing revision. The editor runtime accepts v2 only. A v1 state remains
readable/exportable and can be replaced only by an explicit rebuild.
