# Mentions

Source: `packages/schema/contracts/page`

- category: `data-entry`
- runtimeType: `antd.Mentions`

## Props

- `autoFocus`: boolean; expression; default=false - 自动获取焦点
- `defaultValue`: string - 默认值
- `disabled`: boolean; expression; default=false - 是否禁用
- `filterOption`: any; expression - 筛选菜单项
- `notFoundContent`: SchemaNode - 当下拉列表为空时显示的内容
- `open`: boolean; expression - 是否展开下拉菜单
- `options`: array; expression - 下拉菜单数据
- `placeholder`: string; expression - 输入框提示
- `prefix`: array; expression; default=["@"] - 设置触发关键字
- `split`: string; expression; default=  - 设置选中项前后分隔符
- `status`: enum; expression; enum=error | warning - 校验状态
- `value`: string; expression - 输入框的值

## Events

- `onChange`: 输入框值变化时的回调 Params: value:string.
- `onSelect`: 选择下拉项时的回调 Params: option:object.
- `onSearch`: 搜索时的回调 Params: value:string.
- `onFocus`: 获得焦点时的回调
- `onBlur`: 失去焦点时的回调

## Children

- type: `none`

