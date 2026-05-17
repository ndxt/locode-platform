# Slider

Source: `packages/schema/contracts/page`

- category: `data-entry`
- runtimeType: `antd.Slider`

## Props

- `defaultValue`: any; default=0 - 默认值
- `disabled`: boolean; expression; default=false - 是否禁用
- `dots`: boolean; expression; default=false - 是否只能拖拽到刻度上
- `included`: boolean; expression; default=true - 是否包含坐标轴
- `marks`: object; expression - 刻度标记
- `max`: number; expression; default=100 - 最大值
- `min`: number; expression; default=0 - 最小值
- `range`: any; expression; default=false - 双滑块模式
- `reverse`: boolean; expression; default=false - 反向坐标轴
- `step`: number; expression; default=1 - 步长
- `tooltip`: object; expression - 设置 Tooltip 相关属性
- `value`: any; expression - 当前值
- `vertical`: boolean; expression; default=false - 是否垂直方向

## Events

- `onChange`: 当 Slider 的值发生改变时触发 Params: value:any.
- `onAfterChange`: 与 mouseup 触发时机一致 Params: value:any.

## Children

- type: `none`

