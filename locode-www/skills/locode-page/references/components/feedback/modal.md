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
- `mask`: any; expression; default=true - 遮罩效果（boolean 或 { enabled, blur, closable }）
- `keyboard`: boolean; expression; default=true - 是否支持键盘 esc 关闭
- `closable`: boolean; expression; default=true - 是否显示关闭按钮
- `footer`: any; expression - 支持 null/ReactNode

## Deprecated Props

Do not generate these props in new JSON. They are listed only for migrating existing JSON.

- `destroyOnClose`: boolean; expression; default=false; deprecated; 请使用 destroyOnHidden 替换 - 关闭时销毁 Modal 里的子元素（已废弃）
- `maskClosable`: boolean; expression; default=true; deprecated; 请使用 mask.closable 替换 - 点击蒙层是否允许关闭

## Events

- `onOk`: 点击底部「确定」按钮时触发 Params: event:MouseEvent.
- `onCancel`: 点击「取消」、遮罩关闭或右上角关闭时触发 Params: event:MouseEvent.

## Children

- type: `mixed`
