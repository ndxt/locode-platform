# SideBar.Item

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/side-bar/>
- category: `navigation`
- runtimeType: `antdMobile.SideBar.Item`
- usageScenario: 需要为侧边导航定义单个分类入口、标题和徽标时使用。
- description: SideBar 中的单个导航项。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `key`: string; required; expression - 对应 activeKey 的 key，作为 React child key 使用
- `title`: any; expression - 显示内容
- `badge`: any; expression - 徽标内容
- `disabled`: boolean; expression; default=false - 是否禁用
- `className`: string; expression - 根节点类名
- `style`: object; expression - 根节点样式对象

## Events

- none

## Children

- type: `none` - SideBar.Item 内容由 title 和 badge 属性提供

## Example Index

- Local progressive example index: `../../examples/navigation/side-bar-item.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/side-bar/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
