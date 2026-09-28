# Mobile Form Rules

- Long forms must not put the submit button at the bottom of natural content flow. Use a fixed
  bottom action bar or `NavBar.right`, and collect values through `Form.Item.props.name` plus
  `Form.events.onFinish`. If the submit button is outside the `Form`, bind `onClick` to
  `validate(formRef)` and call the submit method with validation values; `htmlType: "submit"` alone
  does not submit a Form from an external fixed action bar.

- A value-collecting `Form.Item` must have exactly one direct value-control child, matching the
  Ant Design Mobile JSX pattern `<Form.Item name="x"><Input /></Form.Item>`. Do not wrap the
  control in `Container`, `Card`, `Space`, `List.Item`, or put multiple controls under one named
  `Form.Item`; otherwise Form cannot inject `value`/`onChange`, so edit hydration and submit values
  will fail. Put helper text in `Form.Item.props.description`/`extra` or in a separate layout-only
  row.

- For small fixed enums such as status, yes/no, or 2-5 options, use `Selector` or `Radio.Group`
  instead of `Picker`. Ant Design Mobile `Picker.children` is a render function, so never put scalar
  display text or label expressions in `Picker.children`.

- Edit forms load detail by `params.<primaryKey>` and assign the fetched record to
  `state.formValues`; use `Form.props.initialValues: "{{ state.formValues }}"` for batch form
  hydration. Do not invent a batch `setFieldsValue` action. For rare single-field patches, use the
  supported `setFormField` action.
