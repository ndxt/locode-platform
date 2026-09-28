# ProgressBar

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/progress-bar/>
- category: `feedback`
- runtimeType: `antdMobile.ProgressBar`
- usageScenario: 上传、加载、流程完成度等需要百分比进度时使用。
- description: 线性展示任务进度。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `percent`: number; expression; default=0 - 进度条百分比
- `rounded`: boolean; expression; default=true - 是否圆角
- `text`: any; expression; default=false - 是否显示进度文字，支持自定义渲染
- `style`: object; expression - 根节点样式对象，支持 ProgressBar CSS 变量

## Events

- none

## Children

- type: `none` - ProgressBar 不接收子节点

## Example Index

- Local progressive example index: `../../examples/feedback/progress-bar.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/progress-bar/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
