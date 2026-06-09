# Mobile Submit Recipe

Use this for mobile form submit actions.

## Flow

1. Validate the Form using the same `validate` action contract as `locode-page`.
2. Set submit/loading state.
3. Call the target Gateway API with explicit `method` for non-GET APIs.
4. On success, show `message` feedback and navigate back for route forms with `result.changed`.
   Close overlay only for the explicit short-popup exception.
5. On error, use `message` for normal failures or `confirm`/a state-controlled `Dialog` component
   for blocking confirmation flows.
6. Clear loading in `onFinally`.

## Rules

- Submit values come from Form validation result or `Form.events.onFinish` event values.
- Do not put async JavaScript functions in component props.
- Do not place the submit button at the bottom of long `Form.children`. Use the fixed bottom action
  bar from `golden-form.md`, and trigger submit/validate from there.
- If the fixed bottom submit button is outside the `Form`, use:
  `Button.events.onClick -> validate(formRef).onSuccess -> callMethod(handleSubmit, { values })`.
  `htmlType: "submit"` alone only works for a native submit button inside the Form subtree.
- The submit button should be `block`, `size: "large"`, show loading during submit, and sit above
  `SafeArea(position="bottom")` when it is in the bottom action bar.
- For embedded mobile modules, expose a method such as `submitFromDialog` and let the parent call it
  with `callModuleMethod`.
- Default create/edit form pages navigate back after successful submit with a result payload:
  `changed: true`, `entity`, `operation`, `primaryKey`, and `patch`. Cached parent pages keep route
  state/scroll and refresh only from `lifecycle.onShow` when this result indicates data changed.
