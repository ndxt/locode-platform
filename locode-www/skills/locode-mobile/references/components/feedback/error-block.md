# ErrorBlock

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/error-block/>
- category: `feedback`
- runtimeType: `antdMobile.ErrorBlock`
- usageScenario: 页面加载失败、服务异常、无权限等需要给出异常说明时使用。
- description: 展示网络、页面或业务异常状态。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `status`: enum; expression; default=default; enum=default | disconnected | empty | busy - 默认错误类型
- `title`: any; expression - 标题
- `description`: any; expression - 描述
- `fullPage`: boolean; expression; default=false - 是否为整页异常
- `image`: any; expression - 图片
- `style`: object; expression - 根节点样式对象，支持 ErrorBlock CSS 变量

## Events

- none

## Children

- type: `none` - ErrorBlock 不接收子节点

## Example Index

- Local progressive example index: `../../examples/feedback/error-block.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/error-block/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
