# Badge

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/badge/>
- category: `guidance`
- runtimeType: `antdMobile.Badge`
- usageScenario: 消息未读数、状态点、标签提醒等需要突出提示时使用。
- description: 在元素旁展示数量、状态或小标记。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `content`: any; expression - 徽标内容；为空不显示，使用 Badge.dot 可显示小红点
- `color`: string; expression - 徽标背景色，等效于 --color
- `bordered`: boolean; expression; default=false - 是否增加描边
- `wrapperClassName`: string; expression - Badge wrap 自定义类名
- `wrapperStyle`: object; expression - Badge wrap 自定义样式
- `style`: object; expression - 根节点样式对象，支持 Badge CSS 变量

## Events

- none

## Children

- type: `nodes` - 被徽标包裹的内容

## Example Index

- Local progressive example index: `../../examples/guidance/badge.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/badge/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
