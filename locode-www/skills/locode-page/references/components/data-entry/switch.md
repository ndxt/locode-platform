# Switch

Source: `packages/schema/contracts/page`

- category: `data-entry`
- runtimeType: `antd.Switch`

## Props

- `autoFocus`: boolean; expression; default=false - 组件自动获取焦点
- `checked`: boolean; expression - 指定当前是否选中
- `checkedChildren`: SchemaNode - 选中时的内容
- `defaultChecked`: boolean; default=false - 初始是否选中
- `disabled`: boolean; expression; default=false - 是否禁用
- `loading`: boolean; expression; default=false - 加载中
- `size`: enum; expression; default=default; enum=default | small - 开关大小
- `unCheckedChildren`: SchemaNode - 非选中时的内容

## Events

- `onChange`: 变化时的回调函数 Params: checked:boolean, event:MouseEvent.
- `onClick`: 点击时的回调函数 Params: checked:boolean, event:MouseEvent.

## Children

- type: `none`

