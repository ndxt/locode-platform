# Result

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/result/>
- category: `feedback`
- runtimeType: `antdMobile.Result`
- usageScenario: 支付成功、提交失败、审核结果等页面级结果态。
- description: 展示操作完成后的结果反馈。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `status`: enum; expression; default=info; enum=success | error | info | waiting | warning - 状态类型
- `title`: any; expression - 标题
- `description`: any; expression - 描述
- `icon`: SchemaNode; expression - 自定义 icon

## Events

- none

## Children

- type: `none` - Result 不接收子节点

## Example Index

- Local progressive example index: `../../examples/feedback/result.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/result/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
