# Switch

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/switch/>
- category: `data-entry`
- runtimeType: `antdMobile.Switch`
- usageScenario: 即时切换布尔设置，且无需额外确认时使用。
- description: 表示开启或关闭状态。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `checked`: boolean; expression; default=false - 指定当前是否打开
- `defaultChecked`: boolean; expression; default=false - 初始是否打开
- `checkedText`: any; expression - 选中时的内容
- `uncheckedText`: any; expression - 非选中时的内容
- `disabled`: boolean; expression; default=false - 是否禁用
- `loading`: boolean; expression; default=false - 是否加载中
- `className`: string; expression - 根节点类名
- `style`: object; expression - 根节点样式对象，支持 Switch CSS 变量

## Events

- `onChange`: 变化时触发；返回 Promise 时会自动显示加载状态 Params: checked:boolean.

## Children

- type: `none` - Switch 不接收子节点

## Example Index

- Local progressive example index: `../../examples/data-entry/switch.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/switch/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
