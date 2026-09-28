# FloatingPanel

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/floating-panel/>
- category: `data-display`
- runtimeType: `antdMobile.FloatingPanel`
- usageScenario: 用户可自由上下滑动浏览内容，常用于地图导航或半屏详情时使用。
- description: 内容型浮动面板。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `anchors`: array; required; expression; default=[100,300] - 可拖拽至哪些高度，单位 px
- `placement`: enum; expression; default=bottom; enum=bottom | top - 面板出现方向
- `handleDraggingOfContent`: boolean; expression; default=true - 是否处理面板内容区域的拖拽事件
- `className`: string; expression - 根节点类名
- `style`: object; expression - 根节点样式对象，支持 FloatingPanel CSS 变量

## Events

- `onHeightChange`: 高度变化时触发 Params: height:number, animating:boolean. ActionChain event array: event[0]=height, event[1]=animating.

## Children

- type: `nodes` - 浮动面板内容

## Example Index

- Local progressive example index: `../../examples/data-display/floating-panel.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/floating-panel/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
