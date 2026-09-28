# InfiniteScroll

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/infinite-scroll/>
- category: `data-display`
- runtimeType: `antdMobile.InfiniteScroll`
- usageScenario: 用户想看到新的数据时，可以上滑页面自动加载数据。
- description: 列表滚动到底部自动加载更多数据。

Before generating with this contract, read [Usage rules](skill://locode-mobile/references/usage/data-display/infinite-scroll.md).

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `hasMore`: boolean; required; expression; default=true - 是否还有更多内容
- `threshold`: number; expression; default=250 - 触发加载事件的滚动触底距离阈值，单位 px
- `loadMore`: function; required; expression - 加载更多的回调函数，必须返回 Promise
- `className`: string; expression - 根节点类名
- `style`: object; expression - 根节点样式对象

## Events

- none

## Children

- type: `mixed` - 自定义指引内容；不配置时使用默认加载/失败/无更多提示

## Example Index

- Local progressive example index: `../../examples/data-display/infinite-scroll.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/infinite-scroll/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
