# `@shenbi/editor-plugin-admin`

`@shenbi/editor-plugin-admin` 是 IDE 内后台管理空间的框架插件。它只负责 admin 入口、导航、Workbench View、页面布局协议和宿主命令边界，不负责迁移旧 `apps/admin` 的 router、store、axios 或具体业务页面。

## 这个包负责什么

- `createAdminPlugin(...)`
- admin activity bar 入口和 admin-only 左侧导航
- admin workbench view 注册
- `admin.openView` 页面打开命令
- `admin.invoke` 宿主命令边界
- `AdminPageModule` 页面模块元数据
- `AdminHostAdapter` / `AdminHostRuntimeContext` 宿主 adapter 协议
- admin 通用页面壳、查询区、操作栏、表格与行操作协议

## 不负责什么

- 不引入旧 `apps/admin` 的路由机制
- 不复用旧 `apps/admin` 的 store / axios / guards
- 不直接调用后台接口
- 不参与 IDE 页面、API、流程等 schema 的保存、dirty、undo/redo 语义
- 不把后台治理和当前应用治理混成同一个业务域

## 页面模块协议

admin 页面不是文件，不走文件树和 schema 文档机制。每个页面通过 `AdminPageModule` 声明：

- `viewId`：Workbench View ID，例如 `admin.resource.dictionary`
- `businessDomain`：业务域，当前为 `system / application / tenant / resource`
- `authorizationScope`：鉴权范围，当前为 `admin / application`
- `hostNamespace`：宿主 adapter 分发命名空间
- `capabilities`：页面支持的动作声明
- `layout`：查询字段、表格列、顶部操作、行操作
- `boundaryNotes`：页面边界说明

页面模块集中在 `src/admin-page-modules.ts`。新增 admin 页面时，优先新增模块元数据，不要新增独立 router。

## 命令边界

### `admin.openView`

用于打开 admin workbench view。左侧导航只执行这个命令，不直接调用 `workbench.enterMode`。

输入示例：

```ts
{
  viewId: 'admin.resource.dictionary';
}
```

### `admin.invoke`

用于把页面动作桥接给宿主。页面组件只调用 `admin.invoke`，不调用接口客户端。

输入形态：

```ts
{
  viewId: 'admin.resource.dictionary',
  action: 'list',
  authorizationScope: 'admin',
  params: {
    query: {
      keyword: '字典',
      status: '资源治理'
    }
  }
}
```

`admin.invoke` 会校验：

1. `viewId` 必须是已注册 admin 页面。
2. `action` 必须是 `AdminHostAction`。
3. `authorizationScope` 必须和页面模块一致。
4. `params` 必须是对象。
5. 校验通过后只交给 `AdminHostAdapterRegistry` 分发。

## Host Adapter 协议

宿主通过 `createAdminPlugin({ hostAdapters, runtimeContext })` 注入能力。adapter 接口：

```ts
interface AdminHostAdapter {
  id: string;
  order?: number;
  supports(context: AdminHostAdapterContext): boolean;
  invoke(context: AdminHostAdapterContext): AdminHostInvokeResult | Promise<AdminHostInvokeResult>;
}
```

`AdminHostAdapterContext` 包含：

- `request`：页面传入的 `AdminHostInvokeRequest`
- `pageModule`：当前页面模块元数据
- `runtimeContext`：宿主运行时上下文

adapter 分发规则：

1. 按 `order` 从小到大排序。
2. 使用第一个 `supports(...) === true` 的 adapter。
3. 没有 adapter 时返回明确边界错误。
4. adapter 抛错时由 registry 捕获并返回失败结果。

当前默认约定：

- `preview.admin-host`：order `10`，只处理 `list / refresh` mock 数据。
- `locode.admin-host.placeholder`：order `20`，真实后台接口占位，返回“待接真实后台接口”。
- `admin.mock-host`：order `1000`，插件内默认 mock；宿主注入时通常关闭。

## Runtime Context

`AdminHostRuntimeContext` 用于统一宿主运行时信息，避免每个业务 adapter 自己拼上下文：

- `projectId`
- `applicationId`
- `topUnit`
- `userCode`
- `authorizationScope`
- `businessDomain`
- `viewId`
- `hostNamespace`
- `source`

宿主只注入基础上下文；registry 会补齐页面相关字段，例如 `authorizationScope / businessDomain / viewId / hostNamespace`。

## 宿主接入方式

Preview / Locode shell 当前通过 `apps/preview/src/features/admin` 接入：

- `createPreviewAdminHostRuntimeContext(...)`
- `createPreviewAdminHostAdapter()`
- `createLocodeAdminHostAdapter()`

`apps/preview/src/preview-plugin-registry.tsx` 创建 admin 插件时传入：

```ts
createAdminPlugin({
  hostAdapters: context.adapters.adminHost,
  useMockHostAdapter: false,
  runtimeContext: context.adapters.adminRuntimeContext,
});
```

`apps/locode-shell` 复用 `PreviewShellApp`，因此同样走 preview 的宿主注入链路。

## 试点接入建议

真实业务接入前，先做接口映射表，不直接迁移旧页面。建议试点顺序：

数据字典试点映射见 `docs/dictionary-pilot-mapping.md`。

| 页面       | `viewId`                              | 鉴权范围      | 业务域        | 建议原因                           |
| ---------- | ------------------------------------- | ------------- | ------------- | ---------------------------------- |
| 数据字典   | `admin.resource.dictionary`           | `admin`       | `resource`    | 能验证后台资源治理和列表 CRUD 协议 |
| 权限表达式 | `admin.resource.permissionExpression` | `admin`       | `resource`    | 能验证表达式类资源与鉴权边界       |
| 授权管理   | `admin.application.authorization`     | `application` | `application` | 能验证应用级鉴权和后台鉴权的区分   |

每个试点按以下顺序推进：

1. 在 `AdminPageModule.layout` 补齐查询字段、列和动作。
2. 在宿主侧新增具体 adapter，按 `hostNamespace` 精确匹配。
3. adapter 内只做接口映射和数据归一化。
4. 页面组件继续使用通用 `AdminWorkbenchView` / `AdminPageContentShell`。
5. 验证该页面不触发 schema 保存、文件 dirty、设计器 undo/redo。

## 变更规则

1. 新 admin 页面优先改 `src/admin-page-modules.ts`。
2. 新接口接入优先新增宿主 adapter，不改页面组件。
3. adapter 必须区分 `admin` 和 `application` 鉴权范围。
4. 不允许从 admin 页面直接调用旧 admin axios / store / router。
5. 不允许复用 `file.*`、`editor.*`、schema 保存命令表达后台管理语义。
6. 稳定协议变化时同步更新本 README。
