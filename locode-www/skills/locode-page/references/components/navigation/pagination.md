# Pagination

Source: `packages/schema/contracts/page`

- category: `navigation`
- runtimeType: `antd.Pagination`

## Props

- `current`: number; expression - 当前页数
- `pageSize`: number; expression - 每页条数
- `total`: number; expression; default=0 - 数据总数
- `defaultCurrent`: number; default=1 - 默认的当前页数
- `defaultPageSize`: number; default=10 - 默认的每页条数
- `align`: enum; expression; enum=start | center | end - 对齐方式
- `placement`: array; expression; default=["bottomEnd"]; enum=topStart | topCenter | topEnd | bottomStart | bottomCenter | bottomEnd | none - 表格分页显示位置
- `pageSizeOptions`: array; expression; default=[10,20,50,100] - 指定每页可以显示多少条
- `showSizeChanger`: boolean; expression; default=false - 是否展示 pageSize 切换器
- `showQuickJumper`: any; expression - 是否可以快速跳转至某页
- `hideOnSinglePage`: boolean; expression; default=false - 只有一页时是否隐藏分页器
- `showLessItems`: boolean; expression; default=false - 是否显示较少页面内容
- `showTitle`: boolean; expression; default=true - 是否显示原生 tooltip 页码提示
- `simple`: any; expression - 简洁模式
- `size`: enum; expression; enum=large | medium | small - 分页组件尺寸
- `disabled`: boolean; expression; default=false - 是否禁用
- `responsive`: boolean; expression - 当 size 未指定时，根据屏幕宽度自动调整尺寸
- `totalBoundaryShowSizeChanger`: number; expression; default=50 - 当 total 大于该值时 showSizeChanger 默认为 true
- `showTotal`: function - 用于显示数据总量和当前数据顺序
- `itemRender`: function - 自定义页码结构
- `classNames`: any; expression - 自定义组件内部语义化结构的类名
- `styles`: any; expression - 自定义组件内部语义化结构的内联样式

## Events

- `onChange`: 页码改变的回调 Params: page:number, pageSize:number.
- `onShowSizeChange`: pageSize 变化的回调 Params: current:number, size:number.

## Children

- type: `none`

