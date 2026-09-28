# Grid.Item

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/grid/>
- category: `layout`
- runtimeType: `antdMobile.Grid.Item`
- usageScenario: 需要在 Grid 中配置单个功能入口、内容块或跨列格子时使用。
- description: Grid 中的单个格子。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `span`: number; expression; default=1 - 格子跨度
- `className`: string; expression - 根节点类名
- `style`: object; expression - 根节点样式对象

## Events

- `onClick`: 点击事件 Params: event:React.MouseEvent<HTMLDivElement, MouseEvent>.

## Children

- type: `nodes` - 格子内容

## Example Index

- Local progressive example index: `../../examples/layout/grid-item.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/grid/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
