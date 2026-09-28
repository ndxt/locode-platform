# Mask

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/mask/>
- category: `feedback`
- runtimeType: `antdMobile.Mask`
- usageScenario: 自定义弹层、抽屉、引导等需要遮罩背景时使用。
- description: 覆盖页面背景并突出前景内容。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `visible`: boolean; expression; default=true - 是否显示
- `color`: any; expression; default=black - 背景蒙层颜色，支持 'black'、'white' 或自定义颜色
- `opacity`: any; expression; default=default - 透明度，支持 'default'、'thin'、'thick' 或 number
- `destroyOnClose`: boolean; expression; default=false - 不可见时是否销毁 DOM 结构
- `forceRender`: boolean; expression; default=false - 是否强制渲染内容
- `disableBodyScroll`: boolean; expression; default=true - 是否禁用 body 滚动
- `getContainer`: any; expression - 指定挂载的 HTML 节点
- `stopPropagation`: array; expression; default=["click"] - 阻止冒泡的事件列表
- `style`: object; expression - 根节点样式对象，支持 Mask CSS 变量

## Events

- `afterShow`: 完全展示后触发
- `afterClose`: 完全关闭后触发
- `onMaskClick`: 点击蒙层自身触发 Params: event:React.MouseEvent<HTMLDivElement>.

## Children

- type: `nodes` - 遮罩中展示的前景内容

## Example Index

- Local progressive example index: `../../examples/feedback/mask.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/mask/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
