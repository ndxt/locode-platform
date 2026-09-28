# Tabs

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/tabs/>
- category: `navigation`
- runtimeType: `antdMobile.Tabs`
- usageScenario: 当前内容需要分成同层级结构的组，进行内容切换展示时使用。
- description: 内容组之间进行导航切换。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `activeKey`: string; expression - 当前激活 tab 面板的 key
- `defaultActiveKey`: string; expression - 初始化选中面板的 key；未设置 activeKey 时生效
- `activeLineMode`: enum; expression; default=auto; enum=auto | full | fixed - 激活 tab 下划线的模式
- `stretch`: boolean; expression; default=true - 选项卡头部是否拉伸
- `direction`: enum; expression; default=ltr; enum=ltr | rtl - 文档排版方向
- `className`: string; expression - 根节点类名
- `style`: object; expression - 根节点样式对象，支持 Tabs CSS 变量

## Events

- `onChange`: 切换面板的回调 Params: key:string.

## Children

- type: `nodes` - Tabs.Tab 子节点列表

## Example Index

- Local progressive example index: `../../examples/navigation/tabs.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/tabs/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
