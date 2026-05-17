# DatePicker.RangePicker

Source: `packages/schema/contracts/page`

- category: `data-entry`
- runtimeType: `antd.DatePicker.RangePicker`

## Props

- `allowClear`: any; expression; default=true - 是否显示清除按钮
- `allowEmpty`: array; expression - 允许起始项部分为空
- `bordered`: boolean; expression; default=true - 是否有边框
- `disabled`: boolean; expression; default=false - 是否禁用
- `format`: any; expression; default=YYYY-MM-DD - 展示的日期格式
- `open`: boolean; expression - 控制弹层是否展开
- `picker`: enum; expression; default=date; enum=date | week | month | quarter | year - 设置选择器类型
- `placeholder`: array; expression - 输入框提示文字
- `presets`: array; expression - 预设范围
- `showTime`: any; expression - 增加时间选择功能
- `size`: enum; expression; enum=large | middle | small - 输入框大小
- `value`: array; expression - 日期

## Events

- `onChange`: 时间发生变化的回调 Params: dates:any[], dateStrings:string[].
- `onOpenChange`: 弹出日历和关闭日历的回调 Params: open:boolean.
- `onCalendarChange`: 待选日期发生变化的回调 Params: dates:any[], dateStrings:string[], info:object.

## Children

- type: `none`

