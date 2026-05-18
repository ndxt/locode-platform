# Modal

Source: `packages/schema/contracts/page`

- category: `feedback`
- runtimeType: `antd.Modal`

## Props

- `open`: boolean; required; expression
- `title`: any; expression
- `width`: any; expression - 支持 number 或 string
- `destroyOnClose`: boolean; expression; default=false
- `maskClosable`: boolean; expression; default=true
- `footer`: any; expression - 支持 null/ReactNode

## Events

- `onOk`: 点击底部「确定」按钮时触发 Params: event:MouseEvent.
- `onCancel`: 点击「取消」、遮罩关闭或右上角关闭时触发 Params: event:MouseEvent.

## Children

- type: `mixed`

