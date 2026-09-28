# Checkbox.Group

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/checkbox/>
- category: `data-entry`
- runtimeType: `antdMobile.Checkbox.Group`
- usageScenario: 需要管理一组选中的复选项时使用。
- description: Checkbox 复选框组。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `value`: array; expression; default=[] - 指定选中的选项
- `defaultValue`: array; expression; default=[] - 默认选中的选项
- `disabled`: boolean; expression; default=false - 是否整组禁用

## Events

- `onChange`: 变化时触发 Params: value:CheckboxValue[].

## Children

- type: `nodes` - Checkbox 子节点列表

## Example Index

- Local progressive example index: `../../examples/data-entry/checkbox-group.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/checkbox/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
