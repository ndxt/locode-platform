# Tag

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/tag/>
- category: `data-display`
- runtimeType: `antdMobile.Tag`
- usageScenario: 标记事物属性、维度或进行分类时使用。
- description: 进行标记和分类的小标签。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `color`: any; expression; default=default - 标签色，可为 'default' | 'primary' | 'success' | 'warning' | 'danger' 或自定义颜色
- `fill`: enum; expression; default=solid; enum=solid | outline - 填充模式
- `round`: boolean; expression; default=false - 是否圆角
- `className`: string; expression - 根节点类名
- `style`: object; expression - 根节点样式对象，支持 Tag CSS 变量

## Events

- `onClick`: 标签点击事件 Params: event:React.MouseEvent<HTMLSpanElement>.

## Children

- type: `mixed` - 标签文本或子节点

## Example Index

- Local progressive example index: `../../examples/data-display/tag.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/tag/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
