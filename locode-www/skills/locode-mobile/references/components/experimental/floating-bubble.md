# FloatingBubble

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/floating-bubble/>
- category: `experimental`
- runtimeType: `antdMobile.FloatingBubble`
- usageScenario: 需要在页面上提供可移动的快捷入口或悬浮操作时使用。
- description: 可拖动的悬浮气泡。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `axis`: enum; expression; default=y; enum=x | y | xy | lock - 可拖动方向
- `magnetic`: enum; expression; enum=x | y - 自动磁吸到边界
- `defaultOffset`: object; expression; default={"x":0,"y":0} - 默认偏移位置
- `offset`: object; expression - 偏移位置
- `style`: object; expression - 根节点样式对象，支持 FloatingBubble CSS 变量

## Events

- `onOffsetChange`: 偏移位置变化时触发 Params: offset:{ x: number; y: number }.

## Children

- type: `mixed` - 气泡内容

## Example Index

- Local progressive example index: `../../examples/experimental/floating-bubble.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/floating-bubble/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
