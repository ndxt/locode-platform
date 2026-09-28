# Dropdown.Item

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/dropdown/>
- category: `experimental`
- runtimeType: `antdMobile.Dropdown.Item`
- usageScenario: 需要为下拉菜单定义标题、key 和展开内容时使用。
- description: Dropdown 中的单个下拉项。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `key`: string; required; expression - 唯一值
- `title`: any; expression - 标题
- `highlight`: boolean; expression; default=false - 是否高亮
- `destroyOnClose`: boolean; expression; default=false - 不可见时是否销毁 DOM
- `forceRender`: boolean; expression; default=false - 隐藏时是否渲染 DOM
- `arrowIcon`: SchemaNode; expression - 自定义箭头图标

## Events

- `onClick`: 点击时触发 Params: event:React.MouseEvent<HTMLDivElement>.

## Children

- type: `nodes` - 下拉展开内容

## Example Index

- Local progressive example index: `../../examples/experimental/dropdown-item.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/dropdown/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
