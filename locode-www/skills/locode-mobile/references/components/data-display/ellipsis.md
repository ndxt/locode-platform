# Ellipsis

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/ellipsis/>
- category: `data-display`
- runtimeType: `antdMobile.Ellipsis`
- usageScenario: 文本内容长度或高度超过列宽、行高，或自适应变窄时使用。
- description: 展示空间不足时，隐去部分内容并用省略号替代。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `content`: string; required; expression; default= - 文本内容
- `direction`: enum; expression; default=end; enum=start | end | middle - 省略位置
- `rows`: number; expression; default=1 - 展示几行
- `expandText`: any; expression; default= - 展开操作的文案
- `collapseText`: any; expression; default= - 收起操作的文案
- `defaultExpanded`: boolean; expression; default=false - 是否默认展开
- `stopPropagationForActionButtons`: array; expression; default=[] - 阻止展开/收起操作冒泡的事件列表
- `className`: string; expression - 根节点类名
- `style`: object; expression - 根节点样式对象

## Events

- `onContentClick`: 点击文本内容时触发 Params: event:React.MouseEvent<HTMLDivElement>.
- `onExpand`: 展开或收起的回调 Params: expanded:boolean, info:{ event: React.MouseEvent<HTMLAnchorElement> }. ActionChain event array: event[0]=expanded, event[1]=info.

## Children

- type: `none` - Ellipsis 内容由 content 属性提供

## Example Index

- Local progressive example index: `../../examples/data-display/ellipsis.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/ellipsis/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
