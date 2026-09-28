# Segmented

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/segmented/>
- category: `data-display`
- runtimeType: `antdMobile.Segmented`
- usageScenario: 展示多个选项并允许用户选择单个选项，切换后关联区域内容发生变化时使用。
- description: 分段控制器。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `options`: array; expression; default=[] - 数据化配置选项，可为 string[]、number[] 或 SegmentedItemType[]
- `value`: any; expression - 当前选中的值
- `defaultValue`: any; expression - 默认选中的值
- `block`: boolean; expression; default=false - 将宽度调整为父元素宽度
- `disabled`: boolean; expression; default=false - 是否禁用
- `className`: string; expression - 根节点类名
- `style`: object; expression - 根节点样式对象，支持 Segmented CSS 变量

## Events

- `onChange`: 选项变化时的回调函数 Params: value:string | number.

## Children

- type: `none` - Segmented 内容由 options 属性提供

## Example Index

- Local progressive example index: `../../examples/data-display/segmented.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/segmented/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
