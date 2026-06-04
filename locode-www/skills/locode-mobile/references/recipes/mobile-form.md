# Mobile Form Recipe

Use this for mobile create/edit forms.

## Structure

- `NavBar`: title and optional save action.
- `Form`: vertical mobile form.
- `Form.Header`: section title when fields need grouping.
- `Form.Item`: every value control must have `props.name`.
- Inputs: choose `Input`, `TextArea`, `Picker`, `DatePicker`, `Cascader`, `Selector`, `Radio.Group`,
  `Checkbox.Group`, `Switch`, `Stepper`, `Slider`, `Rate`, or `ImageUploader` according to data type.
- Submit: full-width primary `Button` or `NavBar.right` action.

## Rules

- Keep fields single-column.
- Do not bind child control `props.value` for fields collected by `Form.Item`; let Form collect values.
- Use `props.required: true` for simple required fields; use `rules` only for complex validation.
- Hidden required metadata fields must be supplied safely in submit payloads, following `locode-page`.
