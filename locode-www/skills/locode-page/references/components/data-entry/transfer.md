# Transfer

Source: `packages/schema/contracts/page`

- category: `data-entry`
- runtimeType: `antd.Transfer`

## Props

- `dataSource`: array; expression - 数据源
- `disabled`: boolean; expression; default=false - 是否禁用
- `filterOption`: function - 根据搜索内容筛选数据项
- `listStyle`: any; expression - 两个穿梭框的自定义样式
- `locale`: object; expression - 各种语言
- `oneWay`: boolean; expression; default=false - 单向样式
- `operations`: array; expression; default=[">","<"] - 操作集合
- `operationStyle`: object; expression - 操作栏的自定义样式
- `pagination`: any; expression - 分页配置
- `render`: function - 每行数据渲染函数
- `selectedKeys`: array; expression - 设置哪些项应该被选中
- `showSearch`: any; expression; default=false - 是否显示搜索框
- `showSelectAll`: boolean; expression; default=true - 是否展示全选勾选框
- `status`: enum; expression; enum=error | warning - 校验状态
- `targetKeys`: array; expression - 显示在右侧框数据的 key 集合
- `titles`: array; expression - 标题集合

## Events

- `onChange`: 选项在两栏之间转移时的回调函数 Params: targetKeys:any[], direction:string, moveKeys:any[].
- `onScroll`: 选项列表滚动时的回调函数 Params: direction:string, event:Event.
- `onSearch`: 搜索框内容时改变时的回调函数 Params: direction:string, value:string.
- `onSelectChange`: 选中项发生改变时的回调函数 Params: sourceSelectedKeys:any[], targetSelectedKeys:any[].

## Children

- type: `none`

