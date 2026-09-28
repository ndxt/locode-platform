# VirtualInput

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/virtual-input/>
- category: `experimental`
- runtimeType: `antdMobile.VirtualInput`
- usageScenario: 需要配合 NumberKeyboard 实现安全数字输入、金额输入或验证码输入时使用。
- description: 虚拟输入框。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `value`: string; expression; default= - 输入值
- `placeholder`: string; expression - 提示文本
- `clearable`: boolean; expression; default=false - 是否启用清除图标
- `cursor`: object; expression; default={"movable":false} - 光标配置
- `style`: object; expression - 根节点样式对象，支持 VirtualInput CSS 变量

## Events

- `onClick`: 点击时触发 Params: event:React.MouseEvent<HTMLDivElement>.
- `onClear`: 点击清除按钮时触发
- `onFocus`: 获得焦点时触发
- `onBlur`: 失去焦点时触发

## Children

- type: `none` - VirtualInput 不接收子节点

## Example Index

- Local progressive example index: `../../examples/experimental/virtual-input.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/virtual-input/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
