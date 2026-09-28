# Swiper.Item

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/swiper/>
- category: `data-display`
- runtimeType: `antdMobile.Swiper.Item`
- usageScenario: 需要为 Swiper 定义单页轮播内容时使用。
- description: Swiper 中的单个滑块。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `className`: string; expression - 根节点类名
- `style`: object; expression - 根节点样式对象

## Events

- `onClick`: 点击滑块时触发 Params: event:React.MouseEvent<HTMLDivElement>.

## Children

- type: `nodes` - 滑块内容

## Example Index

- Local progressive example index: `../../examples/data-display/swiper-item.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/swiper/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
