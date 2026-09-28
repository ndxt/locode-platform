# Empty

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/empty/>
- category: `feedback`
- runtimeType: `antdMobile.Empty`
- usageScenario: 列表、搜索、页面模块没有内容时使用。
- description: 展示无数据或无结果状态。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `description`: any; expression - 图片下方的描述文字
- `image`: any; expression - 自定义图片，为 string 时表示图片 URL
- `imageStyle`: object; expression - 图片样式

## Events

- none

## Children

- type: `none` - Empty 不接收子节点

## Example Index

- Local progressive example index: `../../examples/feedback/empty.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/empty/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
