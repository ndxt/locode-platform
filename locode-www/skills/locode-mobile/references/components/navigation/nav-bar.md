# NavBar

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/nav-bar/>
- category: `navigation`
- runtimeType: `antdMobile.NavBar`
- usageScenario: 需要显示当前页面内容的标题和操作时使用。
- description: 为页面提供全局性的导航功能。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `back`: any; expression; default= - 返回区域的文字；设为 null 时返回区域和 backIcon 都不渲染
- `backIcon`: any; expression; default=true - 是否显示返回箭头，也可以传入自定义 ReactNode
- `left`: SchemaNode; expression - 左侧内容，渲染在返回区域的右侧
- `right`: SchemaNode; expression - 右侧内容
- `className`: string; expression - 根节点类名
- `style`: object; expression - 根节点样式对象，支持 NavBar CSS 变量

## Events

- `onBack`: 点击返回区域后的回调

## Children

- type: `mixed` - 导航栏标题

## Example Index

- Local progressive example index: `../../examples/navigation/nav-bar.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/nav-bar/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
