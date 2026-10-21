# Drawer

Source: `packages/schema/contracts/page`

- category: `feedback`
- runtimeType: `antd.Drawer`

## Props

- `open`: boolean; expression; default=false - Drawer 是否可见
- `title`: SchemaNode - 标题
- `placement`: enum; expression; default=right; enum=top | right | bottom | left - 抽屉的方向
- `size`: any; expression; default=default - 预设抽屉宽度/高度，支持 default | large | number | string
- `closable`: boolean; expression; default=true - 是否显示关闭按钮
- `mask`: any; expression; default=true - 遮罩效果（boolean 或 { enabled, blur, closable }）
- `destroyOnHidden`: boolean; expression; default=false - 关闭时销毁 Drawer 里的子元素（隐藏时）
- `footer`: SchemaNode - 抽屉的页脚
- `extra`: SchemaNode - 抽屉右上角的操作区域
- `loading`: boolean; expression; default=false - 显示骨架屏
- `push`: any; expression; default={"distance":180} - 多层 Drawer 的推动行为
- `resizable`: any; expression - 是否启用拖拽改变尺寸
- `getContainer`: any - 指定 Drawer 挂载的节点，默认挂载到页面容器
- `keyboard`: boolean; expression; default=true - 是否支持键盘 esc 关闭
- `zIndex`: number; expression; default=1000 - 设置 Drawer 的 z-index
- `className`: string - Drawer 容器外层 className
- `style`: object - Drawer 面板的样式
- `rootClassName`: string - Drawer 最外层容器的 className
- `rootStyle`: object - Drawer 最外层容器的样式

## Deprecated Props

Do not generate these props in new JSON. They are listed only for migrating existing JSON.

- `maskClosable`: boolean; expression; default=true; deprecated; 请使用 mask.closable 替换 - 点击蒙层是否允许关闭
- `destroyOnClose`: boolean; expression; default=false; deprecated; 请使用 destroyOnHidden 替换 - 关闭时销毁 Drawer 里的子元素（已废弃）
- `width`: any; deprecated; 请使用 size 替换 - 宽度（已废弃）
- `height`: any; deprecated; 请使用 size 替换 - 高度（已废弃）
- `headerStyle`: object; deprecated; 请使用 styles.header 替换 - 头部样式（已废弃）

## Events

- `onClose`: 点击遮罩层或关闭按钮的回调 Params: event:Event.
- `afterOpenChange`: 切换抽屉时动画结束后的回调 Params: open:boolean.

## Children

- type: `nodes` - 抽屉内容
