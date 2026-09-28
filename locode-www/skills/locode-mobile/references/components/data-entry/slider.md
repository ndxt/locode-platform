# Slider

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/slider/>
- category: `data-entry`
- runtimeType: `antdMobile.Slider`
- usageScenario: 音量、价格、比例、阈值等连续值输入时使用。
- description: 通过滑动选择数值或范围。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `value`: any; expression - 当前值，支持 number 或 [number, number]
- `defaultValue`: any; expression; default=0 - 默认值；range 模式下通常为 [0, 0]
- `min`: number; expression; default=0 - 最小值
- `max`: number; expression; default=100 - 最大值
- `step`: number; expression; default=1 - 步距
- `range`: boolean; expression; default=false - 是否为双滑块
- `disabled`: boolean; expression; default=false - 是否禁用
- `ticks`: boolean; expression; default=false - 是否显示刻度
- `marks`: object; expression - 刻度标记
- `popover`: any; expression; default=false - 拖动时是否显示悬浮提示，支持 boolean 或函数
- `residentPopover`: boolean; expression; default=false - popover 是否常驻显示
- `icon`: SchemaNode; expression - 滑块图标
- `style`: object; expression - 根节点样式对象，支持 Slider CSS 变量

## Events

- `onChange`: 拖拽滑块时触发 Params: value:number | [number, number].
- `onAfterChange`: 触摸结束时触发 Params: value:number | [number, number].

## Children

- type: `none` - Slider 不接收子节点

## Example Index

- Local progressive example index: `../../examples/data-entry/slider.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/slider/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
