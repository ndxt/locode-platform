# TreeSelect

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/tree-select/>
- category: `experimental`
- runtimeType: `antdMobile.TreeSelect`
- usageScenario: 需要在左右层级结构中选择分类、组织或地区等树形数据时使用。
- description: 树形级联选择器。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `options`: array; expression; default=[] - 级联数据
- `value`: array; expression; default=[] - 选中项
- `defaultValue`: array; expression; default=[] - 默认选中项
- `fieldNames`: object; expression; default={} - 自定义 options 字段名

## Events

- `onChange`: value 变化时触发 Params: value:string[], extend:{ options: TreeSelectOption[] }. ActionChain event array: event[0]=value, event[1]=extend.

## Children

- type: `none` - TreeSelect 由 options 渲染

## Example Index

- Local progressive example index: `../../examples/experimental/tree-select.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/tree-select/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
