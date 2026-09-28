# DatePicker

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/picker/>
- category: `data-entry`
- runtimeType: `antdMobile.DatePicker`
- usageScenario: 日期、时间、月份、季度等时间值需要移动端滚轮选择时使用。
- description: Picker 系列中的日期时间选择弹层。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `value`: any; expression - 选中值
- `defaultValue`: any; expression - 默认选中值
- `min`: any; expression - 最小值，默认十年前
- `max`: any; expression - 最大值，默认十年后
- `precision`: enum; expression; default=day; enum=year | month | day | hour | minute | second | week | week-day | quarter - 选择精度
- `visible`: boolean; expression; default=false - 是否显示日期选择器
- `title`: any; expression - 标题
- `mouseWheel`: boolean; expression; default=false - 是否允许鼠标滚轮选择
- `destroyOnClose`: boolean; expression; default=false - 不可见时是否销毁 DOM 结构
- `forceRender`: boolean; expression; default=false - 是否强制渲染内容
- `tillNow`: boolean; expression - 是否展示“至今”
- `filter`: function; expression - 过滤可供选择的时间
- `renderLabel`: function; expression - 自定义渲染每列展示的内容
- `style`: object; expression - 根节点样式对象，支持 DatePicker CSS 变量

## Events

- `onConfirm`: 确认时触发 Params: value:PickerDate.
- `onSelect`: 选项改变时触发 Params: value:PickerDate.

## Children

- type: `mixed` - 所选项渲染内容，可配置函数或展示节点

## Example Index

- Local progressive example index: `../../examples/data-entry/date-picker.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/picker/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
