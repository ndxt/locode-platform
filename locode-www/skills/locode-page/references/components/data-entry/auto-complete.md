# AutoComplete

Source: `packages/schema/contracts/page`

- category: `data-entry`
- runtimeType: `antd.AutoComplete`

## Props

- `allowClear`: any; expression - 是否显示清除按钮
- `autoFocus`: boolean; expression; default=false - 自动获取焦点
- `backfill`: boolean; expression; default=false - 使用键盘选择选项时，自动填充输入框
- `defaultActiveFirstOption`: boolean; expression; default=true - 是否默认高亮第一个选项
- `defaultValue`: string - 默认值
- `disabled`: boolean; expression; default=false - 是否禁用
- `filterOption`: any; expression - 是否根据输入项进行筛选
- `open`: boolean; expression - 是否展开下拉菜单
- `options`: array; expression - 数据源
- `placeholder`: string; expression - 输入框提示
- `status`: enum; expression; enum=error | warning - 校验状态
- `value`: string; expression - 输入框的值

## Events

- `onChange`: 输入框值变化时的回调 Params: value:string.
- `onSelect`: 选中选项时的回调 Params: value:string, option:object.
- `onSearch`: 搜索补全项时的回调 Params: value:string.
- `onFocus`: 获得焦点时的回调
- `onBlur`: 失去焦点时的回调
- `onOpenChange`: 下拉菜单展开关闭的回调 Params: open:boolean.

## Children

- type: `none`

