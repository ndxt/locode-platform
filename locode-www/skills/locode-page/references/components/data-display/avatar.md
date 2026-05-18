# Avatar

Source: `packages/schema/contracts/page`

- category: `data-display`
- runtimeType: `antd.Avatar`

## Props

- `alt`: string; expression - 图片无法显示时的替代文本
- `gap`: number; expression; default=4 - 字符类型距离左右两侧边界单位像素
- `icon`: SchemaNode - 设置头像图标
- `shape`: enum; expression; default=circle; enum=circle | square - 头像形状
- `size`: any; expression; default=default - 头像大小
- `src`: string; expression - 图片类头像资源地址
- `srcSet`: string; expression - 图片响应式资源地址
- `draggable`: any; expression - 图片是否允许拖动
- `crossOrigin`: enum; expression; enum=anonymous | use-credentials |  - CORS 属性

## Events

- `onError`: 图片加载失败事件

## Children

- type: `text` - 文字头像内容

