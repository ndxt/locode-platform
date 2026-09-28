# Form.Item — Usage

## Editable Table cells

- In a Table column `render`, wrap editable controls with a named `Form.Item`; otherwise AntD Form
  cannot collect, validate, reset, or submit the cell value.
- Use array paths for row-scoped values, for example
  `["details", "{{ index }}", "applyBlankCertNum"]`.
- Set `preserve: false` for removable detail rows so deleted rows do not leave stale form values.
- Set `style: { "marginBottom": 0 }` in table cells so validation help text does not add extra row
  spacing.
- If `rules` contains `{ "required": true }`, custom validators should return
  `Promise.resolve()` for empty values and only validate cross-field constraints. Do not reject the
  same empty value with the same message twice unless `validateFirst: true` is intentionally set.
