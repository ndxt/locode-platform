# SafeArea

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/safe-area/>
- category: `layout`
- runtimeType: `antdMobile.SafeArea`
- usageScenario: 网页全屏展示，需要自动适配顶部刘海区或底部手势区时使用。
- description: 在全面屏下提供自适应的边距调整。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `position`: enum; required; expression; default=bottom; enum=top | bottom - 安全区的位置，官方组件必填；编辑器新建默认 bottom
- `className`: string; expression - 根节点类名
- `style`: object; expression - 根节点样式对象，支持 SafeArea CSS 变量

## Events

- none

## Children

- type: `none` - SafeArea 不渲染子节点

## Example Index

- Local progressive example index: `../../examples/layout/safe-area.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/safe-area/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
