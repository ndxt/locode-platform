# Golden Mobile Form Pattern

Use this as the default route page pattern for mobile create/edit pages and PC form conversions.

## Page Skeleton

- Root `Container`: full-height column (`height: "100dvh"` or `"100vh"`, `overflow: "hidden"`) with
  `background: "#f5f5f5"`.
- Leading `SafeArea(position="top")` + fixed `NavBar` (or `*-header` row `Container`): placed as the
  first direct children of the root `Container` so standalone H5 renders the header while
  `mobile-shell` automatically strips it and uses the native navigation bar. Back uses
  `{ "type": "navigate", "back": true }`.
- Scroll zone: one flex child with `overflow: "auto"` containing `Form` sections.
- Fixed bottom action bar: outside the scroll zone, with a block primary `Button`, `12px` bottom
  padding, and `SafeArea(position="bottom")`.

## Form Capture

- Every value control must be wrapped by `Form.Item` with `props.name`.
- A named `Form.Item` must contain exactly one direct value-control child, for example
  `Form.Item -> Input`, `Form.Item -> Radio.Group`, `Form.Item -> Selector`, or
  `Form.Item -> DatePicker`. Do not insert `Container`, `Card`, `Space`, `List.Item`, or multiple
  sibling controls between `Form.Item` and the field control. Ant Design Mobile injects
  `value`/`onChange` only into the single direct child.
- Do not bind child control `props.value` for fields collected by `Form.Item`.
- Submit values come from `Form.events.onFinish` event values or the validation result, never from
  ad-hoc input state.
- Use `Form.props.initialValues` for edit defaults; when async detail data arrives, update the form
  by setting `state.formValues`; the runtime Form binder syncs changed `initialValues` into fields.
  Do not generate unsupported batch actions such as `setFieldsValue`.
- Use `Selector` or `Radio.Group` for short fixed enums. Reserve `Picker` for many-option or
  multi-column wheel selection, and never put scalar label text in `Picker.children`.
- Edit pages accept the real business primary key in `params`/`paramsSchema`, load detail data from
  that key, and reuse the same page for create mode when the key is absent.

## Submit Placement

- Do not place the primary submit button as the last child inside a long `Form` or content `Card`.
  It will be pushed below the viewport and keyboard.
- The default submit button is in the fixed bottom action bar with `block: true`, `size: "large"`,
  loading state, and safe-area padding.
- A submit button outside `Form.children` must have an `onClick` action chain that runs
  `validate(formRef)` and then calls the submit method with `values`; `htmlType: "submit"` is not
  sufficient outside the Form subtree.
- For very short forms, `NavBar.right` may submit, but keep a reachable bottom action when the form
  can grow past one screen.

## Validation And Feedback

- Use `props.required: true` for simple required fields and `rules` for complex constraints.
- Disable or show loading on submit while the gateway call is running.
- On success, use the supported `message` action for feedback, then navigate back with a return
  result. The result must include `changed: true`, the real `entity`, `operation`
  (`create`/`update`), `primaryKey`, and a small `patch` from submitted values or the saved response.
  Parent cached pages use `lifecycle.onShow` to refresh only when this result is present.
  Plain `{ "type": "navigate", "back": true }` is only for cancel/back without data changes.
  On severe failure, use `confirm` or a state-controlled `Dialog` component.
- Do not generate multi-field create/edit forms in `Popup` by default. Use `Popup` only for one or
  two transient fields that are local to the current list.
