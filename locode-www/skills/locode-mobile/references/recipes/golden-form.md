# Golden Mobile Form Pattern

Use this as the default pattern for mobile create/edit pages and PC form conversions.

## Page Skeleton

- Root `Container`: full-height column with `background: "#f5f5f5"`.
- Fixed `NavBar`: title/back and optional lightweight save action for short forms.
- Scroll zone: one flex child with `overflow: "auto"` containing `Form` sections.
- Fixed bottom action bar: outside the scroll zone, with a block primary `Button` and
  `SafeArea(position="bottom")`.

## Form Capture

- Every value control must be wrapped by `Form.Item` with `props.name`.
- Do not bind child control `props.value` for fields collected by `Form.Item`.
- Submit values come from `Form.events.onFinish` event values or the validation result, never from
  ad-hoc input state.
- Use `Form.props.initialValues` for edit defaults; when async detail data arrives, update the form
  through the established runtime/form pattern instead of writing display-only values into children.

## Submit Placement

- Do not place the primary submit button as the last child inside a long `Form` or content `Card`.
  It will be pushed below the viewport and keyboard.
- The default submit button is in the fixed bottom action bar with `block: true`, `size: "large"`,
  loading state, and safe-area padding.
- For very short forms, `NavBar.right` may submit, but keep a reachable bottom action when the form
  can grow past one screen.

## Validation And Feedback

- Use `props.required: true` for simple required fields and `rules` for complex constraints.
- Disable or show loading on submit while the gateway call is running.
- On success, use `Toast`/message-level feedback and navigate back, refresh parent, or close the
  popup. On severe failure, use `Dialog`.
