# JumboTabs

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/jumbo-tabs/>
- category: `navigation`
- runtimeType: `antdMobile.JumboTabs`
- usageScenario: 选项需要有进一步描述时，用在展示型界面的列表或模块中。
- description: 内容组之间进行导航切换的复杂选项卡。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `activeKey`: string; expression - 当前激活 tab 面板的 key
- `defaultActiveKey`: string; expression - 初始化选中面板的 key；未设置 activeKey 时生效
- `className`: string; expression - 根节点类名
- `style`: object; expression - 根节点样式对象

## Events

- `onChange`: 切换面板的回调 Params: key:string.

## Children

- type: `nodes` - JumboTabs.Tab 子节点列表

## Example Index

- Local progressive example index: `../../examples/navigation/jumbo-tabs.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/jumbo-tabs/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
