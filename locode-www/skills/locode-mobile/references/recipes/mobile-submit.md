# Mobile Submit Recipe

Use this for mobile form submit actions.

## Flow

1. Validate the Form using the same `validate` action contract as `locode-page`.
2. Set submit/loading state.
3. Call the target Gateway API with explicit `method` for non-GET APIs.
4. On success, show `Toast`/message-level feedback and navigate back, close overlay, or refresh parent.
5. On error, show `Toast` or `Dialog` depending on severity.
6. Clear loading in `onFinally`.

## Rules

- Submit values come from Form validation result or `Form.events.onFinish` event values.
- Do not put async JavaScript functions in component props.
- For embedded mobile modules, expose a method such as `submitFromDialog` and let the parent call it
  with `callModuleMethod`.
