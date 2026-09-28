# Steps

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/steps/>
- category: `data-display`
- runtimeType: `antdMobile.Steps`
- usageScenario: 任务复杂或存在先后关系，需要分解成一系列步骤时使用。
- description: 引导用户按照流程完成任务的导航条。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `current`: number; expression; default=0 - 指定当前步骤，从 0 开始计数
- `direction`: enum; expression; default=horizontal; enum=horizontal | vertical - 步骤条方向
- `className`: string; expression - 根节点类名
- `style`: object; expression - 根节点样式对象，支持 Steps CSS 变量

## Events

- none

## Children

- type: `nodes` - Steps.Step 子节点列表

## Example Index

- Local progressive example index: `../../examples/data-display/steps.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/steps/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
