# Table — Usage

## Column render

- `props.columns[].render` must be a PageSchema node object such as `{ "component": "Space", ... }`.
  Do not generate stringified render functions like `"{{ function(text, record) { ... } }}"`; the
  engine strips non-node column renders.
- Render context exposes `text`, `record`, `item`, and `index`.
- Editable cell controls inside column renderers must be wrapped by `Form.Item` with a concrete
  `props.name` path, for example `["details", "{{ index }}", "applyBlankCertNum"]`.
- Operation columns titled `操作` must include a render node, `fixed: "right"`, and a stable `width`.
