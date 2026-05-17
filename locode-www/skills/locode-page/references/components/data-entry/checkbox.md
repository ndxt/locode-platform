# Checkbox

Source: `packages/schema/contracts/page`

- category: `data-entry`
- runtimeType: `antd.Checkbox`

## Props

- `checked`: boolean; expression - 指定当前是否选中
- `defaultChecked`: boolean; default=false - 初始是否选中
- `disabled`: boolean; expression; default=false - 是否禁用
- `indeterminate`: boolean; expression; default=false - 设置 indeterminate 状态，只负责样式控制
- `value`: any; expression - 根据 value 进行比较，判断是否选中

## Events

- `onChange`: 变化时的回调函数 Params: e:CheckboxChangeEvent.

## Children

- type: `text` - 复选框文本

