# Form

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/form/>
- category: `data-entry`
- runtimeType: `antdMobile.Form`
- usageScenario: 需要收集、校验并提交用户输入时使用。
- description: 移动端表单，用于组织、校验和提交输入项。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `name`: string; expression - 表单名称，会作为字段 id 前缀
- `layout`: enum; expression; default=vertical; enum=vertical | horizontal - 布局模式
- `mode`: enum; expression; default=default; enum=default | card - 表单模式，支持默认和卡片两种模式
- `disabled`: boolean; expression; default=false - 是否禁用整个表单
- `footer`: SchemaNode; expression - 表单尾部内容，常用于提交按钮
- `initialValues`: object; expression - 表单默认值，只在初始化和重置时生效
- `hasFeedback`: boolean; expression; default=true - 是否展示错误反馈
- `preserve`: boolean; expression; default=true - 字段被删除时是否保留字段值
- `requiredMarkStyle`: enum; expression; default=asterisk; enum=asterisk | text-required | text-optional | none - 必填/选填标记样式
- `validateMessages`: object; expression - 验证提示模板
- `validateTrigger`: any; expression; default=onChange - 统一设置字段触发验证的时机，支持 string 或 string[]
- `className`: string; expression - 根节点类名
- `style`: object; expression - 根节点样式对象，支持 Form CSS 变量

## Events

- `onFinish`: 提交表单且数据验证成功后触发 Params: values:Record<string, any>.
- `onFinishFailed`: 提交表单且数据验证失败后触发 Params: info:{ values: any; errorFields: any[]; outOfDate: boolean }.
- `onValuesChange`: 字段值更新时触发 Params: changedValues:Record<string, any>, allValues:Record<string, any>. ActionChain event array: event[0]=changedValues, event[1]=allValues.
- `onFieldsChange`: 字段更新时触发 Params: changedFields:FieldData[], allFields:FieldData[]. ActionChain event array: event[0]=changedFields, event[1]=allFields.

## Children

- type: `nodes` - Form.Item / Form.Header 子节点列表

## Example Index

- Local progressive example index: `../../examples/data-entry/form.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/form/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
