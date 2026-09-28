# Divider

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/divider/>
- category: `layout`
- runtimeType: `antdMobile.Divider`
- usageScenario: 对不同章节的文本段落进行分割，或对行内文字、链接进行分割时使用。
- description: 区隔内容的分割线。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `direction`: enum; expression; default=horizontal; enum=horizontal | vertical - 水平还是垂直类型
- `contentPosition`: enum; expression; default=center; enum=center | left | right - 内容位置，仅在 direction 为 horizontal 时有效
- `className`: string; expression - 根节点类名
- `style`: object; expression - 根节点样式对象

## Events

- none

## Children

- type: `mixed` - 分割线中间展示的文本或节点

## Example Index

- Local progressive example index: `../../examples/layout/divider.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/divider/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
