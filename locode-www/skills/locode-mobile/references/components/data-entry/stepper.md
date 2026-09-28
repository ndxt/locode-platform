# Stepper

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/stepper/>
- category: `data-entry`
- runtimeType: `antdMobile.Stepper`
- usageScenario: 商品数量、人数、次数等离散数值调整时使用。
- description: 通过加减按钮输入数字。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `value`: any; expression - 当前数，支持 number/null 或 stringMode 下的 string
- `defaultValue`: any; expression; default=0 - 默认值
- `min`: number; expression - 最小值
- `max`: number; expression - 最大值
- `step`: number; expression; default=1 - 每次增加或减少的值
- `digits`: number; expression - 格式化到小数点后固定位数
- `allowEmpty`: boolean; expression; default=false - 是否允许内容为空
- `disabled`: boolean; expression; default=false - 是否禁用
- `inputReadOnly`: boolean; expression; default=false - 输入框是否只读
- `stringMode`: boolean; expression; default=false - 是否开启高精度字符值模式
- `formatter`: function; expression - 格式化展示数值
- `parser`: function; expression - 将输入解析为对应数字
- `style`: object; expression - 根节点样式对象，支持 Stepper CSS 变量

## Events

- `onChange`: 变化时触发 Params: value:number | null | string.
- `onFocus`: 输入框获得焦点时触发 Params: event:React.FocusEvent<HTMLInputElement>.
- `onBlur`: 输入框失去焦点时触发 Params: event:React.FocusEvent<HTMLInputElement>.

## Children

- type: `none` - Stepper 不接收子节点

## Example Index

- Local progressive example index: `../../examples/data-entry/stepper.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/stepper/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
