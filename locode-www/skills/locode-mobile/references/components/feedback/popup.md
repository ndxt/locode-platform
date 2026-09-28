# Popup

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/popup/>
- category: `feedback`
- runtimeType: `antdMobile.Popup`
- usageScenario: 底部面板、筛选面板、编辑面板、详情抽屉等场景。
- description: 从屏幕边缘弹出的通用容器。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `visible`: boolean; expression; default=false - 是否显示
- `closeOnMaskClick`: boolean; expression; default=false - 点击背景蒙层后是否关闭
- `destroyOnClose`: boolean; expression; default=false - 不可见时是否销毁 DOM 结构
- `forceRender`: boolean; expression; default=false - 是否强制渲染内容
- `disableBodyScroll`: boolean; expression; default=true - 是否禁用 body 滚动
- `getContainer`: any; expression - 指定挂载的 HTML 节点
- `stopPropagation`: array; expression; default=["click"] - 阻止冒泡的事件列表
- `position`: enum; expression; default=bottom; enum=bottom | top | left | right - 弹出位置
- `mask`: boolean; expression; default=true - 是否展示蒙层
- `showCloseButton`: boolean; expression; default=false - 是否显示关闭按钮
- `closeOnSwipe`: boolean; expression; default=false - 是否支持滑动关闭
- `closeIcon`: SchemaNode; expression - 自定义关闭按钮图标
- `bodyClassName`: string; expression - 内容区域类名
- `bodyStyle`: object; expression - 内容区域样式
- `maskClassName`: string; expression - 遮罩类名
- `maskStyle`: object; expression - 遮罩样式
- `style`: object; expression - 容器样式，支持 Popup CSS 变量

## Events

- `afterShow`: 完全展示后触发
- `afterClose`: 完全关闭后触发
- `onClose`: 关闭时触发
- `onMaskClick`: 点击蒙层触发 Params: event:React.MouseEvent.
- `onClick`: 点击容器时触发 Params: event:React.MouseEvent<HTMLDivElement>.

## Children

- type: `nodes` - 弹出层内容

## Example Index

- Local progressive example index: `../../examples/feedback/popup.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/popup/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
