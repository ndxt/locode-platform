# Space

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/space/>
- category: `layout`
- runtimeType: `antdMobile.Space`
- usageScenario: 多个元素需要按照水平或垂直方向保持相同间距时使用。
- description: 元素排列中保持相同的宽度。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `direction`: enum; expression; default=horizontal; enum=horizontal | vertical - 间距方向
- `align`: enum; expression; enum=start | end | center | baseline - 交叉轴对齐方式
- `justify`: enum; expression; enum=start | end | center | between | around | evenly | stretch - 主轴对齐方式
- `wrap`: boolean; expression; default=false - 是否自动换行，仅在 horizontal 时有效
- `block`: boolean; expression; default=false - 是否渲染为块级元素
- `className`: string; expression - 根节点类名
- `style`: object; expression - 根节点样式对象，支持 Space CSS 变量

## Events

- `onClick`: 点击事件 Params: event:React.MouseEvent<HTMLDivElement, MouseEvent>.

## Children

- type: `nodes` - 按间距排列的子元素列表

## Example Index

- Local progressive example index: `../../examples/layout/space.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/space/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
