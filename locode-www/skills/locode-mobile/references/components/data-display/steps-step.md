# Steps.Step

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/steps/>
- category: `data-display`
- runtimeType: `antdMobile.Steps.Step`
- usageScenario: 需要为 Steps 定义标题、描述、图标和状态时使用。
- description: Steps 中的单个步骤。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `title`: any; expression - 标题
- `description`: any; expression - 步骤详情描述
- `icon`: SchemaNode; expression - 步骤图标
- `status`: enum; expression; default=wait; enum=wait | process | finish | error - 指定状态；不配置时由 Steps.current 自动指定
- `className`: string; expression - 根节点类名
- `style`: object; expression - 根节点样式对象

## Events

- none

## Children

- type: `none` - Steps.Step 内容由 title、description 和 icon 提供

## Example Index

- Local progressive example index: `../../examples/data-display/steps-step.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/steps/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
