# Button — Usage

## Icon

`props.icon` is a SchemaNode, not a string. Use the `Icon` component with an Ant Design icon name:

```json
{
  "id": "btn-add",
  "component": "Button",
  "props": {
    "type": "primary",
    "icon": {
      "id": "icon-add",
      "component": "Icon",
      "props": { "name": "PlusOutlined" }
    }
  },
  "children": "添加"
}
```

Do not write `"icon": "PlusOutlined"`; the runtime treats it as plain text and renders
`PlusOutlined 添加`.
