# `@shenbi/editor-plugin-setter`

`@shenbi/editor-plugin-setter` 负责属性面板相关的 inspector tabs 和 setter UI。当前主入口是 `createSetterPlugin(...)`。

## 这个包负责什么

- `createSetterPlugin(...)`
- `createBuiltinInspectorTabs()`
- `SetterPanel`
- `ActionPanel`

通用属性表单不再附加 `p-2` 内边距，外层 Inspector 或浮动配置面板负责整体留白。

宿主可通过 `SetterDiagnosticPresentationContext` 或 `SetterPanel.showStaticDiagnostics` 控制派生的静态字段诊断展示（如选项为空或旧值不在选项中）。该内部 UI 能力不修改字段值或校验结果；命令加载失败、属性解析失败仍显示，不增加插件协议。

`typedValue` setter 可通过 `commandId` / `commandPayload` 为常量模式提供命令型下拉，复用 `commandEnum` 的加载、缓存和错误展示。模板、变量等动态模式不调用选项命令，继续保留原始 typed value。

Calendar 的 Props tab 额外提供“日期格模板”区域：可原子应用考勤月历预设、跳转到模板
根节点或清空模板。预设会同时补齐 Calendar props、children、事件和页面 state，避免出现
只更新视图节点但表达式上下文缺字段的半成品。

## 当前稳定依赖契约

Setter 插件对 schema 的写操作应统一通过 `PluginContext.document.patchSelectedNode.*` 完成：

- `props`
- `columns`
- `style`
- `events`
- `logic`

对选中节点的读取应统一通过：

- `selection.getSelectedNode()`
- `selection.getSelectedNodeId()`

从 Setter 跳转到嵌套模板节点时使用 Inspector contribution 的
`selection.onSelectNode(nodeId)`，由宿主同步画布与大纲树选区。

如果是 inspector tab 适配层，需要兼容 `PluginContext` 的宿主兑现差异，统一走 `editor-plugin-api` 的 grouped accessor，尤其是：

- `getPluginDocumentAccess(...)`
- `getPluginSelectionAccess(...)`

不要在 setter 包里重新引入或新增 `getPluginSchema()`、`getPluginSelectedNodeId()` 这类字段级 helper 依赖，也不要绕开 accessor 直读底层订阅实现。

## 变更规则

1. Setter 增强优先新增 inspector tab，不要在宿主层加专属 props。
2. 不允许重新引入已删除的旧 alias 或字段级 helper。
3. 如果需要新的宿主能力，先证明不能仅靠现有 `document / selection / commands / notifications` 或现有 grouped accessor 完成。
4. 属性条件显隐必须消费 `@shenbi/schema` 的组件契约，普通属性和结构化字段共用同一套 `dependsOn` 判断，不要在 Setter 中按组件名硬编码业务规则。

## 条件显隐入口

Setter 条件显隐、默认值和隐藏后重置策略见 [`document/frontend/Description/setter-conditions.md`](../../../../document/frontend/Description/setter-conditions.md)。

落地实现主要在：

- `src/SetterPanel.tsx`
- `src/SetterPanel.test.tsx`
- `src/locales/zh-CN.json`
- `src/locales/en-US.json`

## 不负责什么

- 不负责宿主侧的树结构与选择同步
- 不负责 `PluginContext` 协议定义
- 不负责文件持久化

## 参考

- 协议来源：[`packages/editor-plugins/api/README.md`](../api/README.md)
- 宿主桥接：[`packages/editor-ui/README.md`](../../editor-ui/README.md)

## 平台显示语言

Setter 使用 `pluginSetter` 双语资源，组件契约帮助文字在主入口按当前 locale 生成纯展示副本。属性可见性、默认值、隐藏后重置和折叠初始状态继续读取原始契约，语言切换不触发页面补丁。组件名的资源键、技术属性路径与用户变量名保留原值。考勤模板、事件辅助生成的方法消息和弹窗标题属于新建应用内容，保持 canonical 生成值，不随平台语言切换重写。
