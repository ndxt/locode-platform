# CheckList.Item

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/check-list/>
- category: `data-entry`
- runtimeType: `antdMobile.CheckList.Item`
- usageScenario: 需要为可勾选列表定义选项值和选项内容时使用。
- description: CheckList 中的单个选项。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `value`: string; required; expression - 选项值
- `disabled`: boolean; expression; default=false - 是否禁用
- `readOnly`: boolean; expression; default=false - 是否只读

## Events

- none

## Children

- type: `mixed` - 选项内容

## Example Index

- Local progressive example index: `../../examples/data-entry/check-list-item.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/check-list/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
