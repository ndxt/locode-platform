# Grid

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/grid/>
- category: `layout`
- runtimeType: `antdMobile.Grid`
- usageScenario: 在推荐性质较强的移动端页面中作为功能入口使用，例如首页宫格导航。
- description: 用于业务中多个子功能的导航。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `columns`: number; required; expression; default=3 - 列数，官方组件必填；编辑器新建默认 3
- `gap`: any; expression; default=0 - 格子之间的间距，可为 number、string 或 [水平, 垂直]
- `className`: string; expression - 根节点类名
- `style`: object; expression - 根节点样式对象，支持 Grid CSS 变量

## Events

- none

## Children

- type: `nodes` - Grid.Item 子节点列表

## Example Index

- Local progressive example index: `../../examples/layout/grid.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/grid/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
