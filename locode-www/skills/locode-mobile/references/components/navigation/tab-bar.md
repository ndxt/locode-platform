# TabBar

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/tab-bar/>
- category: `navigation`
- runtimeType: `antdMobile.TabBar`
- usageScenario: 适用于在不同页面之间进行切换。
- description: 页面底部导航标签。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `activeKey`: string; expression - 当前激活 item 的 key
- `defaultActiveKey`: string; expression - 初始化选中 item 的 key；未设置 activeKey 时生效
- `safeArea`: boolean; expression; default=false - 是否开启安全区适配
- `className`: string; expression - 根节点类名
- `style`: object; expression - 根节点样式对象

## Events

- `onChange`: 切换面板的回调 Params: key:string.

## Children

- type: `nodes` - TabBar.Item 子节点列表

## Example Index

- Local progressive example index: `../../examples/navigation/tab-bar.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/tab-bar/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
