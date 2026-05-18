# InputNumber

Source: `packages/schema/contracts/page`

- category: `data-entry`
- runtimeType: `antd.InputNumber`

## Props

- `addonAfter`: SchemaNode - 带标签的 input，设置后置标签
- `addonBefore`: SchemaNode - 带标签的 input，设置前置标签
- `autoFocus`: boolean; expression; default=false - 自动获取焦点
- `bordered`: boolean; expression; default=true - 是否有边框
- `controls`: any; expression; default=true - 是否显示增减按钮
- `decimalSeparator`: string; expression - 小数点
- `defaultValue`: number - 默认值
- `disabled`: boolean; expression; default=false - 是否禁用
- `formatter`: function - 指定输入框展示值的格式
- `keyboard`: boolean; expression; default=true - 是否启用键盘快捷行为
- `max`: number; expression - 最大值
- `min`: number; expression - 最小值
- `parser`: function - 指定从 formatter 里转换回数字的方式
- `placeholder`: string; expression - 输入框提示文字
- `precision`: number; expression - 数值精度
- `readOnly`: boolean; expression; default=false - 是否只读
- `size`: enum; expression; enum=large | middle | small - 输入框大小
- `status`: enum; expression; enum=error | warning - 校验状态
- `step`: number; expression; default=1 - 每次改变步数
- `stringMode`: boolean; expression; default=false - 字符值模式
- `value`: number; expression - 当前值

## Events

- `onChange`: 值变化时的回调 Params: value:number | null.
- `onPressEnter`: 按下回车的回调 Params: e:KeyboardEvent.
- `onStep`: 点击上下箭头的回调 Params: value:number, info:object.

## Children

- type: `none`

