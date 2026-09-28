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
