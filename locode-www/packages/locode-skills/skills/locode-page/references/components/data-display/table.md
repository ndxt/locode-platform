# Table

Source: `packages/schema/contracts/page`

- category: `data-display`
- runtimeType: `antd.Table`
- usageScenario: 展示多行结构化数据列表，支持分页、排序、筛选

## Props

- `rowKey`: any; expression - 行主键，支持字符串字段名或函数
- `dataSource`: array; expression - 表格数据数组，每一项对应一行记录；建议配合 rowKey 指定稳定主键。
- `columns`: array; expression - 表格列配置，定义每列的标题、字段、宽度、对齐等常用行为。
- `loading`: boolean; expression; default=false - 控制表格加载状态，可绑定布尔变量展示加载中效果。
- `bordered`: boolean; expression; default=false - 是否展示表格外边框和列边框。
- `size`: enum; expression; enum=small | middle | large - 表格尺寸，影响单元格间距和整体密度。
- `showHeader`: boolean; expression; default=true - 是否显示表头
- `rowHoverable`: boolean; expression; default=true - 是否启用行 hover 效果
- `tableLayout`: enum; expression; enum=auto | fixed - 表格元素的 table-layout 属性
- `virtual`: boolean; expression; default=false - 是否启用虚拟滚动
- `sortDirections`: array; expression; default=["ascend","descend"]; enum=ascend | descend - 支持的排序方向
- `showSorterTooltip`: any; expression - 表头排序 tooltip 配置
- `scroll`: object; expression - 配置表格滚动区域，可设置横向或纵向滚动尺寸。
- `sticky`: any; expression - 设置粘性表头和滚动条，可配置顶部或滚动条偏移。
- `expandable`: object; expression - 配置展开行或树形数据的展示行为。
- `pagination`: any; expression - 配置分页器；设为 false 时不展示分页并禁用分页行为。
- `rowSelection`: object; expression - 配置表格行选择功能，支持多选、单选、受控选中和自定义选择列。
- `classNames`: object; expression - Table 语义化 DOM className 映射
- `styles`: object; expression - Table 语义化 DOM style 映射
- `locale`: object; expression - 表格文案配置
- `components`: object; expression - 覆盖默认表格元素
- `title`: function - 表格标题渲染函数
- `footer`: function - 表格尾部渲染函数
- `summary`: function - 总结栏渲染函数
- `rowClassName`: function - 行 className 函数
- `getPopupContainer`: function - 设置表格内浮层渲染父节点
- `editable`: object; expression - 扩展字段：editingKey 等

## Events

- `onChange` Params: pagination:any, filters:any, sorter:any, extra:any.
- `rowSelection.onChange` Params: selectedRowKeys:any[], selectedRows:any[], info:any.

## Children

- type: `none`

## Column render

- `props.columns[].render` must be a PageSchema node object such as `{ "component": "Space", ... }`.
  Do not generate stringified render functions like `"{{ function(text, record) { ... } }}"`; the
  engine strips non-node column renders.
- Render context exposes `text`, `record`, `item`, and `index`.
- Editable cell controls inside column renderers must be wrapped by `Form.Item` with a concrete
  `props.name` path, for example `["details", "{{ index }}", "applyBlankCertNum"]`.
- Operation columns titled `操作` must include a render node, `fixed: "right"`, and a stable `width`.

## Events

- `onChange` Params: pagination:any, filters:any, sorter:any, extra:any.
- `rowSelection.onChange` Params: selectedRowKeys:any[], selectedRows:any[], info:any.

## Children

- type: `none`
