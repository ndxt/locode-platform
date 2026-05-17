# Cascader

Source: `packages/schema/contracts/page`

- category: `data-entry`
- runtimeType: `antd.Cascader`

## Props

- `allowClear`: any; expression; default=true - 是否显示清除按钮
- `autoFocus`: boolean; expression; default=false - 自动获取焦点
- `changeOnSelect`: boolean; expression; default=false - 点选每级菜单选项值都会发生变化
- `defaultValue`: array - 默认值
- `disabled`: boolean; expression; default=false - 是否禁用
- `expandTrigger`: enum; expression; enum=click | hover - 次级菜单的展开方式
- `fieldNames`: object; expression - 自定义字段名
- `loadData`: function - 用于动态加载选项
- `maxTagCount`: any; expression - 多选模式下最多显示的标签数
- `multiple`: boolean; expression; default=false - 是否支持多选
- `open`: boolean; expression - 是否展开下拉菜单
- `options`: array; expression - 可选项数据源
- `placeholder`: string; expression - 输入框占位文本
- `showSearch`: any; expression - 是否支持搜索
- `size`: enum; expression; enum=large | middle | small - 输入框大小
- `status`: enum; expression; enum=error | warning - 校验状态
- `value`: array; expression - 指定选中项

## Events

- `onChange`: 选择完成后的回调 Params: value:any[], selectedOptions:any[].
- `onOpenChange`: 下拉菜单展开关闭的回调 Params: open:boolean.
- `onSearch`: 搜索时的回调 Params: value:string.

## Children

- type: `none`

