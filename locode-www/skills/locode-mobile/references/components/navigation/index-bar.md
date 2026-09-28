# IndexBar

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/index-bar/>
- category: `navigation`
- runtimeType: `antdMobile.IndexBar`
- usageScenario: 适用于列表的分类显示和快速定位。
- description: 根据字母 A 到 Z 排列内容。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `sticky`: boolean; expression; default=true - 是否开启锚点自动吸顶
- `className`: string; expression - 根节点类名
- `style`: object; expression - 根节点样式对象，支持 IndexBar CSS 变量

## Events

- `onIndexChange`: 当锚点变化时回调 Params: index:string.

## Children

- type: `nodes` - IndexBar.Panel 子节点列表

## Example Index

- Local progressive example index: `../../examples/navigation/index-bar.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/index-bar/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
