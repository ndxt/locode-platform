# Input

Source: `packages/schema/contracts/page`

- category: `data-entry`
- runtimeType: `antd.Input`

Before generating with this contract, read [Usage rules](skill://locode-page/references/usage/data-entry/input.md).

## Props

- `value`: any; expression
- `defaultValue`: any; expression
- `placeholder`: string; expression
- `allowClear`: boolean; expression; default=false
- `disabled`: boolean; expression; default=false
- `maxLength`: number; expression
- `type`: enum; expression; default=text; enum=text | password | search | email | number | url

## Events

- `onChange` Params: event:ChangeEvent<HTMLInputElement>.
- `onPressEnter` Params: event:KeyboardEvent.

## Children

- type: `none`
