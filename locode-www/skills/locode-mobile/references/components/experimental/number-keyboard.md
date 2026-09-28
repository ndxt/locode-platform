# NumberKeyboard

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/number-keyboard/>
- category: `experimental`
- runtimeType: `antdMobile.NumberKeyboard`
- usageScenario: 需要配合虚拟输入框、金额、验证码等数字输入场景时使用。
- description: 数字键盘。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `visible`: boolean; expression - 是否展示
- `title`: string; expression - 键盘标题
- `confirmText`: string; expression; default=null - 完成按钮文案，null 不展示
- `closeOnConfirm`: boolean; expression; default=true - 点击确定时是否自动关闭
- `customKey`: any; expression - 自定义按钮
- `randomOrder`: boolean; expression; default=false - 是否乱序键盘
- `safeArea`: boolean; expression; default=true - 是否开启安全区适配
- `showCloseButton`: boolean; expression; default=true - 是否展示收起键盘箭头
- `destroyOnClose`: boolean; expression; default=false - 不可见时是否销毁 DOM
- `forceRender`: boolean; expression; default=false - 是否强制渲染内容
- `getContainer`: any; expression - 指定挂载 HTML 节点

## Events

- `onInput`: 输入内容时触发 Params: value:string.
- `onDelete`: 删除内容时触发
- `onConfirm`: 点击确定按钮时触发
- `onClose`: 点击关闭时触发
- `afterShow`: 键盘完全弹出后触发
- `afterClose`: 键盘完全收起后触发

## Children

- type: `none` - NumberKeyboard 不接收子节点

## Example Index

- Local progressive example index: `../../examples/experimental/number-keyboard.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/number-keyboard/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
