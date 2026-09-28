# PageIndicator

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/page-indicator/>
- category: `data-display`
- runtimeType: `antdMobile.PageIndicator`
- usageScenario: 适用于表示当前内容区块可以横向滚动翻页。
- description: 指示当前显示的是多页面视图的哪一页。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `total`: number; required; expression; default=3 - 总页数，官方组件必填；编辑器新建默认 3
- `current`: number; required; expression; default=0 - 当前页，从 0 开始计数
- `direction`: enum; expression; default=horizontal; enum=horizontal | vertical - 方向
- `color`: enum; expression; default=primary; enum=primary | white - 颜色
- `className`: string; expression - 根节点类名
- `style`: object; expression - 根节点样式对象，支持 PageIndicator CSS 变量

## Events

- none

## Children

- type: `none` - PageIndicator 内容由 total 和 current 生成

## Example Index

- Local progressive example index: `../../examples/data-display/page-indicator.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/page-indicator/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
