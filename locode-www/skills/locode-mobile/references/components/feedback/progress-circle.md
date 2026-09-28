# ProgressCircle

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/progress-circle/>
- category: `feedback`
- runtimeType: `antdMobile.ProgressCircle`
- usageScenario: 空间较小或需要强调完成度的进度展示时使用。
- description: 环形展示任务进度。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `percent`: number; expression; default=0 - 进度圈百分比
- `style`: object; expression - 根节点样式对象，支持 ProgressCircle CSS 变量

## Events

- none

## Children

- type: `mixed` - 进度圈中心自定义信息

## Example Index

- Local progressive example index: `../../examples/feedback/progress-circle.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/progress-circle/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
