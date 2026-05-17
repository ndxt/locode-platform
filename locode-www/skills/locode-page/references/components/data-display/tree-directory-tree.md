# Tree.DirectoryTree

Source: `packages/schema/contracts/page`

- category: `data-display`
- runtimeType: `antd.Tree.DirectoryTree`

## Props

- `expandAction`: any; expression; default=click - 目录展开逻辑
- `treeData`: array; expression - 树形结构数据
- `checkable`: boolean; expression; default=false - 节点前添加 Checkbox
- `expandedKeys`: array; expression; default=[] - 展开指定的树节点
- `selectedKeys`: array; expression - 设置选中的树节点

## Events

- `onSelect`: 点击树节点触发 Params: selectedKeys:string[], info:any.
- `onExpand`: 展开/收起节点时触发 Params: expandedKeys:string[], info:any.

## Children

- type: `none` - 使用 treeData 属性配置

