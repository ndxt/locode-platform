# Table — Usage

## Column render

- `props.columns[].render` must be a PageSchema node object such as `{ "component": "Space", ... }`.
  Do not generate stringified render functions like `"{{ function(text, record) { ... } }}"`; the
  engine strips non-node column renders.
- Render context exposes `text`, `record`, `item`, and `index`.
- Editable cell controls inside column renderers must be wrapped by `Form.Item` with a concrete
  `props.name` path, for example `["details", "{{ index }}", "applyBlankCertNum"]`.
- For action columns, use a SchemaNode renderer for actual buttons. Fixed positioning/width are
  layout choices, not requirements inferred from a column title.
