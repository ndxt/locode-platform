# Preview Admin Host Adapters

这个目录是 `apps/preview` / `apps/locode-shell` 对 `@shenbi/editor-plugin-admin` 的宿主接入层。

## 文件职责

- `createPreviewAdminHostAdapter.ts`
  - 构造 `AdminHostRuntimeContext`
  - 提供 preview/shell 下的 `list / refresh` 占位数据
  - 验证查询参数、表格布局和 runtime context 能贯通
- `createLocodeAdminHostAdapter.ts`
  - 真实乐扣后台接口接入的预留 adapter
  - 当前只返回“待接真实后台接口”
  - 后续按 `hostNamespace` 精确匹配并接入接口

## 当前边界

- 平台本地产生的结果 `reason` 复用 `@shenbi/editor-plugin-admin` 的 `adminText`；宿主独有的
  接口说明和缺失参数信息使用 `previewAdminHost` namespace。结果对象的本地说明在读取时
  按当前语言解析，原始后台消息、请求 payload、业务名称/说明、日志及 Preview 样例数据保留原值。
- 字典列表保留后台 `catalogType` 的 `L/T` 编码；列表/树型的显示名称由共享管理组件解析。
  宿主不把译文写进类型字段，也不以译文决定提交的业务编码。

- admin 插件不直接依赖 preview 或 locode shell。
- preview 通过 `PreviewPluginFactoryContext.adapters.adminHost` 注入 adapter。
- `apps/locode-shell` 复用 `PreviewShellApp`，因此同样走这里的 adapter 注入。
- 真实接口只允许放在宿主 adapter 层，不允许写进 admin 页面组件。

## 后续接真实接口的建议形态

数据字典首个试点的接口、字段、动作映射见 `../../../../packages/editor-plugins/admin/docs/dictionary-pilot-mapping.md`。

```ts
createAdminPlugin({
  hostAdapters: [
    createDictionaryAdminHostAdapter(client),
    createPermissionExpressionAdminHostAdapter(client),
    createLocodeAdminHostAdapter(),
  ],
  runtimeContext,
});
```

adapter 匹配规则建议：

```ts
supports: ({ pageModule, request }) =>
  pageModule.hostNamespace === 'admin.resource.dictionary' && request.action === 'list';
```

这样可以保证后台治理、应用治理、IDE 设计能力三者共享壳层但业务边界不混用。
