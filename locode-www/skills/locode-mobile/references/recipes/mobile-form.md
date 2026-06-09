# Mobile Form Recipe

Use this for mobile create/edit route pages.

## Structure

- `NavBar`: title and optional save action.
- Fixed page shell from `golden-form.md`: `NavBar`, one scrollable form content area, and optional
  fixed bottom action bar.
- `Form`: vertical mobile form, preferably `mode: "card"` for grouped fields.
- `Form.Header`: section title when fields need grouping.
- `Form.Item`: every value control must have `props.name`.
- `Form.Item` field shape: one named item wraps one direct value control. Valid examples:
  `Form.Item -> Input`, `Form.Item -> TextArea`, `Form.Item -> Radio.Group`,
  `Form.Item -> Selector`, `Form.Item -> Switch`, `Form.Item -> DatePicker`. Invalid examples:
  `Form.Item -> Container -> Input`, `Form.Item -> Card -> Input`, or
  `Form.Item -> [Input, Button]`.
- Inputs: choose `Input`, `TextArea`, `Selector`, `Radio.Group`, `Checkbox.Group`, `Switch`,
  `Stepper`, `Slider`, `Rate`, `ImageUploader`, `DatePicker`, `Cascader`, or `Picker` according to
  data type.
- Submit: full-width primary `Button` in a fixed bottom action bar with `SafeArea(bottom)`, or
  `NavBar.right` only for short forms.

## Rules

- Keep fields single-column.
- Do not bind child control `props.value` for fields collected by `Form.Item`; let Form collect values.
- Do not wrap a field control in layout components inside a named `Form.Item`. Use
  `Form.Item.props.description`, `extra`, `childElementPosition`, or a sibling layout-only
  `Form.Item` for helper UI instead.
- Small enum fields such as status `正常/禁用`, yes/no, and 2-5 fixed options should use
  `Selector` or `Radio.Group`, not `Picker`.
- Use `Picker` only for many options, multi-column wheel selection, or cases where the wheel popup is
  the intended interaction. `Picker.children` is a render function in Ant Design Mobile; never put
  scalar display text or expressions there. For ordinary form fields, prefer `Selector`/`Radio.Group`
  or a controlled `Picker` popup without scalar children.
- Use `props.required: true` for simple required fields; use `rules` only for complex validation.
- Hidden required metadata fields must be supplied safely in submit payloads, following `locode-page`.
- Edit mode reads the real business primary key from `params.<primaryKey>` and loads initial values
  from that key. Create mode uses the same page without the primary key.
- Async edit hydration sets `state.formValues` from the detail response and uses
  `Form.props.initialValues: "{{ state.formValues }}"`. Do not generate `setFieldsValue`; it is not
  a supported ActionChain type. Use `setFormField` only for explicit single-field patches.
- Use `Form.events.onFinish` as the normal value capture path. Submit methods should receive
  `event`/validated values explicitly rather than reading child input state.
- Do not place the submit button as the last child inside `Form.children` or a content card for long
  forms; it must remain reachable when fields scroll or the keyboard is open.
- If the fixed bottom submit button is outside the Form subtree, give it `events.onClick` with a
  `validate` action targeting the Form id/ref and call the submit method from `onSuccess` using
  `values`. Do not rely on `htmlType: "submit"` outside the Form.
- On save success, use the supported `message` action and navigate back with a `result` payload:
  `changed: true`, `entity`, `operation`, `primaryKey`, and `patch`. Do not close a parent Popup for
  the default create/edit flow because the default flow is a route page. Use plain `back: true` only
  for cancel/back without data changes.
