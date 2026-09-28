# Radio

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/radio/>
- category: `data-entry`
- runtimeType: `antdMobile.Radio`
- usageScenario: 用户必须从互斥选项中选择单项时使用。
- description: 单选框，用于表达互斥选择。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `value`: any; expression - 携带的标识值，用于 Group 模式
- `checked`: boolean; expression; default=false - 指定当前是否选中
- `defaultChecked`: boolean; expression; default=false - 初始是否选中
- `block`: boolean; expression; default=false - 是否渲染为块级元素
- `disabled`: boolean; expression; default=false - 是否禁用
- `icon`: function; expression - 自定义 icon 图标渲染函数
- `id`: string; expression - input 元素 id
- `className`: string; expression - 根节点类名
- `style`: object; expression - 根节点样式对象，支持 Radio CSS 变量

## Events

- `onChange`: 变化时触发 Params: checked:boolean.
- `onClick`: 点击时触发 Params: event:React.MouseEvent<HTMLLabelElement>.

## Children

- type: `mixed` - 单选框文字内容

## Example Index

- Local progressive example index: `../../examples/data-entry/radio.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/radio/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
