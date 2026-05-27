# Form

Source: `packages/schema/contracts/page`

- category: `data-entry`
- runtimeType: `antd.Form`

## Props

- `name`: string; expression - 表单名称
- `component`: any; expression - 设置 Form 渲染元素，false 表示不创建 DOM 节点
- `layout`: enum; expression; default=horizontal; enum=horizontal | vertical | inline
- `labelAlign`: enum; expression; enum=left | right - 标签文本对齐方式
- `labelWrap`: boolean; expression; default=false - 标签文本是否自动换行
- `labelCol`: object; expression - label 标签布局
- `wrapperCol`: object; expression - 需要为输入控件设置布局样式时使用
- `colon`: boolean; expression; default=true - 是否显示 label 后面的冒号
- `requiredMark`: enum; expression; enum=true | false | optional | asterisk | hidden - 必选样式，可显示可选标记或隐藏必选标记
- `size`: enum; expression; enum=small | middle | large - 设置字段组件尺寸
- `variant`: enum; expression; enum=outlined | borderless | filled | underlined - 设置表单内组件变体
- `initialValues`: object; expression - 表单默认值
- `disabled`: boolean; expression; default=false
- `preserve`: boolean; expression; default=true
- `clearOnDestroy`: boolean; expression; default=false - 表单卸载时清空表单值
- `validateMessages`: object; expression - 校验提示模板
- `validateTrigger`: array; expression; enum=onChange | onBlur | onFocus - 统一设置字段校验触发时机
- `scrollToFirstError`: any; expression; default=false - 提交失败时滚动到第一个错误字段
- `tooltip`: any; expression - 全局配置 Form.Item 的 tooltip
- `feedbackIcons`: function - 自定义校验反馈图标
- `fields`: array; expression - 通过状态管理控制的字段数据
- `className`: string; expression - 表单类名
- `rootClassName`: string; expression - 根节点类名
- `classNames`: object; expression - 语义化 DOM 类名
- `styles`: object; expression - 语义化 DOM 样式
- `style`: object; expression - 表单样式对象

## Events

- `onFieldsChange` Params: changedFields:FieldData[], allFields:FieldData[].
- `onValuesChange` Params: changedValues:Record<string, any>, allValues:Record<string, any>.
- `onFinish` Params: values:Record<string, any>.
- `onFinishFailed` Params: errorInfo:any.

## Children

- type: `nodes` - 通常为 Form.Item 列表

## Generation Rules

- `Form.events.onFinish` receives the values collected from named child `Form.Item` nodes as `event`.
- Search Forms must pass `{{ event }}` to `handleSearch`, then query with those filter values.
- Submit Forms must pass `{{ event }}` to `handleSubmit`, and every editable field `Form.Item.props.name` must match the save API payload key.
- For metadata-backed forms, collected keys are lowerCamelCase runtime field names derived from DB columns, such as `userName`, `loginName`, and `userCodeAbc`, not raw names like `USER_NAME` or `user_name`.
- Do not rely on child Input/Select `value` plus `onChange` state wiring for normal Form collection; use `Form.Item.props.name` and Form submit/validate values.
