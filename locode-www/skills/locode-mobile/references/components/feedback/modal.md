# Modal

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/modal/>
- category: `feedback`
- runtimeType: `antdMobile.Modal`
- usageScenario: 展示需要用户关注的内容、表单或操作区域时使用。
- description: 移动端弹窗容器。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Keep Locode behavior in `events` and ActionChains; do not generate React callback functions in `props.onXxx`.

## Props

- `actions`: array; expression; default=[] - Modal 操作按钮列表
- `title`: any; expression - Modal 标题
- `content`: any; expression - Modal 内容
- `header`: SchemaNode; expression - 顶部区域
- `image`: string; expression - 图片 URL
- `visible`: boolean; expression; default=false - 是否显示
- `closeOnMaskClick`: boolean; expression; default=false - 点击背景蒙层后是否关闭
- `destroyOnClose`: boolean; expression; default=false - 不可见时是否销毁 DOM 结构
- `forceRender`: boolean; expression; default=false - 是否强制渲染内容
- `disableBodyScroll`: boolean; expression; default=true - 是否禁用 body 滚动
- `getContainer`: any; expression - 指定挂载的 HTML 节点
- `stopPropagation`: array; expression; default=["click"] - 阻止冒泡的事件列表
- `showCloseButton`: boolean; expression; default=false - 是否显示关闭按钮
- `closeOnAction`: boolean; expression; default=false - 点击操作按钮后是否关闭
- `bodyClassName`: string; expression - 内容区域类名
- `bodyStyle`: object; expression - 内容区域样式
- `maskClassName`: string; expression - 遮罩类名
- `maskStyle`: object; expression - 遮罩样式

## Events

- `afterShow`: 完全展示后触发
- `afterClose`: 完全关闭后触发
- `onClose`: 关闭时触发
- `onAction`: 点击操作按钮时触发 Params: action:Action, index:number.

Locode ActionChain note: `onAction` has multiple runtime arguments, so `event` is an array. Use
`event[0]` for the action object and `event[0].key` for the clicked action key; do not use
`event.action.key`.

## Children

- type: `none` - Modal 内容由 content/header/actions 提供

## Example Index

- Local progressive example index: `../../examples/feedback/modal.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/modal/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
