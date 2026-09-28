# PasscodeInput

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/passcode-input/>
- category: `experimental`
- runtimeType: `antdMobile.PasscodeInput`
- usageScenario: 需要输入短信验证码、支付密码等固定长度字符时使用。
- description: 密码/验证码输入框。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `value`: string; expression - 受控值
- `defaultValue`: string; expression - 非受控值
- `length`: number; expression; default=6 - 输入框长度
- `plain`: boolean; expression; default=false - 是否展示明文
- `caret`: boolean; expression; default=true - 是否展示光标
- `error`: boolean; expression; default=false - 是否有错
- `seperated`: boolean; expression; default=false - 格子是否彼此分离
- `direction`: enum; expression; default=ltr; enum=ltr | rtl - 输入框方向
- `inputMode`: enum; expression; default=numeric; enum=numeric | text - 原生键盘类型
- `keyboard`: SchemaNode; expression - 自定义键盘组件
- `style`: object; expression - 外层样式，支持 PasscodeInput CSS 变量

## Events

- `onChange`: 输入时触发 Params: value:string.
- `onFill`: 填写完成时触发
- `onFocus`: 获得焦点时触发
- `onBlur`: 失去焦点时触发

## Children

- type: `none` - PasscodeInput 不接收子节点

## Example Index

- Local progressive example index: `../../examples/experimental/passcode-input.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/passcode-input/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
