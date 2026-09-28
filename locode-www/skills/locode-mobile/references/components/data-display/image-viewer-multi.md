# ImageViewer.Multi

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/image-viewer/>
- category: `data-display`
- runtimeType: `antdMobile.ImageViewer.Multi`
- usageScenario: 需要预览多张图片并支持切换索引时使用。
- description: 支持多张图片切换的图片查看器。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `images`: array; expression; default=[] - 图片资源 url 列表
- `defaultIndex`: number; expression; default=0 - 默认显示第几张图片
- `visible`: boolean; expression; default=false - 是否显示
- `maxZoom`: any; expression; default=3 - 最大缩放比例，可为 number 或 'auto'
- `classNames`: object; expression - 语义化 class，支持 { mask, body }
- `mask`: object; expression - 遮罩层属性，例如 { onClick }
- `renderFooter`: function; expression - 渲染底部额外内容
- `imageRender`: function; expression - 自定义渲染内容
- `getContainer`: any; expression - 指定挂载的 HTML 节点

## Events

- `onClose`: 关闭时触发
- `afterClose`: 完全关闭后触发
- `onIndexChange`: 切换图片时触发 Params: index:number.

## Children

- type: `none` - ImageViewer.Multi 内容由 images 和渲染函数提供

## Example Index

- Local progressive example index: `../../examples/data-display/image-viewer-multi.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/image-viewer/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
