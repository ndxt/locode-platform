# Radio.Group

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/radio/>
- category: `data-entry`
- runtimeType: `antdMobile.Radio.Group`
- usageScenario: 需要管理一组选项中唯一选中的值时使用。
- description: Radio 单选框组。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `value`: any; expression - 指定选中的选项
- `defaultValue`: any; expression; default=null - 默认选中的选项
- `disabled`: boolean; expression; default=false - 是否整组禁用

## Events

- `onChange`: 变化时触发 Params: value:RadioValue.

## Children

- type: `nodes` - Radio 子节点列表

## Example Index

- Local progressive example index: `../../examples/data-entry/radio-group.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/radio/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
