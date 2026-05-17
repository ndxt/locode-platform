# Tree

Source: `packages/schema/contracts/page`

- category: `data-display`
- runtimeType: `antd.Tree`

## Props

- `treeData`: array; expression - 树形结构数据
- `checkable`: boolean; expression; default=false - 节点前添加 Checkbox
- `checkedKeys`: any; expression; default=[] - 选中复选框的树节点
- `defaultCheckedKeys`: array; default=[] - 默认选中复选框的树节点
- `checkStrictly`: boolean; expression; default=false - checkable 状态下节点选择完全受控
- `expandedKeys`: array; expression; default=[] - 展开指定的树节点
- `defaultExpandedKeys`: array; default=[] - 默认展开指定的树节点
- `defaultExpandAll`: boolean; default=false - 默认展开所有树节点
- `autoExpandParent`: boolean; expression; default=false - 是否自动展开父节点
- `selectedKeys`: array; expression - 设置选中的树节点
- `defaultSelectedKeys`: array; default=[] - 默认选中的树节点
- `selectable`: boolean; expression; default=true - 是否可选中
- `multiple`: boolean; expression; default=false - 支持点选多个节点
- `disabled`: boolean; expression; default=false - 将树禁用
- `draggable`: any; expression; default=false - 设置节点可拖拽
- `showIcon`: boolean; expression; default=false - 是否展示图标
- `icon`: SchemaNode - 自定义图标
- `showLine`: any; expression; default=false - 是否展示连接线
- `switcherIcon`: SchemaNode - 自定义树节点的展开/折叠图标
- `blockNode`: boolean; expression; default=false - 是否节点占据一行
- `loadData`: function - 异步加载数据
- `loadedKeys`: array; expression - 已经加载的节点
- `fieldNames`: object; expression; default={"title":"title","key":"key","children":"children"} - 自定义节点 title、key、children 的字段
- `filterTreeNode`: function - 按需筛选树节点
- `height`: number; expression - 设置虚拟滚动容器高度
- `virtual`: boolean; expression; default=true - 设置 false 时关闭虚拟滚动
- `titleRender`: function - 自定义渲染节点
- `allowDrop`: function - 是否允许拖拽时放置在该节点

## Events

- `onSelect`: 点击树节点触发 Params: selectedKeys:string[], info:any.
- `onCheck`: 点击复选框触发 Params: checkedKeys:any, info:any.
- `onExpand`: 展开/收起节点时触发 Params: expandedKeys:string[], info:any.
- `onLoad`: 节点加载完毕时触发 Params: loadedKeys:string[], info:any.
- `onRightClick`: 响应右键点击 Params: info:any.
- `onDoubleClick`: 双击树节点触发 Params: event:Event, node:any.
- `onDragStart`: 开始拖拽时调用 Params: info:any.
- `onDragEnter`: dragenter 触发时调用 Params: info:any.
- `onDragOver`: dragover 触发时调用 Params: info:any.
- `onDragLeave`: dragleave 触发时调用 Params: info:any.
- `onDragEnd`: dragend 触发时调用 Params: info:any.
- `onDrop`: drop 触发时调用 Params: info:any.

## Children

- type: `none` - 使用 treeData 属性配置

