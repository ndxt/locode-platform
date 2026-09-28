# Collapse

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/collapse/>
- category: `data-display`
- runtimeType: `antdMobile.Collapse`
- usageScenario: 对复杂区域进行分组和隐藏，保持页面整洁时使用。
- description: 可以折叠/展开的内容区域。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `accordion`: boolean; expression; default=false - 是否开启手风琴模式
- `activeKey`: any; expression - 当前展开面板 key；手风琴为 string|null，非手风琴为 string[]
- `defaultActiveKey`: any; expression - 默认展开面板 key；手风琴为 string|null，非手风琴为 string[]
- `arrowIcon`: SchemaNode; expression - 自定义箭头图标
- `className`: string; expression - 根节点类名
- `style`: object; expression - 根节点样式对象

## Events

- `onChange`: 切换面板时触发 Params: activeKey:string | null | string[].

## Children

- type: `nodes` - Collapse.Panel 子节点列表

## Example Index

- Local progressive example index: `../../examples/data-display/collapse.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/collapse/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
