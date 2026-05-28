# Popconfirm

Source: `packages/schema/contracts/page`

- category: `feedback`
- runtimeType: `antd.Popconfirm`

## Props

- `cancelButtonProps`: object; expression - 取消按钮 props
- `cancelText`: SchemaNode; default=取消 - 取消按钮文字
- `description`: SchemaNode - 确认内容的详细描述
- `disabled`: boolean; expression; default=false - 是否禁用
- `icon`: SchemaNode - 自定义弹出气泡 Icon 图标
- `okButtonProps`: object; expression - 确认按钮 props
- `okText`: SchemaNode; default=确定 - 确认按钮文字
- `okType`: enum; expression; default=primary; enum=primary | ghost | dashed | link | text | default - 确认按钮类型
- `open`: boolean; expression - 是否显示弹出框
- `defaultOpen`: boolean; default=false - 默认是否显隐
- `showCancel`: boolean; expression; default=true - 是否显示取消按钮
- `title`: SchemaNode - 确认框的描述
- `trigger`: enum; expression; default=click; enum=hover | focus | click | contextMenu - 触发行为
- `placement`: enum; expression; default=top; enum=top | left | right | bottom | topLeft | topRight | bottomLeft | bottomRight | leftTop | leftBottom | rightTop | rightBottom - 气泡弹出位置
- `arrow`: any; expression; default=true - 修改箭头的显示状态

## Events

- `onOpenChange`: 显示隐藏的回调 Params: open:boolean.
- `onConfirm`: 点击确认的回调 Params: e:MouseEvent.
- `onCancel`: 点击取消的回调 Params: e:MouseEvent.

## Children

- type: `node` - 触发元素

## Usage Notes

- Use `Popconfirm` as the default confirmation wrapper for visible row delete and toolbar batch-delete buttons.
- Put the real delete action chain in `events.onConfirm`; the child Button should not directly call the delete method.
- Use `props.disabled` on `Popconfirm` when the child Button is disabled, otherwise users can still open a confirmation bubble from a disabled-looking batch action.
