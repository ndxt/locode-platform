# Avatar

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/avatar/>
- category: `data-display`
- runtimeType: `antdMobile.Avatar`
- usageScenario: 需要更加直观地展现人物或事物特征时使用。
- description: 用来代表用户或事物。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `src`: string; required; expression - 头像的图片地址
- `alt`: string; expression - 图片描述
- `fit`: enum; expression; default=cover; enum=contain | cover | fill | none | scale-down - 图片填充模式
- `fallback`: SchemaNode; expression - 占位图，不配置时使用默认占位图
- `lazy`: boolean; expression; default=false - 是否懒加载图片
- `className`: string; expression - 根节点类名
- `style`: object; expression - 根节点样式对象，支持 Avatar CSS 变量

## Events

- `onClick`: 头像点击事件 Params: event:React.MouseEvent<HTMLDivElement | HTMLImageElement>.
- `onError`: 图片加载失败时触发 Params: event:React.SyntheticEvent<HTMLImageElement>.
- `onLoad`: 图片加载完成时触发 Params: event:React.SyntheticEvent<HTMLImageElement>.

## Children

- type: `none` - Avatar 内容由 src 和 fallback 提供

## Example Index

- Local progressive example index: `../../examples/data-display/avatar.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/avatar/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
