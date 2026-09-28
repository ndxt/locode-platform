# Selector

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/selector/>
- category: `data-entry`
- runtimeType: `antdMobile.Selector`
- usageScenario: 筛选条件、规格选择、兴趣标签等需要块状选项时使用。
- description: 标签块形态的单选或多选。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `options`: array; required; expression; default=[] - 可选项列表
- `value`: array; expression - 选中项
- `defaultValue`: array; expression; default=[] - 默认项
- `multiple`: boolean; expression; default=false - 是否允许多选
- `columns`: number; expression - 列数
- `disabled`: boolean; expression; default=false - 是否全部禁止选中
- `fieldNames`: object; expression - 自定义 options 中 label/value/disabled 字段名
- `showCheckMark`: boolean; expression; default=true - 是否显示对勾角标
- `style`: object; expression - 根节点样式对象，支持 Selector CSS 变量

## Events

- `onChange`: 选项改变时触发 Params: value:SelectorValue[], extend:{ items: SelectorOption[] }. ActionChain event array: event[0]=value, event[1]=extend.

## Children

- type: `none` - Selector 由 options 渲染

## Example Index

- Local progressive example index: `../../examples/data-entry/selector.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/selector/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
