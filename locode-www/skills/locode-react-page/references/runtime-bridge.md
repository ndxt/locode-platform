# React Page Runtime Bridge

The `.page.tsx` implementation exports a default React component receiving `React`, `antd`, `icons`
(lucide), and `locode` as props. Do not add runtime imports from `react`, `antd`, or `lucide-react`.
Type-only `typeof import(...)` declarations are not runtime imports.

Use React + AntD for the requested business UI. Prefer v6-compatible props such as
`Space.orientation` and `Card.variant="borderless"`; use stable responsive Row/Col, Space, Flex,
Card, Form, Table, Tabs, Modal or Drawer layouts. Business labels and filenames remain Chinese
unless requested otherwise. Include demo state only when no real API/data source was provided.

## Data and inputs

- Read host inputs from `locode.params`; preserve actual metadata and initialize existing state once
  per opening/record identity. Read `page-input.md` before defining or changing inputs/prefill.
- Use `locode.gateway(apiId, { method, query, body, headers, filename })` for Gateway APIs with a
  resolved real API id. It supplies `/dde/run/{apiId}`, prefix, auth and serialization.
- Use `locode.request(path, { method, query, body, headers })` for system/file/non-Gateway endpoints.
- Never read, embed, or rewrite auth tokens in source. Page access is separate from API data access.
- Use existing requirements, contracts and runtime API results; do not invent response fields.

## Scope

Keep an ordinary form/list/dashboard/API test in one source file. If complexity needs modules, read
`project-modules.md`. For approved external SDKs, images, GeoJSON or textures, read
`external-assets.md`. Relative imports may reference only the page's declared project modules.
Do not import platform source packages, repository paths, arbitrary URLs, CSS or unbundled dependencies;
do not create a platform package to implement a generated page.

For a starting example only, read `examples/basic.page.tsx`; replace its demo state with actual data
when an API is provided. Do not load it for a small edit to an existing implementation.
Other required DB/API/menu/workflow artifacts belong to their own Locode skills.

## Optional application workspace bridge

`locode.navigate(to, {replace?})` uses the host route adapter, including ordinary single-page
navigation. Object targets can add the workspace navigation metadata documented in
[workspace tabs](skill://locode-page/references/workspace-tabs.md). Do not import react-router-dom
or read/write window.location/history to implement application tabs.

In a tab, `locode.workspace` supplies `instanceId`, `onRefresh(handler)`, `refreshTabs(target?)`,
`setTitle(string)` and `setDirty(boolean)`. It is absent in a single-page/direct host; feature-detect
it. `onRefresh` returns an unregister callback. Register in an effect and include the latest query
callback in the effect dependencies so current filters/page/sorter are used:

```tsx
React.useEffect(() => locode.workspace?.onRefresh(query), [locode.workspace, query]);
React.useEffect(() => { locode.workspace?.setTitle('合同 ' + contractName); }, [locode.workspace, contractName]);
React.useEffect(() => { locode.workspace?.setDirty(hasChanges); }, [locode.workspace, hasChanges]);
// Only after the write succeeds:
await locode.workspace?.refreshTabs('opener');
```

`refreshTabs` resolves scheduling with `{accepted, unsupported, missing}`; it does not wait for a
hidden receiver to activate. Targets are opener, {key}, or {pageId}. Keep query refresh independent
from component initialization. Clear dirty only after save/discard. Each instance owns its state,
module execution and handlers; do not store page drafts in shared window/localStorage singletons.
