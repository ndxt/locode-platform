# Select

Source: `packages/schema/contracts/page`

- category: `data-entry`
- runtimeType: `antd.Select`

## Props

- `value`: any; expression
- `defaultValue`: any; expression
- `options`: array; expression
- `mode`: enum; expression; enum=multiple | tags
- `placeholder`: string; expression
- `allowClear`: boolean; expression; default=false
- `showSearch`: boolean; expression; default=false
- `disabled`: boolean; expression; default=false
- `style`: object; expression

## Events

- `onChange` Params: value:any, option:any.
- `onSearch` Params: value:string.
- `onClear`

## Children

- type: `none`

## Options and values

- `options[].value` should be a primitive string, number, or boolean by default. Do not use objects
  as values; table cells and text renderers will try to render the selected value and React rejects
  raw objects as children.
- If backend rows are objects, normalize them into `{ label, value }` objects and keep extra fields
  in state or look them up by primitive id.
- Only use object values when `labelInValue` is intentionally enabled and every submit/render path
  handles the object shape.

## Events

- `onChange` Params: value:any, option:any.
- `onSearch` Params: value:string.
- `onClear`

In ActionChain context, `onChange` is a multi-argument event and is exposed as an array:
use `event[0]` for the selected value and `event[1]` for the option. Do not use `event.value`.

## Children

- type: `none`
