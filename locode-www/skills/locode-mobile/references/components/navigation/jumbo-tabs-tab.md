# JumboTabs.Tab

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/jumbo-tabs/>
- category: `navigation`
- runtimeType: `antdMobile.JumboTabs.Tab`
- usageScenario: 需要为 JumboTabs 定义标题、描述、key 和对应内容面板时使用。
- description: JumboTabs 中的单个复杂选项卡面板。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `key`: string; required; expression - 对应 activeKey 的 key，作为 React child key 使用
- `title`: any; required; expression - 选项卡头显示文字或节点
- `description`: any; expression - 选项卡描述文字或节点
- `disabled`: boolean; expression; default=false - 是否禁用
- `forceRender`: boolean; expression; default=false - 被隐藏时是否渲染 DOM 结构
- `destroyOnClose`: boolean; expression; default=false - 不可见时是否销毁 DOM 结构
- `className`: string; expression - 根节点类名
- `style`: object; expression - 根节点样式对象

## Events

- none

## Children

- type: `nodes` - 选项卡面板内容

## Example Index

- Local progressive example index: `../../examples/navigation/jumbo-tabs-tab.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/jumbo-tabs/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
