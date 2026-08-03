# DatePicker

Source: `packages/schema/contracts/page`

- category: `data-entry`
- runtimeType: `antd.DatePicker`

## Props

- `allowClear`: any; expression; default=true - 是否显示清除按钮
- `autoFocus`: boolean; expression; default=false - 自动获取焦点
- `bordered`: boolean; expression; default=true - 是否有边框
- `disabled`: boolean; expression; default=false - 是否禁用
- `disabledDate`: function - 不可选择的日期
- `format`: any; expression; default=YYYY-MM-DD - 展示的日期格式
- `open`: boolean; expression - 控制弹层是否展开
- `picker`: enum; expression; default=date; enum=date | week | month | quarter | year - 设置选择器类型
- `placeholder`: string; expression - 输入框提示文字
- `placement`: enum; expression; default=bottomLeft; enum=bottomLeft | bottomRight | topLeft | topRight - 日期选择框弹出的位置
- `showTime`: any; expression - 增加时间选择功能
- `showToday`: boolean; expression; default=true - 是否展示"今天"按钮
- `size`: enum; expression; enum=large | middle | small - 输入框大小
- `status`: enum; expression; enum=error | warning - 校验状态
- `value`: any; expression - 日期

## Events

- `onChange`: 时间发生变化的回调 Params: date:any, dateString:string.
- `onOpenChange`: 弹出日历和关闭日历的回调 Params: open:boolean.
- `onPanelChange`: 日历面板切换的回调 Params: date:any, mode:string.

## Children

- type: `none`

## Date Values

- Use `utils.dayjs()` for default or echoed DatePicker values in expressions.
- Do not generate bare `dayjs()`; the page runtime exposes date helpers under `utils`.
- Before submitting DatePicker values to Gateway APIs, format them to the SQL/API contract string.
  Raw Dayjs values serialize to ISO timestamps such as `2026-06-18T07:21:47.586Z`, which do not
  match SQL such as `TO_DATE(:date, 'YYYY-MM-DD')`.

```json
{
  "type": "callGateway",
  "gatewayFileId": "save-api",
  "method": "POST",
  "data": "{{ (function() { var values = Object.assign({}, params.values || {}); var d = values.receiveDate; values.receiveDate = d && typeof d.format === 'function' ? d.format('YYYY-MM-DD') : (d ? String(d).slice(0, 10) : d); return values; })() }}"
}
```
