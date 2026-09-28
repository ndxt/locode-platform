# Modal

Source: `packages/schema/contracts/page`

- category: `feedback`
- runtimeType: `antd.Modal`

## Props

- `open`: boolean; required; expression
- `title`: any; expression
- `width`: any; expression - 支持 number 或 string
- `centered`: boolean; expression; default=false - 垂直居中展示弹窗
- `destroyOnHidden`: boolean; expression; default=false - 关闭时销毁 Modal 里的子元素（隐藏时）
- `maskClosable`: boolean; expression; default=true
- `footer`: any; expression - 支持 null/ReactNode

## Deprecated Props

Do not generate these props in new JSON. They are listed only for migrating existing JSON.

- `destroyOnClose`: boolean; expression; default=false; deprecated; 请使用 destroyOnHidden 替换 - 关闭时销毁 Modal 里的子元素（已废弃）

## Events

- `onOk`: 点击底部「确定」按钮时触发 Params: event:MouseEvent.
- `onCancel`: 点击「取消」、遮罩关闭或右上角关闭时触发 Params: event:MouseEvent.

## Children

- type: `mixed`
