# CalendarPickerView

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/calendar-picker-view/>
- category: `experimental`
- runtimeType: `antdMobile.CalendarPickerView`
- usageScenario: 需要在页面内固定展示日期选择器时使用。
- description: 内嵌式日历选择视图。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `value`: any; expression - 选择的日期，单选为 Date|null，范围为 [Date, Date]|null
- `defaultValue`: any; expression - 默认选择的日期
- `selectionMode`: enum; expression; enum=single | range - 选择模式，不设置表示不支持选择
- `allowClear`: boolean; expression; default=true - 是否允许再次点击后清除
- `min`: any; expression - 可选择范围的最小值
- `max`: any; expression - 可选择范围的最大值
- `weekStartsOn`: enum; expression; default=Sunday; enum=Monday | Sunday - 每周以周几作为第一天
- `renderTop`: function; expression - 日期顶部信息渲染函数
- `renderBottom`: function; expression - 日期底部信息渲染函数
- `renderLabel`: function; expression - 标注信息渲染函数
- `renderDate`: function; expression - 自定义日期渲染函数
- `shouldDisableDate`: function; expression - 判断日期是否可选
- `title`: any; expression; default=日期选择 - 日期选择器标题

## Events

- `onChange`: 选择日期变化时触发 Params: value:Date | [Date, Date] | null.

## Children

- type: `none` - CalendarPickerView 由日期数据渲染

## Example Index

- Local progressive example index: `../../examples/experimental/calendar-picker-view.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/calendar-picker-view/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
