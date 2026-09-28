# ImageViewer

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/image-viewer/>
- category: `data-display`
- runtimeType: `antdMobile.ImageViewer`
- usageScenario: 需要点开图片查看细节，配合缩略图使用。
- description: 通过放大查看图片全貌。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `image`: string; expression - 图片资源 url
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

## Children

- type: `none` - ImageViewer 内容由 image 和渲染函数提供

## Example Index

- Local progressive example index: `../../examples/data-display/image-viewer.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/image-viewer/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
