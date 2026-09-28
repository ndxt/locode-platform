# Rate

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/rate/>
- category: `data-entry`
- runtimeType: `antdMobile.Rate`
- usageScenario: 评价、满意度、等级选择等评分场景。
- description: 用星级等形式表达评分。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `value`: number; expression - 当前评分
- `defaultValue`: number; expression; default=0 - 默认评分
- `count`: number; expression; default=5 - 星形总数
- `allowClear`: boolean; expression; default=true - 是否允许再次点击后清除
- `allowHalf`: boolean; expression; default=false - 是否允许半选
- `readOnly`: boolean; expression; default=false - 是否只读
- `character`: SchemaNode; expression - 自定义字符
- `style`: object; expression - 根节点样式对象，支持 Rate CSS 变量

## Events

- `onChange`: 选择时触发 Params: value:number.

## Children

- type: `none` - Rate 不接收子节点

## Example Index

- Local progressive example index: `../../examples/data-entry/rate.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/rate/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
