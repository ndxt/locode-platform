# TreeSelect

Source: `packages/schema/contracts/page`

- category: `data-entry`
- runtimeType: `antd.TreeSelect`

## Props

- `allowClear`: any; expression; default=false - 是否显示清除按钮
- `autoClearSearchValue`: boolean; expression; default=true - 是否在选中项后清空搜索框
- `defaultValue`: any - 默认值
- `disabled`: boolean; expression; default=false - 是否禁用
- `dropdownMatchSelectWidth`: any; expression; default=true - 下拉菜单和选择器同宽
- `dropdownRender`: function - 自定义下拉框内容
- `fieldNames`: object; expression - 自定义字段名
- `filterTreeNode`: function - 筛选节点的方法
- `labelInValue`: boolean; expression; default=false - 是否把每个选项的 label 包装到 value 中
- `loadData`: function - 异步加载数据
- `maxTagCount`: any; expression - 最多显示多少个 tag
- `multiple`: boolean; expression; default=false - 是否支持多选
- `open`: boolean; expression - 是否展开下拉菜单
- `placeholder`: string; expression - 输入框占位文本
- `searchValue`: string; expression - 搜索框的值
- `showCheckedStrategy`: enum; expression; enum=SHOW_ALL | SHOW_PARENT | SHOW_CHILD - 回显策略
- `showSearch`: any; expression; default=false - 是否支持搜索
- `size`: enum; expression; enum=large | middle | small - 选择器大小
- `status`: enum; expression; enum=error | warning - 校验状态
- `treeCheckable`: any; expression - 是否显示 checkbox
- `treeData`: array; expression - treeNodes 数据
- `treeDefaultExpandAll`: boolean; expression; default=false - 默认展开所有树节点
- `treeDefaultExpandedKeys`: array; expression - 默认展开的树节点
- `treeExpandedKeys`: array; expression - 展开的树节点
- `value`: any; expression - 当前选中的值

## Events

- `onChange`: 选中树节点时调用此函数 Params: value:any, label:any, extra:object.
- `onSearch`: 搜索时调用此函数 Params: value:string.
- `onSelect`: 选中树节点时调用此函数 Params: value:any, node:object, extra:object.
- `onTreeExpand`: 展开节点时调用此函数 Params: expandedKeys:any[].
- `onDropdownVisibleChange`: 展开下拉菜单的回调 Params: visible:boolean.

## Children

- type: `none`

