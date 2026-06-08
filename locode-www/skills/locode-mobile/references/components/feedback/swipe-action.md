# SwipeAction

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/swipe-action/>
- category: `feedback`
- runtimeType: `antdMobile.SwipeAction`
- usageScenario: 消息、订单、记录等列表项需要删除、置顶、更多操作时使用。
- description: 列表项左右滑动露出操作。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Keep Locode behavior in `events` and ActionChains; do not generate React callback functions in `props.onXxx`.

## Props

- `leftActions`: array; expression; default=[] - 左侧操作按钮列表
- `rightActions`: array; expression; default=[] - 右侧操作按钮列表
- `closeOnAction`: boolean; expression; default=true - 点击操作按钮时是否自动归位
- `closeOnTouchOutside`: boolean; expression; default=true - 点击其他区域时是否自动归位
- `stopPropagation`: array; expression; default=[] - 阻止冒泡的事件列表
- `style`: object; expression - 根节点样式对象，支持 SwipeAction CSS 变量

## Events

- `onAction`: 点击操作按钮时触发 Params: action:Action, event:React.MouseEvent.
- `onActionsReveal`: 按钮完全出现时触发 Params: side:left | right.
- `onClose`: 滑动条归位时触发

Locode ActionChain note: `onAction` has multiple runtime arguments, so `event` is an array. Use
`event[0]` for the action object and `event[0].key` for the clicked action key; do not use
`event.action.key`.

## Children

- type: `nodes` - 可滑动操作的列表项内容

## Example Index

- Local progressive example index: `../../examples/feedback/swipe-action.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/swipe-action/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
