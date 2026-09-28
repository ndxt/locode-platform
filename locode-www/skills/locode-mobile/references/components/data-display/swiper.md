# Swiper

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/swiper/>
- category: `data-display`
- runtimeType: `antdMobile.Swiper`
- usageScenario: 一组平级内容需要以轮播形式收纳和展现时使用。
- description: 一组轮播的区域。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `defaultIndex`: number; expression; default=0 - 初始位置
- `direction`: enum; expression; default=horizontal; enum=horizontal | vertical - 方向
- `allowTouchMove`: boolean; expression; default=true - 是否允许手势滑动
- `autoplay`: enum; expression; default=false; enum=false | true | reverse - 是否自动切换；'reverse' 表示反向自动切换
- `autoplayInterval`: number; expression; default=3000 - 自动切换间隔，单位 ms
- `loop`: boolean; expression; default=false - 是否循环
- `slideSize`: number; expression; default=100 - 滑块宽度百分比
- `trackOffset`: number; expression; default=0 - 滑块轨道整体偏移量百分比
- `stuckAtBoundary`: boolean; expression; default=true - 是否在边界两边卡住，避免出现空白
- `rubberband`: boolean; expression; default=true - 是否启用橡皮筋效果
- `indicator`: any; expression - 自定义指示器；设为 false 可隐藏
- `indicatorProps`: object; expression - PageIndicator 的 color、style、className 属性
- `total`: number; expression - 虚拟滚动时渲染总数，需要配合 renderProps children 使用
- `stopPropagation`: array; expression; default=[] - 阻止冒泡的事件列表：mouseup、mousemove、mousedown
- `className`: string; expression - 根节点类名
- `style`: object; expression - 根节点样式对象，支持 Swiper CSS 变量

## Events

- `onIndexChange`: 切换时触发 Params: index:number, info:{ source: auto | swipe | resize }. ActionChain event array: event[0]=index, event[1]=info.

## Children

- type: `nodes` - Swiper.Item 子节点列表

## Example Index

- Local progressive example index: `../../examples/data-display/swiper.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/swiper/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
