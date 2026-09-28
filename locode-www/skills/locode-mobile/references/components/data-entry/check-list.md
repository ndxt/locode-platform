# CheckList

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/check-list/>
- category: `data-entry`
- runtimeType: `antdMobile.CheckList`
- usageScenario: 移动端选项较多，需要按列表展示并勾选时使用。
- description: 列表形态的单选或多选选择。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `value`: array; expression; default=[] - 选中项
- `defaultValue`: array; expression; default=[] - 默认选中项
- `multiple`: boolean; expression; default=false - 是否允许多选
- `disabled`: boolean; expression; default=false - 是否禁用
- `readOnly`: boolean; expression; default=false - 是否只读
- `activeIcon`: SchemaNode; expression - 选中图标
- `extra`: function; expression - 列表右侧区域渲染函数

## Events

- `onChange`: 选项改变时触发 Params: value:string[].

## Children

- type: `nodes` - CheckList.Item 子节点列表

## Example Index

- Local progressive example index: `../../examples/data-entry/check-list.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/check-list/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
