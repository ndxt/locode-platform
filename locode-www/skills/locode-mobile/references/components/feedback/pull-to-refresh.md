# PullToRefresh

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/pull-to-refresh/>
- category: `feedback`
- runtimeType: `antdMobile.PullToRefresh`
- usageScenario: 移动端列表和页面需要符合用户习惯的刷新交互时使用。
- description: 下拉手势触发内容刷新。

Before generating with this contract, read [Usage rules](skill://locode-mobile/references/usage/feedback/pull-to-refresh.md).

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `disabled`: boolean; expression; default=false - 是否禁用下拉刷新
- `headHeight`: number; expression; default=40 - 头部提示内容区高度，单位 px
- `threshold`: number; expression; default=60 - 触发刷新需要下拉的距离，单位 px
- `completeDelay`: number; expression; default=500 - 完成后延迟消失时间，单位 ms
- `pullingText`: any; expression; default=下拉刷新 - 下拉提示文案
- `canReleaseText`: any; expression; default=释放立即刷新 - 释放提示文案
- `refreshingText`: any; expression; default=加载中…… - 刷新中提示文案
- `completeText`: any; expression; default=刷新成功 - 完成提示文案
- `renderText`: function; expression - 根据下拉状态自定义提示文案
- `onRefresh`: function; required; expression - 触发刷新时的处理函数，必须返回 Promise

## Events

- none

## Children

- type: `nodes` - 可下拉刷新的内容

## Example Index

- Local progressive example index: `../../examples/feedback/pull-to-refresh.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/pull-to-refresh/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
