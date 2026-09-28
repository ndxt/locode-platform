# ResultPage

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/result-page/>
- category: `experimental`
- runtimeType: `antdMobile.ResultPage`
- usageScenario: 需要展示更完整的成功、失败、处理中等结果页时使用。
- description: 结果页面。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `status`: enum; expression; default=info; enum=success | error | info | waiting | warning - 状态类型
- `title`: any; expression - 标题
- `description`: any; expression - 描述
- `details`: array; expression - 详细信息，超过三条自动折叠
- `icon`: SchemaNode; expression - 自定义 icon
- `primaryButtonText`: any; expression - 主要操作按钮文字
- `secondaryButtonText`: any; expression - 辅助操作按钮文字
- `style`: object; expression - 根节点样式对象，支持 ResultPage CSS 变量

## Events

- `onPrimaryButtonClick`: 点击主要操作按钮后触发 Params: event:React.MouseEvent<HTMLButtonElement>.
- `onSecondaryButtonClick`: 点击辅助操作按钮后触发 Params: event:React.MouseEvent<HTMLButtonElement>.

## Children

- type: `nodes` - 页面内容，推荐 ResultPage.Card / Card

## Example Index

- Local progressive example index: `../../examples/experimental/result-page.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/result-page/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
