# Input

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/input/>
- category: `data-entry`
- runtimeType: `antdMobile.Input`
- usageScenario: 输入姓名、编号、关键词、手机号等短文本时使用。
- description: 单行文本输入框。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `value`: string; expression - 输入值
- `defaultValue`: string; expression - 默认值
- `placeholder`: string; expression - 提示文本
- `clearable`: boolean; expression; default=false - 是否启用清除图标
- `onlyShowClearWhenFocus`: boolean; expression; default=true - 是否只在聚焦时显示清除图标
- `disabled`: boolean; expression; default=false - 是否禁用
- `readOnly`: boolean; expression; default=false - 是否只读
- `id`: string; expression - input 元素 id
- `min`: number; expression - 最小值，仅 type 为 number 时生效
- `max`: number; expression - 最大值，仅 type 为 number 时生效
- `clearIcon`: SchemaNode; expression - 自定义清除图标
- `className`: string; expression - 根节点类名
- `style`: object; expression - 根节点样式对象，支持 Input CSS 变量

## Events

- `onChange`: 输入框内容变化时触发 Params: value:string.
- `onClear`: 点击清除按钮后触发
- `onEnterPress`: 按下回车时触发 Params: event:React.KeyboardEvent<HTMLInputElement>.

## Children

- type: `none` - Input 不接收子节点

## Example Index

- Local progressive example index: `../../examples/data-entry/input.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/input/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
