# Collapse.Panel

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/collapse/>
- category: `data-display`
- runtimeType: `antdMobile.Collapse.Panel`
- usageScenario: 需要为折叠面板定义标题、key、状态和面板内容时使用。
- description: Collapse 中的单个折叠面板。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `key`: string; required; expression - 唯一标识符，作为 React child key 使用
- `title`: any; required; expression - 标题栏左侧内容
- `arrowIcon`: SchemaNode; expression - 自定义箭头图标
- `disabled`: boolean; expression; default=false - 是否为禁用状态
- `forceRender`: boolean; expression; default=false - 被隐藏时是否渲染 DOM 结构
- `destroyOnClose`: boolean; expression; default=false - 不可见时是否销毁 DOM 结构
- `className`: string; expression - 根节点类名
- `style`: object; expression - 根节点样式对象

## Events

- `onClick`: 标题栏点击事件 Params: event:React.MouseEvent<Element>.

## Children

- type: `nodes` - 折叠面板内容

## Example Index

- Local progressive example index: `../../examples/data-display/collapse-panel.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/collapse/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
