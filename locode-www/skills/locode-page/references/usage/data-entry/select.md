# Select — Usage

## Options and values

- `options[].value` should be a primitive string, number, or boolean by default. Do not use objects
  as values; table cells and text renderers will try to render the selected value and React rejects
  raw objects as children.
- If backend rows are objects, normalize them into `{ label, value }` objects and keep extra fields
  in state or look them up by primitive id.
- Only use object values when `labelInValue` is intentionally enabled and every submit/render path
  handles the object shape.

`onChange` is a multi-argument event: use `event[0]` for the selected value and
`event[1]` for the option in ActionChains. Do not use `event.value`.
