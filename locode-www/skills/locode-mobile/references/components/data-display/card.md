# Card

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/card/>
- category: `data-display`
- runtimeType: `antdMobile.Card`
- usageScenario: 承载文字、列表、图片、段落等内容，便于用户浏览内容时使用。
- description: 通用卡片容器。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `title`: any; expression - header 左边区域
- `icon`: SchemaNode; expression - header 左边图标
- `extra`: SchemaNode; expression - header 右边区域
- `headerClassName`: string; expression - header 自定义类名
- `headerStyle`: object; expression - header 自定义样式
- `bodyClassName`: string; expression - body 自定义类名
- `bodyStyle`: object; expression - body 自定义样式
- `className`: string; expression - 根节点类名
- `style`: object; expression - 根节点样式对象，支持 Card CSS 变量

## Events

- `onClick`: 卡片点击事件 Params: event:React.MouseEvent<HTMLDivElement>.
- `onHeaderClick`: header 区域点击事件 Params: event:React.MouseEvent<HTMLDivElement>.
- `onBodyClick`: body 区域点击事件 Params: event:React.MouseEvent<HTMLDivElement>.

## Children

- type: `nodes` - 卡片 body 内容

## Example Index

- Local progressive example index: `../../examples/data-display/card.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/card/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
