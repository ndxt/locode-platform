# TimePicker

Source: `packages/schema/contracts/page`

- category: `data-entry`
- runtimeType: `antd.TimePicker`

## Props

- `allowClear`: any; expression; default=true - 是否显示清除按钮
- `autoFocus`: boolean; expression; default=false - 自动获取焦点
- `bordered`: boolean; expression; default=true - 是否有边框
- `disabled`: boolean; expression; default=false - 是否禁用
- `format`: string; expression; default=HH:mm:ss - 展示的时间格式
- `hourStep`: number; expression - 小时选项间隔
- `minuteStep`: number; expression - 分钟选项间隔
- `open`: boolean; expression - 面板是否打开
- `placeholder`: string; expression - 输入框提示文字
- `secondStep`: number; expression - 秒选项间隔
- `showNow`: boolean; expression; default=true - 是否展示"此刻"按钮
- `size`: enum; expression; enum=large | middle | small - 输入框大小
- `status`: enum; expression; enum=error | warning - 校验状态
- `value`: any; expression - 当前时间

## Events

- `onChange`: 时间发生变化的回调 Params: time:any, timeString:string.
- `onOpenChange`: 面板打开/关闭时的回调 Params: open:boolean.

## Children

- type: `none`

