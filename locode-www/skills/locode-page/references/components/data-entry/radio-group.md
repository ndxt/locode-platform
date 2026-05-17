# Radio.Group

Source: `packages/schema/contracts/page`

- category: `data-entry`
- runtimeType: `antd.Radio.Group`

## Props

- `buttonStyle`: enum; expression; default=outline; enum=outline | solid - RadioButton 的风格样式
- `defaultValue`: any - 默认选中的值
- `disabled`: boolean; expression; default=false - 是否禁用
- `name`: string; expression - RadioGroup 下所有 input[type="radio"] 的 name 属性
- `optionType`: enum; expression; default=default; enum=default | button - 用于设置 Radio options 类型
- `options`: array; expression - 以配置形式设置子元素
- `size`: enum; expression; enum=large | middle | small - 大小
- `value`: any; expression - 用于设置当前选中的值

## Events

- `onChange`: 变化时的回调函数 Params: e:RadioChangeEvent.

## Children

- type: `nodes` - Radio 列表

