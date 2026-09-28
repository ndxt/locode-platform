# TextArea

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/text-area/>
- category: `data-entry`
- runtimeType: `antdMobile.TextArea`
- usageScenario: 备注、描述、反馈、地址等较长文本输入时使用。
- description: 多行文本输入框。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `value`: string; expression - 输入值
- `defaultValue`: string; expression - 默认值
- `placeholder`: string; expression - 提示文本
- `rows`: number; expression; default=2 - 行数
- `maxLength`: number; expression - 最大字符数
- `autoSize`: any; expression; default=false - 自适应内容高度，支持 boolean 或 { minRows, maxRows }
- `showCount`: any; expression; default=false - 是否显示字数，支持自定义渲染函数
- `id`: string; expression - textarea 元素 id
- `className`: string; expression - 根节点类名
- `style`: object; expression - 根节点样式对象，支持 TextArea CSS 变量

## Events

- `onChange`: 文本域内容变化时触发 Params: value:string.

## Children

- type: `none` - TextArea 不接收子节点

## Example Index

- Local progressive example index: `../../examples/data-entry/text-area.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/text-area/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
