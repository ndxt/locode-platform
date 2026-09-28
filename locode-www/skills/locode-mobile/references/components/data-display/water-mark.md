# WaterMark

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/water-mark/>
- category: `data-display`
- runtimeType: `antdMobile.WaterMark`
- usageScenario: 适用于防止信息盗用。
- description: 页面上添加特定的文字或图案。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `content`: any; expression - 水印文字内容，可为 string 或 string[]
- `image`: string; expression - 图片源，优先使用图片渲染水印
- `imageWidth`: number; expression; default=120 - 图片宽度
- `imageHeight`: number; expression; default=64 - 图片高度
- `fontColor`: string; expression; default=rgba(0,0,0,.15) - 水印文字颜色
- `fontStyle`: enum; expression; default=normal; enum=none | normal | italic | oblique - 文字样式
- `fontFamily`: string; expression; default=sans-serif - 字体
- `fontWeight`: any; expression; default=normal - 字重，可为 normal、light、weight 或 number
- `fontSize`: any; expression; default=14 - 文字大小
- `fullPage`: boolean; expression; default=true - 是否覆盖整个页面
- `gapX`: number; expression; default=24 - 水印之间的水平间距
- `gapY`: number; expression; default=48 - 水印之间的垂直间距
- `width`: number; expression; default=120 - 水印宽度
- `height`: number; expression; default=64 - 水印高度
- `rotate`: number; expression; default=-22 - 水印绘制时旋转角度，单位度
- `zIndex`: number; expression; default=2000 - 追加的水印元素 z-index
- `className`: string; expression - 根节点类名
- `style`: object; expression - 根节点样式对象，支持 WaterMark CSS 变量

## Events

- none

## Children

- type: `none` - WaterMark 内容由 content 或 image 属性提供

## Example Index

- Local progressive example index: `../../examples/data-display/water-mark.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/water-mark/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
