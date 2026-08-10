# Application Map

Pure TypeScript contract and deterministic helpers for Locode application maps.

The package deliberately does not depend on React, the editor host, or backend clients. It owns:

- the persisted `ApplicationMapState` / `ApplicationMapGraph` contract;
- stable validation and fingerprints;
- graph and baseline diffs;
- non-destructive merge of freshly observed application structure into an editable draft.

User/AI-authored intent lives under `node.spec`. Scanner-owned facts live under
`node.observed`. A rescan may replace `observed`, but must not overwrite `spec`, manual layout, or
manual edges.
