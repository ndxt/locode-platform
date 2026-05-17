# ColorPicker

Source: `packages/schema/contracts/page`

- category: `data-entry`
- runtimeType: `antd.ColorPicker`

## Props

- `allowClear`: boolean; expression; default=false - 是否显示清除按钮
- `defaultValue`: any - 默认颜色值
- `disabled`: boolean; expression; default=false - 是否禁用
- `disabledAlpha`: boolean; expression; default=false - 禁用透明度选择
- `format`: enum; expression; enum=hex | rgb | hsb - 颜色格式
- `open`: boolean; expression - 是否显示弹出框
- `presets`: array; expression - 预设颜色
- `showText`: any; expression - 是否显示颜色文本
- `size`: enum; expression; enum=large | middle | small - 设置触发器大小
- `trigger`: enum; expression; default=click; enum=hover | click - 触发行为
- `value`: any; expression - 颜色值

## Events

- `onChange`: 颜色变化的回调 Params: value:any, css:string.
- `onOpenChange`: 面板打开状态变化回调 Params: open:boolean.
- `onClear`: 清除时的回调

## Children

- type: `node` - 自定义触发器

