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
- `centered`: boolean; expression; default=false - 标签居中显示
- `animated`: any; expression; default={"inkBar":true,"tabPane":false} - 是否启用动画
- `items`: array; expression - Ant Design items 配置。生成可编辑 PageSchema 时优先使用 Tabs.TabPane 子节点，运行时会转换为 items；不要把 Model 等页面节点直接塞进 items.children。
- `tabBarGutter`: number; expression - Tab 之间的间隙
- `tabBarStyle`: object - TabBar 的样式对象
- `tabBarExtraContent`: any; expression - TabBar 上额外渲染的元素，支持 ReactNode 或 { left, right }
- `hideAdd`: boolean; expression; default=false - 是否隐藏加号图标
- `addIcon`: SchemaNode - 自定义添加按钮
- `removeIcon`: SchemaNode - 自定义删除图标
- `destroyOnHidden`: boolean; expression; default=false - 隐藏时销毁 DOM
- `renderTabBar`: function - 替换 TabBar
- `indicator`: object; expression - 自定义指示器的大小和位置
- `more`: object; expression - 自定义折叠下拉菜单
- `moreIcon`: SchemaNode - 自定义折叠图标
- `keyboard`: boolean; expression; default=true - 是否启用键盘切换
- `classNames`: object; expression - 语义 DOM className 配置
- `styles`: object; expression - 语义 DOM 样式配置

## Deprecated Props

Do not generate these props in new JSON. They are listed only for migrating existing JSON.

- `tabPosition`: enum; expression; default=top; enum=top | right | bottom | left; deprecated; 请使用 tabPlacement 替换 - 页签位置（已废弃）
- `destroyInactiveTabPane`: boolean; expression; default=false; deprecated; 请使用 destroyOnHidden 替换 - 隐藏时销毁 DOM（已废弃）

## Events

- `onChange`: 切换面板的回调 Params: activeKey:string.
- `onEdit`: 新增/删除页签的回调 Params: targetKey:string | MouseEvent, action:'add' | 'remove'.
- `onTabClick`: tab 被点击的回调 Params: key:string, event:MouseEvent.
- `onTabScroll`: tab 滚动时回调 Params: info:{ direction: 'left' | 'right' | 'top' | 'bottom' }.

## Children

- type: `nodes` - PageSchema 编写时使用 Tabs.TabPane 子节点承载可编辑内容；运行时转换为 Ant Design items。
