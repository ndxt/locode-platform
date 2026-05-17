# Rate

Source: `packages/schema/contracts/page`

- category: `data-entry`
- runtimeType: `antd.Rate`

## Props

- `allowClear`: boolean; expression; default=true - 是否允许再次点击后清除
- `allowHalf`: boolean; expression; default=false - 是否允许半选
- `character`: SchemaNode - 自定义字符
- `count`: number; expression; default=5 - star 总数
- `defaultValue`: number; default=0 - 默认值
- `disabled`: boolean; expression; default=false - 是否禁用
- `tooltips`: array; expression - 自定义每项的提示信息
- `value`: number; expression - 当前数

## Events

- `onChange`: 选择时的回调 Params: value:number.
- `onHoverChange`: 鼠标经过时数值变化的回调 Params: value:number.

## Children

- type: `none`

