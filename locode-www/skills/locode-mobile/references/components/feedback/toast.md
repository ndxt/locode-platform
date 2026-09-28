# Toast

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/toast/>
- category: `feedback`
- runtimeType: `antdMobile.Toast`
- usageScenario: 操作成功、失败、加载中等不需要阻断用户的短反馈。
- description: 轻量全局反馈提示。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `content`: any; expression - Toast 文本内容
- `icon`: any; expression - Toast 图标，支持 'success'、'fail'、'loading' 或自定义节点
- `duration`: number; expression; default=2000 - 提示持续时间，0 表示不自动关闭
- `position`: enum; expression; default=center; enum=top | bottom | center - 垂直方向显示位置
- `maskClickable`: boolean; expression; default=true - 是否允许背景点击
- `getContainer`: any; expression - 指定挂载的 HTML 节点
- `maskClassName`: string; expression - 遮罩类名
- `maskStyle`: object; expression - 遮罩样式
- `stopPropagation`: array; expression; default=["click"] - 阻止冒泡的事件列表

## Events

- `afterClose`: 完全关闭后触发

## Children

- type: `none` - Toast 为命令式提示能力，内容由 content 提供

## Example Index

- Local progressive example index: `../../examples/feedback/toast.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/toast/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
