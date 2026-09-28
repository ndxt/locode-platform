# Input — Usage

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
