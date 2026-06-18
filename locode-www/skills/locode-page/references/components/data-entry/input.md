# Input

Source: `packages/schema/contracts/page`

- category: `data-entry`
- runtimeType: `antd.Input`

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

## TextArea

Desktop pages use Ant Design's nested textarea component:

```json
{
  "id": "input-remark",
  "component": "Input.TextArea",
  "props": {
    "placeholder": "请输入备注",
    "autoSize": { "minRows": 3, "maxRows": 6 }
  }
}
```

Do not use standalone `component: "TextArea"` in desktop pages. Standalone `TextArea` belongs to
the mobile component contracts and renders as an unknown component in desktop page runtime.
