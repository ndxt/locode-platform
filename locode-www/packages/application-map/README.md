# Application Map

Pure TypeScript contracts and deterministic helpers for Locode application maps.

Schema v2 is an interface-and-user-function projection rather than a technical resource graph:

- topology contains only `application`, `entry`, `menu`, and `surface` nodes;
- a surface is a `page`, `modal`, or `drawer` and owns ordered `features`;
- a feature is one user intent described as Markdown: trigger → optional API calls → data change →
  component feedback;
- Form, Table, Model, chart, and embedded-page details are scanner-owned component evidence;
- APIs live in `implementationResources` and are referenced by feature evidence, not persisted as
  topology nodes;
- transitions may carry `sourceFeatureId` so the map records which feature opens or navigates to a
  target surface.

The package owns v1/v2 boundary validation, v2 fingerprints and diffs, and non-destructive rescans.
Rescans replace machine-owned `observed` facts while preserving human titles, Markdown, feature
order, manual layout, and manual relationships. The editor runtime accepts v2 only. A v1 state
remains readable/exportable and can be replaced only by an explicit rebuild.
