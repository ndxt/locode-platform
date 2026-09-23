---
name: locode-react-page
description: Use when an AI agent is creating Locode React Page TSX drafts for .page.tsx/react-page files after the user explicitly asks for React, TSX, code-page generation, or when a requested page is impractical to express with Locode PageSchema JSON.
---

# Locode React Page

Use this skill to generate Locode React Page TSX source. Default Locode page generation still uses
`locode-page` JSON; use this skill only for explicit TSX/code-page requests or after stating why
JSON PageSchema is impractical for the requested UI.

## Business assistant entry contract

Record the page's purpose and external input names/types/requiredness from the actual host contract.
Reuse existing page metadata and preserve it during edits; do not embed real record IDs or auth
tokens in source. Page accessibility is independent of API data permission. Supply metadata in the
artifact's `content`: `params` holds defaults and `paramsSchema` maps names to native
ContextValueSchema (`kind`, `required`, nested `properties/items`). Keep TSX in `source`.
The published runtime injects the resolved values as `locode.params`; read them there instead of
hardcoding query strings or record IDs. MCP and IDE source edits preserve existing metadata.
Ordinary React page generation remains available without ontology.

Treat `locode.params` as a page-opening initialization input. Preserve the page's existing one-way
state/props and event/action flow: initialize declared defaults through its existing state owner,
then pass values downward. Do not introduce a second component-owned business store, direct DOM
prefill, or a broad effect that reapplies defaults on every render/params object identity change.
Use one initialization transition per opening/record identity, with the existing unsaved-edit
handling. Async option loading must preserve user edits and known dependent values. Existing Form
field collection/validation stays in place; initialization must not save or submit business.

## Output Contract

- File type: `react-page`.
- File suffix: `.page.tsx`.
- Output TSX in `source`; optional JSON `content` carries page metadata. Complex pages may also include a
  React Page project `modules` map.
- The source must export a default React component.
- The component receives host dependencies as props; do not add real imports from `react`, `antd`,
  or `lucide-react`.
- Prefer a single `.page.tsx` file for ordinary forms, lists, dashboards, and API tests.
- For complex TSX pages, use local project modules instead of hiding large code in one file:
  - Main file remains `.page.tsx` and imports modules with relative paths such as
    `import Demo from "./demo"` or `import MapStage from "./map/index"`.
  - Provide module files in the same React Page project as `react-page-module` entries. The runtime
    stores them in `config.modules`, and the editor shows them under `<page name>.modules`.
  - Module keys should be normalized relative paths with extensions, for example
    `./demo.tsx`, `./assets.ts`, `./map/index.tsx`, `./map/shaderMaterial.ts`.
  - Modules are not independent backend pages and should not get menus, page ids, or separate
    publishing. Saving any module repackages the owning React Page project.
  - Relative imports may only reference these local modules. Do not import files from platform
    source packages, repo paths, arbitrary URLs, CSS files, or unbundled npm dependencies.
- External dependencies are opt-in and platform-controlled:
  - Static imports are allowed only for whitelisted CDN ESM packages such as `dayjs`, `echarts`,
    `three`, `d3-geo`, and `gsap`.
  - Script/global SDKs such as Baidu Map GL must use `locode.loadExternal("baidu-map-gl")`.
  - Do not hard-code arbitrary CDN URLs in TSX source.
- For complex visual pages with images, GeoJSON, textures, or other binary/static assets, upload
  assets to the Locode file service first, then reference them with `locode.assetUrl(fileId)`.
- For Locode backend data, prefer existing Gateway APIs through `locode.gateway(apiId, request)`.
  Use `locode.request(path, options)` only for system/file/non-Gateway endpoints. Do not read or
  write auth tokens in TSX source.
- Do not solve complex React Page requests by adding a source package to the platform and importing
  it from TSX. The `.page.tsx` draft itself must contain the page implementation.

Use this shape:

```tsx
type ReactPageProps = {
  React: typeof import('react');
  antd: typeof import('antd');
  icons: typeof import('lucide-react');
  locode: {
    pageId?: string;
    appId?: string;
    apiPrefix?: string;
    config?: { baiduMapAk?: string } & Record<string, unknown>;
    externals?: Record<string, unknown>;
    loadExternal?: (specifier: string) => Promise<unknown>;
    assetUrl?: (fileId: string, mode?: 'preview' | 'download') => string;
    request: <T = unknown>(
      path: string,
      options?: {
        method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
        query?: Record<string, unknown>;
        body?: unknown;
        headers?: Record<string, string>;
      },
    ) => Promise<T>;
    gateway: <T = unknown>(
      apiId: string,
      request?: {
        method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
        query?: Record<string, unknown>;
        body?: unknown;
        headers?: Record<string, string>;
        filename?: string;
      },
    ) => Promise<T>;
  };
};

export default function Page({ React, antd, icons, locode }: ReactPageProps) {
  const { Button, Card, Form, Input, Space, Table, Typography } = antd;
  const { Save } = icons;
  const [rows, setRows] = React.useState<Array<{ key: string; name: string }>>([]);

  return (
    <main style={{ padding: 24 }}>
      <Space orientation="vertical" size={16} style={{ width: '100%' }}>
        <Card title="React Page" variant="borderless">
          <Form
            layout="inline"
            onFinish={(values) =>
              setRows((current) => [{ key: String(Date.now()), name: values.name }, ...current])
            }
          >
            <Form.Item name="name" rules={[{ required: true, message: '请输入名称' }]}>
              <Input placeholder="名称" />
            </Form.Item>
            <Button type="primary" htmlType="submit" icon={<Save size={16} />}>
              保存
            </Button>
          </Form>
        </Card>
        <Card title="列表" variant="borderless">
          <Table
            rowKey="key"
            dataSource={rows}
            columns={[{ title: '名称', dataIndex: 'name' }]}
            pagination={false}
          />
          <Typography.Text type="secondary">pageId: {locode.pageId ?? '-'}</Typography.Text>
        </Card>
      </Space>
    </main>
  );
}
```

## Generation Rules

- Build the real UI directly as React + AntD, not a marketing shell or explanation page.
- Prefer AntD v6-compatible props such as `Space.orientation` and `Card.variant="borderless"`;
  avoid known deprecated props.
- Use lucide icons from `icons` for visible actions when suitable.
- If the user explicitly asks for a third-party package, use only the platform whitelist:
  `dayjs`, `echarts`, `three`, `d3-geo`, `gsap`, and `baidu-map-gl`.
  Prefer built-in AntD/React before adding dependencies.
- For sc-datav-style demo reproduction, write the page implementation directly in the TSX source.
  Upload upstream images/GeoJSON/textures into Locode files first and keep their file ids in an
  `ASSETS` constant. Use `locode.assetUrl(ASSETS.someTexture)` when loading images or JSON.
  For large reproductions, split the copied implementation into visible local modules such as
  `./demo.tsx`, `./assets.ts`, `./map/base.tsx`, and `./map/flyLine.tsx`; do not collapse the whole
  upstream project into a hidden draft blob.
- Do not import `@shenbi/react-page-sc-datav` or any other platform-local demo module from a
  generated page.
- For Baidu Map GL, read the AK from `locode.config?.baiduMapAk` or rely on
  `locode.loadExternal("baidu-map-gl")`; provide a graceful no-AK fallback UI.
- Use stable responsive layouts with `Row`/`Col`, `Space`, `Flex`, `Card`, `Form`, `Table`,
  `Tabs`, `Modal`, or `Drawer` as appropriate.
- Keep business labels, file names, and user-facing text in Chinese unless the user asks otherwise.
- Include simple in-component demo state only when no API/data source is provided.
- When an API/data source is provided, load it with `locode.gateway`, for example:
  `await locode.gateway('f7a17a323784', { method: 'GET', query: { pageNo: 1, pageSize: 20 } })`.
- For ordinary backend Gateway APIs, prefer `locode.gateway(apiId, request)`; it builds
  `/dde/run/{apiId}`, API prefix, auth headers, and query/body serialization. Use
  `locode.request(path, options)` only for non-Gateway system or file endpoints.
- If the requested feature needs Locode metadata, APIs, menus, or workflow files, use the normal
  Locode skills for those artifacts and keep this skill responsible only for the TSX page source.

## Multi-File Project Shape

Use this shape when generating a React Page project with local modules:

```json
{
  "fileType": "react-page",
  "source": "import Demo from './demo';\nexport default function Page(props) { return <Demo {...props} />; }",
  "entry": "index.page.tsx",
  "modules": {
    "./demo.tsx": "export default function Demo({ React, antd, locode }) { return <main />; }",
    "./assets.ts": "export const ASSETS = { map: 'file-id' };"
  }
}
```

In the editor this appears as the main `.page.tsx` plus a sibling `<page name>.modules` folder.
When writing or updating module files through MCP or backend APIs, keep module source in
`config.modules`; when editing visible module files, save the owning main React Page draft.

## Live MCP Mode

When Locode MCP artifact tools are available:

1. Call `context_get` before writing a backend draft.
2. Use `artifact_validate` / `stage` with:
   - `fileType: "react-page"`
   - `source: "<tsx source>"`
   - optional `entry: "index.page.tsx"` and `modules: { "./demo.tsx": "<tsx>", ... }` when the
     page uses local relative imports.
   - `codePageUseCase: "explicit-user-confirmed"` when the user asked for TSX/code.
   - `codePageUseCase: "json-impractical"` when choosing TSX because JSON cannot express the UI.
3. Do not include JSON `content` for a `react-page` artifact.
4. Commit only after the user confirms the staged artifact. One Workspace V2 commit saves the
   draft and file-tree entry and returns `published: false`. Publishing the runtime version is a
   separate operation; a successful draft receipt must not be reported as a release.
5. Use TSX only when the tool schema and workspace host both support React Page files. The default
   embedded Locode workspace supports JSON pages; use `.page.json` there. Restarting that host
   does not add TSX storage support. External clients need a compatible MCP release and the
   explicit code-page use case before staging TSX.

## Validation

- Before staging, inspect the source for a default export and obvious TSX syntax errors.
- If available, validate through MCP; otherwise compile/check in the React Page editor or a local
  preview harness.
- For skill maintenance, run:

```bash
node skills/locode/scripts/validate-skill-content.mjs skills
node scripts/sync-locode-skills.mjs --dry-run
```
