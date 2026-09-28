# Button

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/button/>
- category: `general`
- runtimeType: `antdMobile.Button`
- usageScenario: 标记或封装一组操作命令，响应用户点击并触发业务逻辑。
- description: 用于开始一个即时操作。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `color`: enum; expression; default=default; enum=default | primary | success | warning | danger - 按钮颜色
- `fill`: enum; expression; default=solid; enum=solid | outline | none - 填充模式
- `size`: enum; expression; default=middle; enum=mini | small | middle | large - 按钮大小
- `shape`: enum; expression; default=default; enum=default | rounded | rectangular - 按钮形状
- `block`: boolean; expression; default=false - 是否是块级元素
- `disabled`: boolean; expression; default=false - 是否禁用
- `loading`: enum; expression; default=false; enum=false | true | auto - 是否处于加载状态，'auto' 会监听 onClick 的 Promise 状态
- `loadingText`: string; expression - 加载状态下额外展示的文字
- `loadingIcon`: SchemaNode; expression - 加载状态下的 icon 图标节点，不配置时使用默认 DotLoading
- `type`: enum; default=button; enum=button | submit | reset - 原生 button 元素的 type 属性
- `id`: string; expression - 原生 button 元素 id
- `form`: string; expression - 关联的原生 form 元素 id
- `className`: string; expression - 按钮类名
- `style`: object; expression - 按钮样式对象，支持 Ant Design Mobile Button CSS 变量

## Events

- `onClick`: 点击事件 Params: event:React.MouseEvent<HTMLButtonElement, MouseEvent>.
- `onMouseDown`: 鼠标按下事件 Params: event:React.MouseEvent<HTMLButtonElement, MouseEvent>.
- `onMouseUp`: 鼠标抬起事件 Params: event:React.MouseEvent<HTMLButtonElement, MouseEvent>.
- `onTouchStart`: 触摸开始事件 Params: event:React.TouchEvent<HTMLButtonElement>.
- `onTouchEnd`: 触摸结束事件 Params: event:React.TouchEvent<HTMLButtonElement>.

## Children

- type: `mixed` - 按钮文本或子节点

## Example Index

- Local progressive example index: `../../examples/general/button.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/button/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
