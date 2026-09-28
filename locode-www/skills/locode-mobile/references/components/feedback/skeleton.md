# Skeleton

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/skeleton/>
- category: `feedback`
- runtimeType: `antdMobile.Skeleton`
- usageScenario: 页面或列表正在加载，想减少空白等待感时使用。
- description: 加载过程中展示内容占位。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `animated`: boolean; expression; default=false - 是否启用动画效果
- `style`: object; expression - 根节点样式对象，支持 Skeleton CSS 变量

## Events

- none

## Children

- type: `none` - Skeleton 不接收子节点

## Example Index

- Local progressive example index: `../../examples/feedback/skeleton.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/skeleton/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
