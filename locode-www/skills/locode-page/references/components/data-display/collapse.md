# Collapse

Source: `packages/schema/contracts/page`

- category: `data-display`
- runtimeType: `antd.Collapse`

## Props

- `accordion`: boolean; expression; default=false - 手风琴模式
- `activeKey`: any; expression - 当前激活 tab 面板的 key
- `bordered`: boolean; expression; default=true - 带边框风格的折面板
- `collapsible`: enum; expression; enum=header | icon | disabled - 所有子面板可折叠区域
- `defaultActiveKey`: any - 默认激活 tab 面板的 key
- `destroyInactivePanel`: boolean; expression; default=false - 销毁折叠隐藏的面板
- `expandIconPosition`: enum; expression; default=start; enum=start | end - 设置折叠图标位置
- `ghost`: boolean; expression; default=false - 幽灵模式
- `size`: enum; expression; default=middle; enum=large | middle | small - 折叠面板大小

## Events

- `onChange`: 切换面板的回调 Params: activeKey:any.

## Children

- type: `nodes` - Collapse.Panel 列表

