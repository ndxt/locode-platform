# Image

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/image/>
- category: `data-display`
- runtimeType: `antdMobile.Image`
- usageScenario: 需要展示图片，或加载大图时显示 loading、加载失败时做容错处理时使用。
- description: 可预览的图片。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `src`: string; expression - 图片地址
- `alt`: string; expression - 图片描述
- `width`: any; expression - 图片宽度，数字按 px 处理
- `height`: any; expression - 图片高度，数字按 px 处理
- `fit`: enum; expression; default=fill; enum=contain | cover | fill | none | scale-down - 图片填充模式
- `placeholder`: SchemaNode; expression - 加载时的占位
- `fallback`: SchemaNode; expression - 加载失败的占位
- `lazy`: boolean; expression; default=false - 是否懒加载图片
- `draggable`: boolean; expression; default=false - 是否允许用户拖拽图片
- `crossOrigin`: enum; expression; enum=anonymous | use-credentials - 原生 img crossOrigin 属性
- `decoding`: enum; expression; enum=sync | async | auto - 原生 img decoding 属性
- `loading`: enum; expression; enum=eager | lazy - 原生 img loading 属性
- `referrerPolicy`: string; expression - 原生 img referrerPolicy 属性
- `sizes`: string; expression - 原生 img sizes 属性
- `srcSet`: string; expression - 原生 img srcSet 属性
- `useMap`: string; expression - 原生 img useMap 属性
- `id`: string; expression - 原生 img id 属性
- `className`: string; expression - 根节点类名
- `style`: object; expression - 根节点样式对象，支持 Image CSS 变量

## Events

- `onClick`: 图片点击事件 Params: event:React.MouseEvent<HTMLImageElement>.
- `onContainerClick`: 容器点击事件 Params: event:React.MouseEvent<HTMLDivElement>.
- `onError`: 加载失败时触发 Params: event:React.SyntheticEvent<HTMLImageElement>.
- `onLoad`: 图片加载完时触发 Params: event:React.SyntheticEvent<HTMLImageElement>.

## Children

- type: `none` - Image 内容由 src、placeholder 和 fallback 提供

## Example Index

- Local progressive example index: `../../examples/data-display/image.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/image/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
