# Tabs

Source: `packages/schema/contracts/page`

- category: `navigation`
- runtimeType: `antd.Tabs`
- usageScenario: 多视图内容切换、分类内容展示（如全部/进行中/已完成）

## Props

- `activeKey`: string; expression - 当前激活 tab 面板的 key
- `defaultActiveKey`: string - 初始化选中面板的 key
- `type`: enum; expression; default=line; enum=line | card | editable-card - 页签的基本样式
- `size`: enum; expression; default=middle; enum=large | middle | small - 大小
- `tabPlacement`: enum; expression; default=top; enum=top | end | bottom | start - 页签位置
- `tabPosition`: enum; expression; default=top; enum=top | right | bottom | left - 页签位置（已废弃）
- `centered`: boolean; expression; default=false - 标签居中显示
- `animated`: any; expression; default={"inkBar":true,"tabPane":false} - 是否启用动画
- `items`: array; expression - 配置选项卡内容
- `tabBarGutter`: number; expression - Tab 之间的间隙
- `tabBarStyle`: object - TabBar 的样式对象
- `tabBarExtraContent`: SchemaNode - TabBar 上额外渲染的元素
- `hideAdd`: boolean; expression; default=false - 是否隐藏加号图标
- `addIcon`: SchemaNode - 自定义添加按钮
- `removeIcon`: SchemaNode - 自定义删除图标
- `destroyOnHidden`: boolean; expression; default=false - 隐藏时销毁 DOM
- `destroyInactiveTabPane`: boolean; expression; default=false - 隐藏时销毁 DOM（已废弃）
- `renderTabBar`: function - 替换 TabBar
- `indicator`: object; expression - 自定义指示器的大小和位置
- `more`: object; expression - 自定义折叠下拉菜单

## Events

- `onChange`: 切换面板的回调 Params: activeKey:string.
- `onEdit`: 新增/删除页签的回调 Params: targetKey:string | MouseEvent, action:'add' | 'remove'.
- `onTabClick`: tab 被点击的回调 Params: key:string, event:MouseEvent.
- `onTabScroll`: tab 滚动时回调 Params: info:{ direction: 'left' | 'right' | 'top' | 'bottom' }.

## Children

- type: `none` - 使用 items 属性配置

