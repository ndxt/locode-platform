# TabBar.Item

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/tab-bar/>
- category: `navigation`
- runtimeType: `antdMobile.TabBar.Item`
- usageScenario: 需要为底部导航栏定义单个入口、图标、标题和徽标时使用。
- description: TabBar 中的单个导航项。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `key`: string; required; expression - 对应 activeKey 的 key，作为 React child key 使用
- `title`: any; expression - 标题文字或节点
- `badge`: any; expression - 徽标内容，同 Badge 的 content 属性
- `icon`: SchemaNode; expression - 图标节点；函数式 active 图标后续由图标资源能力增强
- `className`: string; expression - 根节点类名
- `style`: object; expression - 根节点样式对象

## Events

- `onClick`: 点击事件的回调

## Children

- type: `none` - TabBar.Item 内容由 title、icon 和 badge 属性提供

## Example Index

- Local progressive example index: `../../examples/navigation/tab-bar-item.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/tab-bar/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
