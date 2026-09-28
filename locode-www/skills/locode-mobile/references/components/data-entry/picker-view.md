# PickerView

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/picker-view/>
- category: `data-entry`
- runtimeType: `antdMobile.PickerView`
- usageScenario: 需要在页面内长期展示选择器，不使用弹层时使用。
- description: 直接嵌入页面的滚轮选择视图。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `columns`: array; required; expression; default=[] - 配置每一列的选项
- `value`: array; expression - 选中项
- `defaultValue`: array; expression; default=[] - 默认选中项
- `mouseWheel`: boolean; expression; default=false - 是否允许鼠标滚轮选择
- `loading`: boolean; expression; default=false - 是否处于加载状态
- `loadingContent`: SchemaNode; expression - 加载状态下展示的内容
- `renderLabel`: function; expression - 自定义渲染每列展示的内容
- `style`: object; expression - 根节点样式对象，支持 PickerView CSS 变量

## Events

- `onChange`: 选项改变时触发 Params: value:PickerValue[], extend:PickerValueExtend. ActionChain event array: event[0]=value, event[1]=extend.

## Children

- type: `none` - PickerView 由 columns 渲染

## Example Index

- Local progressive example index: `../../examples/data-entry/picker-view.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/picker-view/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
