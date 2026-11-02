# `@shenbi/editor-plugin-gateway`

`@shenbi/editor-plugin-gateway` 是 Gateway 接口编排编辑器插件。它负责 `.api.json` 文档的 React Flow 画布、节点配置、上下文面板、变量引用和 Gateway 诊断。

## 这个包负责什么

`GatewayDefinitionView({ document })` 是独立的只读定义浏览入口，复用正式
`GatewayCanvas`、节点、契约端口、连线和样式。节点选择与 pan/zoom 仅更新本地显示状态；
不接宿主文档、撤销历史、保存、业务执行或元数据查询，不发布全局侧栏/属性状态。
只读画布关闭拖动、连线、删除、添加、菜单和自动布局，保留文档坐标与已有视口。

- Gateway 画布和节点拖拽：
  - `components/GatewayCanvas.tsx`
  - `components/GatewayNodePanel.tsx`
  - `components/gateway-palette-assets.ts`
- Gateway 文档读写：
  - `types.ts`
  - `gateway-document.ts`
- Gateway 上下文投影：
  - `gateway-context.ts`
  - `components/GatewayContextPanel.tsx`
- Gateway 诊断：
  - 唯一规则来自 `packages/schema/validation/gateway.ts`，宿主检查当前正文并保存一份报告。
  - 画布、属性和问题列表只消费同一报告；整份文件问题集中在 Console 展示，属性仅在对应输入框下显示字段错误，不重复汇总。节点与大纲保留问题角标，数据上下文不汇总问题；所有问题不阻断保存、发布。

## 文档 Schema 边界

Gateway 持久化文档的稳定形态在 `types.ts` 中定义。接口参数继续兼容旧字段：

- `GatewayDocumentSchema.params`: 接口参数默认值。
- `GatewayDocumentSchema.contextSchema.params`: 接口参数结构化 schema。

`GatewayDocumentSchema.extProps` 完整携带接口扩展元数据，包括参数契约、响应 Schema、事务策略和 `x-agent`；结构化 Gateway 编辑器文档继续放在 `schemaProps.gatewayEditorDocument`。画布编辑、显式保存及离线归档均保留这些元数据。

保存到后端时，旧对象格式的参数默认值仍落到 `extProps.params`。当 `extProps.params` 是参数描述数组时，以该数组为接口契约，不用调试用的 `document.params` 覆盖；契约及其 `defaultValue` 可通过文件 JSON 维护。响应和业务效果声明同样在 `extProps` 中维护，本轮不自动从调试数据推断契约。

后端默认更新忽略 null 字段；非空 JSON 列整体替换，不进行成员级合并。因此前端提交非空 `extProps` 时必须携带完整对象。不要把省略字段当作清空字段的接口。

读取及再次保存已有草稿时，`meta.requestBodyType` 保留缺省状态，不自动补 `obj`；后端显式值优先于文档中的显式值。新建文档仍可通过 `getGatewayDefaultMeta()` 初始化默认值。这样 VFS 回填与 MCP 独立回读不会因可选字段默认值产生虚假差异，真实值差异仍需核验。

本地创建、保存、草稿摘要和后台编码共用 `applyGatewayMetaToDocument`，使已保存正文与原生 `schemaProps.gatewayEditorDocument` 一致。编辑器按原子保存返回的实际正文确认基线；Agent 返回同一实际正文的内容指纹。问题报告仍检查当前编辑器正文，`source:saved` 本身不证明后台同步完成。

## 上下文 Schema

Gateway 接口上下文使用 `@shenbi/schema` 的 `ContextValueSchema`，和页面参数、State、Method IO 共用同一套类型语言。

上下文面板的编辑规则：

- 接口参数可编辑，新增 / 删除时同步维护 `params` 和 `contextSchema.params`。
- Session、Request、运行时上下文只读。
- 节点上下文只读，由节点配置、数据源或引用关系推导。

节点 schema 推导规则：

- Query 节点按 `tableId` 读取元数据表 schema。
- `queryType=list` 输出 `array<object>`，其他查询输出 `object`。
- End 节点返回 schema 从 `returnData` 引用解析。
- 解析失败时使用 `any` 或宽松 `object` 展示编辑上下文；不据此推断配置错误或执行跨文件诊断。

## 元数据表 Schema 命令

Query 节点 schema 通过宿主命令读取：

```text
locode.database.getMetadataTableSchema
```

命令由 locode shell / preview 宿主注册，返回 `ContextValueSchema`。插件侧只消费命令结果，不直接访问后端元数据接口。

## 变更规则

1. Gateway 节点 schema 是推导结果，不要新增用户可直接手改的节点 schema 字段。
2. 新增上下文字段时优先复用 `ContextValueSchema`，不要在 Gateway 内部定义平行 schema 类型。
3. 新增宿主能力优先走 `PluginContext.commands`，不要绕过插件协议直接依赖 shell 实现。
4. 修改 `.api.json` 持久化结构时，同步检查 `gateway-document.ts`、`GatewayEditor.tsx` 和相关测试。
5. 节点属性显隐、默认值和字段依赖写到 `packages/schema/contracts/gateway/` 对应领域文件；必填检查来自共享校验，面板不另写规则。

## API 节点属性入口

API/Gateway 节点属性规范见 [`document/frontend/Description/setter-conditions.md`](../../../../document/frontend/Description/setter-conditions.md)。

修改具体节点时优先检查：

- `packages/schema/contracts/gateway/`
- `packages/schema/contracts/gateway/index.test.ts`
- `packages/schema/contracts/gateway/fixtures/nodeCallParams/*.json`
- `src/components/GatewayConfigPanel.tsx`
- `src/components/GatewayConfigPanel.test.tsx`
- `packages/schema/validation/gateway.ts`
- `packages/schema/validation/gateway.test.ts`

## 参考

- 页面 / 接口上下文 Schema 设计：[`document/page/Description/contracts.md`](../../../../document/page/Description/contracts.md)
- Setter 条件依赖与默认值规范：[`document/frontend/Description/setter-conditions.md`](../../../../document/frontend/Description/setter-conditions.md)
- 插件协议：[`packages/editor-plugins/api/README.md`](../api/README.md)

## 历史生命周期

`createGatewayPlugin(historyStore?)` 可接收宿主按工作区创建的 `GatewayHistoryStore`。
宿主通过标签订阅释放已关闭文件，工作区退出时断开并释放缓存；切换标签保留撤销历史。
未注入 store 的独立编辑器只保留组件生命周期内的历史，不使用模块全局缓存。

## 历史与画布更新

宿主通过 `createGatewayPlugin(historyStore?)` 注入工作区拥有的 `GatewayHistoryStore`，不扩展通用 PluginContext。宿主订阅真实打开的文件集合并在关闭/退出时释放缓存；切换标签保留 100 步历史，关闭后的旧写入租约失效。独立 `GatewayEditor` 未注入 store 时，历史随组件生命周期释放。不同工作区或文件切换会重新挂载文件编辑器，语言变化不重置历史缓存。

查询节点元数据只依赖 nodeId/tableId 关系、文档和命令上下文。同一表在一轮加载中合并请求，过期结果被忽略；坐标、尺寸和选中状态更新不触发查询。连线纯选中只更新画布，真实连线修改才提交文档；拖动仍使用交互批次维护撤销。

保存请求只将当前正文交给宿主；收到 `onDidSave` 的实际保存正文后才确认历史基线。
失败的保存保留未保存状态，晚到的成功通知不清除其后产生的新编辑。正文比较复用
`sameFileContent`，不因克隆对象或属性顺序变化误判。选择服务器内容、撤销或替换正文时，
同时丢弃画布尚未提交的拖动队列，迟到的视口/拖动结束事件不能回写旧图。
切走期间保存完成时，返回页签以宿主的已保存状态初始化基线；正文一致时继续保留原撤销历史，
旧缓存不能把已保存文件重新标为未保存。

自动布局按钮使用分区布局图标，鼠标悬停展开横向、纵向布局菜单；移入菜单可继续选择，移出后关闭。单击按钮按当前方向布局，不再通过右键或长按展开菜单。画布保留适应画布及其自动居中效果，不提供独立的居中画布功能。

## 接口归属模块

节点属性标题直接读取节点契约的图标和颜色，与画布及大纲一致，不维护另一份节点类型图标表。

接口属性顶部的文件 ID 及复制操作由宿主 Inspector 统一提供；接口配置标题下不重复展示文件 ID，也不维护独立的剪贴板状态。插件仍使用真实 `fileId` 读取当前接口诊断。

`GatewayDocumentMeta.moduleId` 表示接口在权限设置中的业务模块归属。配置面板通过 PluginContext backend 读取当前应用模块；空值由后端解析为通用模块。后端草稿的 moduleId 回填此字段，文件目录调整不改变模块归属。

归属模块选项使用后台返回且属于当前应用的真实模块；存在多个通用模块时报告歧义，加载选项不会改写接口归属。大纲定位及画布平移、缩放保留当前节点属性，点击画布空白处返回接口配置。

创建流程节点通过 `locode.flow.listGatewayFlowOptions` 传入当前文档的 `moduleId` 和 `fileId`，按接口所属模块加载流程选项；模块为空时，宿主读取当前应用真实的通用模块身份。`flowCode` 的常量模式使用下拉选项，模板和变量模式保留动态配置，不查询固定选项。模块切换重新加载列表，不自动改写已有流程编码。

## Platform display locale

大纲搜索框右侧扩展区的 Tag 统计当前画布全部实际节点，包含未连接节点，不重复计算循环及汇合引用。
Tag 悬停提示“点击查看节点统计”，点击后打开统计浮层。浮层按节点类型及契约颜色分组，
每次打开默认全部折叠，图标显示在分组 Tag 内，分组标题使用紧凑间距；点击节点复用
大纲的选中和画布聚焦操作并关闭浮层。增删节点即时更新数量，切换文件关闭旧浮层。
统计标题右侧的搜索独立筛选浮层节点，自动展开匹配分组并显示匹配数量；清空时恢复全部分组并折叠。
该搜索不改变大纲搜索或全部节点总数，每次打开浮层都会重置。

大纲顶部复用组件面板的 `SidebarSearch`，支持按节点名称搜索，忽略大小写及首尾空格。搜索结果按执行顺序平铺，
包含未连接节点且不重复列出回边、汇合引用；清空搜索恢复原树形大纲。节点统计始终为
全部实际节点数。统计入口和搜索框固定，仅节点列表滚动，切换文件清空搜索。

The plugin uses the `pluginGateway` namespace and domain-qualified contract presentations for built-in node names, descriptions, ports and setter help. Language changes update palette, canvas controls, inspector, outline, metadata forms and local diagnostics without replacing the plugin, graph document, debug target or history store. Palette display assets keep their canonical drag payloads; diagnostic IDs depend on stable code/anchor/parameters, not rendered messages.

Saved node labels, config descriptions, expressions, dynamic branch names, default document/node seeds, inferred context schema metadata, API parameter identifiers, backend responses and log bodies retain their original values. These may include Chinese in English mode. Locale projection must never write them back to .api.json.
