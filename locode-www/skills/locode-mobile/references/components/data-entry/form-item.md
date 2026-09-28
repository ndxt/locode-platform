# Form.Item

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/form/>
- category: `data-entry`
- runtimeType: `antdMobile.Form.Item`
- usageScenario: 需要为输入控件绑定字段名、标签、说明、校验和点击行为时使用。
- description: Form 中的单个字段容器。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `name`: any; expression - 字段名，支持 string、number 或路径数组
- `label`: any; expression - 标签名
- `layout`: enum; expression; enum=vertical | horizontal - 布局模式，不配置时继承父级 Form
- `childElementPosition`: enum; expression; default=normal; enum=normal | right - 表单控件部分的位置
- `help`: any; expression - 提示文本
- `description`: any; expression - 列表项描述区域
- `extra`: SchemaNode; expression - 右侧额外内容
- `arrow`: any; expression - 是否展示箭头或自定义箭头
- `disabled`: boolean; expression - 是否禁用，不配置时继承父级 Form
- `hidden`: boolean; expression; default=false - 是否隐藏整个字段
- `required`: boolean; expression; default=false - 是否展示必填样式，不包含校验逻辑
- `rules`: array; expression - 字段校验规则
- `dependencies`: array; expression - 依赖字段列表
- `hasFeedback`: boolean; expression; default=true - 是否展示错误反馈
- `initialValue`: any; expression - 字段默认值
- `noStyle`: boolean; expression; default=false - 不使用样式，只使用字段管理
- `preserve`: boolean; expression; default=true - 字段被删除时是否保留字段值
- `trigger`: string; expression; default=onChange - 设置收集字段值变更的时机
- `validateTrigger`: any; expression; default=onChange - 设置字段校验的时机，支持 string 或 string[]
- `valuePropName`: string; expression; default=value - 子节点的值属性，例如 Switch 使用 'checked'
- `className`: string; expression - 根节点类名
- `style`: object; expression - 根节点样式对象

## Events

- `onClick`: 点击字段行时触发，并可获取子控件 Ref Params: event:React.MouseEvent, widgetRef:React.MutableRefObject<any>. ActionChain event array: event[0]=event, event[1]=widgetRef.

## Children

- type: `nodes` - 字段控件，通常只放置一个输入组件

## Example Index

- Local progressive example index: `../../examples/data-entry/form-item.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/form/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
