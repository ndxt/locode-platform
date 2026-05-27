# Form.Item

Source: `packages/schema/contracts/page`

- category: `data-entry`
- runtimeType: `antd.Form.Item`

## Props

- `name`: any; expression - 字段路径，支持 string 或 string[]；包裹 Input、Select、DatePicker 等需要被 Form 收集的控件时必须设置
- `id`: string; expression - 字段 DOM id
- `label`: any; expression - 标签文本或自定义内容
- `labelAlign`: enum; expression; enum=left | right - 标签文本对齐方式
- `labelCol`: object; expression - label 标签布局，会覆盖 Form 的 labelCol
- `wrapperCol`: object; expression - 输入控件布局，会覆盖 Form 的 wrapperCol
- `colon`: boolean; expression - 是否显示 label 后面的冒号
- `htmlFor`: string; expression - 设置子元素 label 的 htmlFor
- `rules`: array; expression - 复杂校验规则；单纯必填优先使用 `required: true`
- `required`: boolean; expression - 必填标记和基础必填校验；简单必填场景不要同时生成 required rule
- `initialValue`: any; expression - 字段默认值
- `valuePropName`: string; expression - 子节点值属性名，如 checked
- `trigger`: string; expression; default=onChange - 收集字段值的触发事件
- `getValueFromEvent`: function - 从事件中提取字段值
- `getValueProps`: function - 为子元素追加属性
- `normalize`: function - 字段值标准化函数
- `dependencies`: array; expression - 依赖字段，依赖更新时触发校验与更新
- `validateTrigger`: array; expression; enum=onChange | onBlur | onFocus - 字段校验触发时机
- `validateDebounce`: number; expression - 校验防抖时间（毫秒）
- `validateFirst`: enum; expression; enum=true | false | parallel - 是否在某一规则校验不通过时停止校验
- `validateStatus`: enum; expression; enum=success | warning | error | validating - 校验状态
- `hasFeedback`: any; expression; default=false - 是否展示校验状态图标，支持自定义 icons
- `help`: any; expression - 提示信息
- `extra`: any; expression - 额外提示信息
- `tooltip`: any; expression - 配置提示信息
- `messageVariables`: object; expression - 默认校验字段信息
- `noStyle`: boolean; expression; default=false - 不带样式，作为纯字段控件使用
- `hidden`: boolean; expression; default=false - 隐藏字段，仍会收集和校验字段
- `preserve`: boolean; expression; default=true - 字段删除时保留字段值
- `shouldUpdate`: any; expression - 自定义字段更新逻辑，支持 boolean 或函数
- `layout`: enum; expression; enum=horizontal | vertical - 表单项布局
- `className`: string; expression - 表单项类名
- `rootClassName`: string; expression - 根节点类名
- `style`: object; expression - 表单项样式对象

## Events

- none

## Children

- type: `mixed` - 通常为 Input/Select 等单个子组件

## Generation Rules

- If the field only needs a required marker/basic required validation, generate `props.required: true` and do not generate `props.rules`.
- Use `props.rules` only for complex validation such as pattern, length, custom validator, or multiple validation triggers.
- A `Form.Item` that wraps a value control such as `Input`, `InputNumber`, `Select`, `DatePicker`, `Checkbox`, `Radio`, `Switch`, `Upload`, `Cascader`, or `TreeSelect` must set `props.name`; this is how AntD Form collects, validates, resets, and submits the value.
- When the field comes from DB metadata, `props.name` is the lowerCamelCase runtime field key derived from the physical column name. Example: `USER_NAME` / `user_name` -> `userName`, `USER_CODE_ABC` / `user_code_abc` -> `userCodeAbc`.
- Omit `props.name` only for action areas, pure layout/help text, or outer wrapper items that do not directly collect a field.
- For boolean controls such as `Switch` and `Checkbox`, set `props.valuePropName: "checked"` together with `props.name`.
- Do not bind child control `props.value` and `events.onChange` when the value is meant to be collected by Form; let `Form.events.onFinish` or the `validate` action receive the named field values.
