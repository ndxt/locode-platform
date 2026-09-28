# Model

Source: `packages/schema/contracts/page`

- category: `layout`
- runtimeType: `shenbi.Model`
- description: 将另一个页面作为可复用组件嵌入

## Props

- `fileId`: string; required; expression - 子页面文件 ID
- `params`: object; expression - 传递给子页面的参数（覆盖子页面 Context 中声明的 params 默认值）
- `loadingVariant`: enum; expression; default=spinner; enum=spinner | skeleton - 子页面定义加载期间的占位方式；skeleton 只展示骨架，不展示转圈图标

## Events

- custom `onXxx`: Child page `emit("xxx", payload)` triggers parent `Model.events.onXxx`.
- Model custom events are notification-style and are not awaited; use `callModuleMethod` for awaited child submit methods.
- `callModuleMethod.moduleNodeId` must target a same-page mounted `Model.id` / `data-shenbi-node-id`.
- Do not call hidden, conditional, unopened-dialog, or inactive-tab sibling Models from a child Model event; bubble with `emit("saved")` and let the parent refresh mounted areas.

## Children

- type: `none` - 不支持子节点，内容由子页面 Schema 决定
