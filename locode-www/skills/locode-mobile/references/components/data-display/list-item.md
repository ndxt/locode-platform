# List.Item

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/list/>
- category: `data-display`
- runtimeType: `antdMobile.List.Item`
- usageScenario: 需要为列表定义标题、描述、左侧区域、右侧区域和点击行为时使用。
- description: List 中的单个列表项。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `title`: any; expression - 列表项中间上部的标题区域
- `description`: any; expression - 列表项中间下部的描述区域
- `prefix`: SchemaNode; expression - 列表项左侧区域
- `extra`: SchemaNode; expression - 列表项右侧区域
- `clickable`: boolean; expression - 是否显示点击效果
- `arrowIcon`: any; expression - 右侧是否显示箭头图标，也支持自定义节点
- `disabled`: boolean; expression; default=false - 是否禁用
- `className`: string; expression - 根节点类名
- `style`: object; expression - 根节点样式对象，支持 List.Item CSS 变量

## Events

- `onClick`: 列表项点击事件 Params: event:React.MouseEvent<HTMLElement>.

## Children

- type: `mixed` - 列表项中间主内容区域

## Example Index

- Local progressive example index: `../../examples/data-display/list-item.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/list/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
