# Button

Source: `packages/schema/contracts/page`

- category: `general`
- runtimeType: `antd.Button`

## Props

- `type`: enum; expression; default=default; enum=primary | default | dashed | text | link - 按钮类型
- `color`: enum; expression; default=default; enum=default | primary | danger | blue | purple | cyan | green | magenta | pink | red | orange | yellow | volcano | geekblue | lime | gold - 按钮颜色，配合 variant 使用
- `variant`: enum; expression; default=outlined; enum=outlined | dashed | solid | filled | text | link - 按钮变体样式，配合 color 使用
- `size`: enum; expression; default=middle; enum=large | middle | small - 按钮尺寸
- `danger`: boolean; expression; default=false - 是否启用危险样式，常用于删除、取消等高风险操作
- `ghost`: boolean; expression; default=false - 是否启用幽灵按钮样式，通常用于深色或图片背景
- `loading`: boolean; expression; default=false - 是否显示加载状态，支持绑定布尔表达式
- `disabled`: boolean; expression; default=false - 是否禁用按钮，支持绑定布尔表达式
- `block`: boolean; expression; default=false - 是否将按钮宽度撑满父容器
- `shape`: enum; expression; default=default; enum=default | circle | round | square - 按钮形状
- `htmlType`: enum; default=button; enum=button | submit | reset - 原生 button 的 type 属性
- `href`: string; expression - 点击后跳转的链接地址
- `target`: enum; expression; enum=\_self | \_blank | \_parent | \_top - 链接打开方式
- `icon`: SchemaNode - 按钮图标节点
- `iconPlacement`: enum; expression; default=start; enum=start | end - 按钮图标位置
- `autoInsertSpace`: boolean; expression; default=true - 两个中文字符之间是否自动插入空格
- `className`: string; expression - 按钮类名
- `rootClassName`: string; expression - 按钮根节点类名
- `classNames`: object; expression - 语义化 DOM 类名
- `styles`: object; expression - 语义化 DOM 样式
- `style`: object; expression - 按钮样式对象

## Events

- `onClick`: 点击按钮 Params: event:MouseEvent.

## Children

- type: `mixed` - 按钮文本或子节点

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
