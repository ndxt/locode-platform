# 样式

`样式` 标签用于配置组件样式对象或样式表达式。

![样式标签](/screenshots/page-designer/inspector-style.png)

## 适用范围

- 宽度、高度、间距、颜色、对齐方式等常见样式。
- `style` 对象 JSON。
- 由 State 或计算属性驱动的样式表达式。

## 常用样式

- 尺寸：`width`、`height`、`minHeight`、`maxWidth`。
- 间距：`padding`、`margin`、`gap`。
- 布局：`display`、`flexDirection`、`justifyContent`、`alignItems`。
- 文字：`fontSize`、`fontWeight`、`color`、`textAlign`。
- 背景和边框：`background`、`border`、`borderRadius`。

## 对象与表达式

样式可以是静态对象，也可以由表达式生成。静态对象适合固定布局；表达式适合根据状态切换颜色、隐藏占位、突出选中行或展示错误状态。

## 使用建议

优先使用组件内置属性完成常规外观，只有内置属性不够时再使用样式对象。复杂页面建议保持间距和字号一致，避免每个组件单独写一套样式。
