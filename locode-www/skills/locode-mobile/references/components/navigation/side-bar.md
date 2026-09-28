# SideBar

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/side-bar/>
- category: `navigation`
- runtimeType: `antdMobile.SideBar`
- usageScenario: 需要用户快速导航至某一项内容集合，并在多个内容之间来回切换时使用。
- description: 垂直展示导航栏。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `activeKey`: string; expression - 当前激活 item 的 key
- `defaultActiveKey`: string; expression - 初始化选中 item 的 key；未设置 activeKey 时生效
- `className`: string; expression - 根节点类名
- `style`: object; expression - 根节点样式对象，支持 SideBar CSS 变量

## Events

- `onChange`: 切换面板的回调 Params: key:string.

## Children

- type: `nodes` - SideBar.Item 子节点列表

## Example Index

- Local progressive example index: `../../examples/navigation/side-bar.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/side-bar/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
