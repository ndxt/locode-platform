# Picker — Usage

- `Picker.children` is a render function in Ant Design Mobile, not a plain display slot.
  Do not put scalar text, `{{ valueLabel }}`, or ordinary SchemaNode content in `children`.
- For small enum form fields with 2–5 fixed options, use `Selector` or `Radio.Group`.
- When Picker is needed, omit `children` and control `props.visible` from page state.
