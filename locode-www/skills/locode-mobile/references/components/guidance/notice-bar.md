# NoticeBar

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/notice-bar/>
- category: `guidance`
- runtimeType: `antdMobile.NoticeBar`
- usageScenario: 系统公告、风险提示、活动通知等需要醒目展示时使用。
- description: 展示横向通告或提醒信息。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `content`: any; expression - 公告内容
- `color`: enum; expression; default=default; enum=default | alert | error | info | success - 通告栏类型
- `closeable`: boolean; expression; default=false - 是否可关闭
- `icon`: SchemaNode; expression - 左侧广播图标
- `closeIcon`: SchemaNode; expression - 自定义关闭按钮图标
- `extra`: SchemaNode; expression - 额外操作区域，显示在关闭按钮左侧
- `delay`: number; expression; default=2000 - 开始滚动延迟，单位 ms
- `speed`: number; expression; default=50 - 滚动速度，单位 px/s
- `wrap`: boolean; expression; default=false - 是否多行展示
- `shape`: enum; expression; default=rectangular; enum=rectangular | neutral | rounded - 形状
- `bordered`: any; expression; default=block - 边框可见性，支持 'block' 或 boolean
- `style`: object; expression - 根节点样式对象，支持 NoticeBar CSS 变量

## Events

- `onClose`: 关闭时触发
- `onClick`: 点击时触发

## Children

- type: `none` - NoticeBar 内容由 content 提供

## Example Index

- Local progressive example index: `../../examples/guidance/notice-bar.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/notice-bar/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
