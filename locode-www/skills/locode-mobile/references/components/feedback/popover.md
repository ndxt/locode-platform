# Popover

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/popover/>
- category: `feedback`
- runtimeType: `antdMobile.Popover`
- usageScenario: 更多操作、局部说明、轻量菜单等不适合全屏弹出时使用。
- description: 依附触发元素展示浮层内容。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `content`: SchemaNode; expression - 弹出内容
- `visible`: boolean; expression - 受控模式下是否展示弹出内容
- `defaultVisible`: boolean; expression; default=false - 默认是否显隐
- `placement`: enum; expression; default=top; enum=top | top-start | top-end | right | right-start | right-end | bottom | bottom-start | bottom-end | left | left-start | left-end - 气泡框位置
- `mode`: enum; expression; default=light; enum=light | dark - 亮色或黑色模式
- `trigger`: enum; expression; enum=click - 触发方式
- `destroyOnHide`: boolean; expression; default=false - 隐藏时是否销毁 tooltip 内容
- `stopPropagation`: array; expression; default=["click"] - 阻止冒泡的事件列表
- `style`: object; expression - 根节点样式对象，支持 Popover CSS 变量

## Events

- `onVisibleChange`: 显示隐藏时触发 Params: visible:boolean.

## Children

- type: `nodes` - 触发 Popover 的元素

## Example Index

- Local progressive example index: `../../examples/feedback/popover.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/popover/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
