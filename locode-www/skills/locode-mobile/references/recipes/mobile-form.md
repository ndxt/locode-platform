# Mobile Form Recipe

Use this for mobile create/edit route pages.

## Structure

- `NavBar`: title and optional save action.
- Fixed page shell from `golden-form.md`: `NavBar`, one scrollable form content area, and optional
  fixed bottom action bar.
- `Form`: vertical mobile form, preferably `mode: "card"` for grouped fields.
- `Form.Header`: section title when fields need grouping.
- `Form.Item`: every value control must have `props.name`.
- Inputs: choose `Input`, `TextArea`, `Picker`, `DatePicker`, `Cascader`, `Selector`, `Radio.Group`,
  `Checkbox.Group`, `Switch`, `Stepper`, `Slider`, `Rate`, or `ImageUploader` according to data type.
- Submit: full-width primary `Button` in a fixed bottom action bar with `SafeArea(bottom)`, or
  `NavBar.right` only for short forms.

## Rules

- Keep fields single-column.
- Do not bind child control `props.value` for fields collected by `Form.Item`; let Form collect values.
- Use `props.required: true` for simple required fields; use `rules` only for complex validation.
- Hidden required metadata fields must be supplied safely in submit payloads, following `locode-page`.
- Edit mode reads the real business primary key from `params.<primaryKey>` and loads initial values
  from that key. Create mode uses the same page without the primary key.
- Use `Form.events.onFinish` as the normal value capture path. Submit methods should receive
  `event`/validated values explicitly rather than reading child input state.
- Do not place the submit button as the last child inside `Form.children` or a content card for long
  forms; it must remain reachable when fields scroll or the keyboard is open.
- On save success, show `Toast` and navigate back. Do not close a parent Popup for the default
  create/edit flow because the default flow is a route page.
