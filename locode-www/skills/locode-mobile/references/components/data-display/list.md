# List

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/list/>
- category: `data-display`
- runtimeType: `antdMobile.List`
- usageScenario: 以列表形式干净高效地承载文字、图片、段落等内容时使用。
- description: 通用列表。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `header`: any; expression - 标题内容
- `mode`: enum; expression; default=default; enum=default | card - 列表模式，支持默认和卡片两种模式
- `className`: string; expression - 根节点类名
- `style`: object; expression - 根节点样式对象，支持 List CSS 变量

## Events

- none

## Children

- type: `nodes` - List.Item 子节点列表

## Example Index

- Local progressive example index: `../../examples/data-display/list.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/list/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
