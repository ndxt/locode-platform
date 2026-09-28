# React Page Project Modules

Keep the main file as `.page.tsx`. Local module keys are normalized relative paths with extensions,
such as `./demo.tsx`, `./assets.ts`, or `./map/index.tsx`; imports may use `./demo` or `./map/index`.
Visible module files use `react-page-module`. They are part of the owning page, never independent
backend pages: do not allocate page ids, menus, or separate publishing for them. Saving a module
repackages its owning React Page project. Do not import repository files, platform packages, CSS,
arbitrary URLs or dependencies outside the platform whitelist.

Use this shape when generating a React Page project with local modules:

```json
{
  "fileType": "react-page",
  "source": "import Demo from './demo';\nexport default function Page(props) { return <Demo {...props} />; }",
  "entry": "index.page.tsx",
  "modules": {
    "./demo.tsx": "export default function Demo({ React, antd, locode }) { return <main />; }",
    "./assets.ts": "export const ASSETS = {}; // Add actual uploaded file ids when needed."
  }
}
```

In the editor this appears as the main `.page.tsx` plus a sibling `<page name>.modules` folder.
When writing or updating module files through MCP or backend APIs, keep module source in
`config.modules`; when editing visible module files, save the owning main React Page draft.
