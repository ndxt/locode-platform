# 数据字典试点映射

本文档只定义 `admin.resource.dictionary` 试点接入的接口、字段和动作映射，不迁移旧 `apps/admin` 页面代码，也不引入旧 router、store、axios、guards 或页面跳转机制。

## 目标

- 在 IDE 的 admin workbench 内完成数据字典页面能力接入。
- 页面继续走 `AdminWorkbenchView` / `AdminPageModule` / `admin.invoke`。
- 真实请求由宿主侧 `AdminHostAdapter` 完成，页面组件不直接调用接口。
- 鉴权范围固定为 `admin`，业务域固定为 `resource`。
- 字典后台治理和当前应用内字典能力保持业务隔离，只共享 IDE admin 的交互与样式机制。

## 非目标

- 不迁移 `apps/admin/src/pages/dict` 的 React 页面、modal、表单组件。
- 不复用 `apps/admin/src/api/index.ts` 的 `dictApi` 调用实例。
- 不复用旧 admin 的路由、菜单、登录态守卫、全局 store。
- 不把字典页面接入 IDE 文件树、schema save、dirty、undo/redo。
- 不在第一阶段实现元数据同步字典、Excel 导入导出的完整交互。

## 现有来源

| 来源              | 路径                                                                                                      | 用途                                       |
| ----------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| 旧 admin API      | `apps/admin/src/api/index.ts`                                                                             | 识别旧字典 HTTP 路径与参数                 |
| 旧 admin 页面     | `apps/admin/src/pages/dict/index.tsx`                                                                     | 识别列表查询、删除、权限可见性             |
| 旧 admin 字段     | `apps/admin/src/pages/dict/form_items.ts`                                                                 | 识别查询字段、编辑字段、明细字段、同步字段 |
| 旧 admin 列定义   | `apps/admin/src/pages/dict/columns.ts`                                                                    | 识别目录列表和明细列表列                   |
| 旧 admin 编辑     | `apps/admin/src/pages/dict/operation/SetDict.tsx`                                                         | 识别保存 payload、导入、导出入口           |
| 旧 admin 明细编辑 | `apps/admin/src/pages/dict/operation/SetDictDetail.tsx`                                                   | 识别明细只在页面内暂存，最终随目录保存     |
| 旧 admin 同步     | `apps/admin/src/pages/dict/operation/SyncDict.tsx`                                                        | 识别从元数据表生成明细的后续能力           |
| 后端控制器        | `../locode-platform-core/src/main/java/net/locode/platform/resource/controller/DictionaryController.java` | 识别真实后台端点、鉴权和返回类型           |
| 后端目录实体      | `../locode-platform-core/src/main/java/net/locode/platform/resource/po/DataCatalog.java`                  | 识别目录字段                               |
| 后端明细实体      | `../locode-platform-core/src/main/java/net/locode/platform/resource/po/DataDictionary.java`               | 识别明细字段                               |

## 页面模块

| 字段                 | 值                                              |
| -------------------- | ----------------------------------------------- |
| `viewId`             | `admin.resource.dictionary`                     |
| `hostNamespace`      | `admin.resource.dictionary`                     |
| `authorizationScope` | `admin`                                         |
| `businessDomain`     | `resource`                                      |
| 首批动作             | `list`、`refresh`、`create`、`update`、`delete` |
| 后续动作             | `export`、`import`、`syncFromMetadata`          |

第一阶段建议先把 `AdminPageModule.layout` 从通用占位布局细化为字典专属布局。布局仍只是元数据，不绑定接口客户端。

## 查询映射

旧 admin 查询字段需要从当前通用 `keyword / status` 扩展为字典专属字段。

| UI 字段       | 标签     | 类型    | 后端参数               | 说明                                                          |
| ------------- | -------- | ------- | ---------------------- | ------------------------------------------------------------- |
| `catalogCode` | 编码     | text    | `(like)catalogCode_lk` | 目录编码模糊查询                                              |
| `catalogName` | 名称     | text    | `(like)catalogName_lk` | 目录名称模糊查询                                              |
| `catalogType` | 类别     | select  | `catalogType`          | `L` 为列表，`T` 为树型                                        |
| `topUnit`     | 顶级机构 | runtime | `topUnit`              | 从 `AdminHostRuntimeContext.topUnit` 注入，不暴露为普通查询框 |

Adapter 侧入参建议：

```ts
{
  query: {
    catalogCode?: string;
    catalogName?: string;
    catalogType?: 'L' | 'T' | '';
  };
  page?: {
    pageNo?: number;
    pageSize?: number;
  };
}
```

Adapter 转发给后端时补齐：

```ts
{
  topUnit: runtimeContext.topUnit,
  '(like)catalogCode_lk': query.catalogCode,
  '(like)catalogName_lk': query.catalogName,
  catalogType: query.catalogType,
  pageNo: page.pageNo,
  pageSize: page.pageSize,
}
```

## 列表列映射

目录列表首批保留旧 admin 的核心列。

| UI 列            | 标签     | 后端字段         | 说明                                   |
| ---------------- | -------- | ---------------- | -------------------------------------- |
| `catalogCode`    | 编码     | `catalogCode`    | 主键字段，行操作依赖该值               |
| `catalogName`    | 名称     | `catalogName`    | 目录显示名                             |
| `catalogType`    | 类别     | `catalogType`    | `L/T` 归一化显示为 `列表/树型`         |
| `catalogDesc`    | 描述     | `catalogDesc`    | 目录说明                               |
| `lastUpdateTime` | 更新时间 | `lastUpdateTime` | 保持后端时间值，显示格式由通用表格决定 |

明细列表在创建/编辑目录的后续弹层或抽屉内承载，首批不单独注册 workbench view。

| UI 列        | 标签     | 后端字段     | 说明                           |
| ------------ | -------- | ------------ | ------------------------------ |
| `dataCode`   | 编码     | `dataCode`   | 明细主键之一                   |
| `dataValue`  | 名称     | `dataValue`  | 明细显示值                     |
| `dataOrder`  | 排序     | `dataOrder`  | 数字排序                       |
| `dataStatus` | 启用     | `dataStatus` | `T/F` 归一化显示为 `启用/停用` |
| `dataDesc`   | 备注     | `dataDesc`   | 明细说明                       |
| `parentCode` | 父级代码 | `parentCode` | 树型字典层级字段               |
| `extraCode`  | 附加代码 | `extraCode`  | 旧页面保留字段                 |

## 表单字段映射

目录表单：

| UI 字段            | 标签     | 后端字段           | 新增    | 编辑     | 说明                               |
| ------------------ | -------- | ------------------ | ------- | -------- | ---------------------------------- |
| `catalogCode`      | 编码     | `catalogCode`      | 可填    | 只读     | 创建后不允许改主键                 |
| `catalogName`      | 名称     | `catalogName`      | 可填    | 可填     | 必填                               |
| `catalogType`      | 类别     | `catalogType`      | 可填    | 不建议改 | `L` 列表，`T` 树型                 |
| `catalogDesc`      | 描述     | `catalogDesc`      | 可填    | 可填     | 可选                               |
| `fieldDesc`        | 字段描述 | `fieldDesc`        | 可填    | 可填     | 由字段描述编辑区生成 JSON          |
| `dataDictionaries` | 字典明细 | `dataDictionaries` | 可填    | 可填     | 明细在前端暂存，随目录保存整体提交 |
| `topUnit`          | 顶级机构 | `topUnit`          | runtime | runtime  | 从 runtime 注入，页面不手填        |

明细表单：

| UI 字段      | 标签     | 后端字段     | 说明               |
| ------------ | -------- | ------------ | ------------------ |
| `dataCode`   | 编码     | `dataCode`   | 必填               |
| `dataValue`  | 名称     | `dataValue`  | 必填               |
| `dataOrder`  | 排序     | `dataOrder`  | 数字               |
| `parentCode` | 父级代码 | `parentCode` | 树型字典使用       |
| `extraCode`  | 附加代码 | `extraCode`  | 旧业务保留         |
| `dataDesc`   | 备注     | `dataDesc`   | 可选               |
| `dataStatus` | 启用     | `dataStatus` | `T` 启用，`F` 停用 |

## 后端端点映射

后端控制器基路径为 `/res/dict`；旧 admin 通过 `/apis/res/dict` 访问。新 IDE admin 不直接复用旧 `dictApi`，由 Locode 宿主 adapter 决定最终前缀和鉴权头。

| admin action | 后端端点                                             | 旧 admin 调用                                 | 入参来源                               | 返回处理                                |
| ------------ | ---------------------------------------------------- | --------------------------------------------- | -------------------------------------- | --------------------------------------- |
| `list`       | `GET /res/dict`                                      | `GET /apis/res/dict`                          | query + `runtimeContext.topUnit`       | 归一化为 `AdminPageListData.rows/total` |
| `refresh`    | `GET /res/dict`                                      | `GET /apis/res/dict`                          | 沿用当前 query + `topUnit`             | 同 `list`                               |
| `get`        | `GET /res/dict/{catalogCode}`                        | `GET /apis/res/dict/{catalogCode}`            | `catalogCode` + `topUnit`              | 作为编辑表单详情数据                    |
| `getDetails` | `GET /res/dict/details/{catalogCode}`                | `GET /apis/res/dict/details/{catalogCode}`    | `catalogCode`                          | 作为明细编辑数据                        |
| `create`     | `POST /res/dict`                                     | `POST /apis/res/dict`                         | `DataCatalog` payload + `topUnit`      | 成功后刷新列表                          |
| `update`     | `PUT /res/dict/{catalogCode}`                        | `PUT /apis/res/dict/{catalogCode}`            | `DataCatalog` payload                  | 成功后刷新列表或详情                    |
| `delete`     | `DELETE /res/dict/{catalogCode}`                     | `DELETE /apis/res/dict/{catalogCode}`         | `catalogCode`                          | 成功后刷新列表                          |
| `export`     | `GET /res/dict/toExcel/{catalogCode}?topUnit=...`    | 拼接 `/apis/res/dict/toExcel/{catalogCode}`   | `catalogCode` + `topUnit`              | 后续由宿主下载能力承载                  |
| `import`     | `POST /res/dict/fromExcel/{catalogCode}?topUnit=...` | `POST /apis/res/dict/fromExcel/{catalogCode}` | `FormData` + `catalogCode` + `topUnit` | 后续由宿主上传能力承载                  |
| `exists`     | `GET /res/dict/exists/{catalogCode}`                 | 旧页面未作为主流程使用                        | `catalogCode`                          | 后续可用于编码唯一性校验                |

`get`、`getDetails`、`import`、`exists` 不是当前 `AdminHostAction` 联合类型的一部分，首批可作为具体 adapter 内部动作或后续扩展动作处理；不要为了单个页面绕过 `admin.invoke`。

## Payload 归一化

目录保存 payload 建议保持后端 `DataCatalog` 结构：

```ts
{
  catalogCode: string;
  catalogName: string;
  catalogType: 'L' | 'T';
  catalogDesc?: string;
  topUnit: string;
  fieldDesc?: Record<string, { isUse: 'T' | 'F'; value?: string }>;
  dataDictionaries: Array<{
    catalogCode: string;
    dataCode: string;
    dataValue: string;
    dataOrder?: number;
    dataStatus?: 'T' | 'F';
    parentCode?: string;
    extraCode?: string;
    dataDesc?: string;
  }>;
}
```

归一化规则：

- `catalogType`：后端值保持 `L/T`，UI 展示为 `列表/树型`。
- `dataStatus`：后端值保持 `T/F`，UI 展示为 `启用/停用`。
- `fieldDesc`：字段描述编辑区生成 `{ [fieldKey]: { isUse, value } }`，保存时原样放入 `DataCatalog.fieldDesc`。
- `dataDictionaries`：明细编辑先在页面状态内维护，保存目录时扁平化后随 payload 提交。
- `topUnit`：只能来自 `AdminHostRuntimeContext.topUnit`，不能信任页面传入值覆盖 runtime。

## Adapter 边界

建议新增宿主 adapter，例如 `createLocodeDictionaryAdminHostAdapter()`，并由 preview admin features 组合进 `createAdminPlugin`。

`supports(...)` 必须同时判断：

- `context.pageModule.viewId === 'admin.resource.dictionary'`
- `context.pageModule.hostNamespace === 'admin.resource.dictionary'`
- `context.pageModule.authorizationScope === 'admin'`
- `context.pageModule.businessDomain === 'resource'`

`invoke(...)` 只做：

1. 校验 action 和必要参数。
2. 从 runtime 注入 `topUnit`、用户、租户等上下文。
3. 调用 Locode 宿主命令或宿主 API client。
4. 将后端返回归一化为 admin 页面协议。

`invoke(...)` 不做：

- 不访问 IDE schema 文档。
- 不调用 `file.*` / `editor.*` 命令。
- 不修改 canvas、page schema、gateway document。
- 不依赖旧 admin axios 实例或旧全局 store。

## 鉴权边界

数据字典属于后台资源治理，页面模块使用：

```ts
authorizationScope: 'admin';
businessDomain: 'resource';
```

与当前应用内字典能力的区别：

| 能力         | viewId / 插件               | 鉴权范围      | 上下文                     | 说明                       |
| ------------ | --------------------------- | ------------- | -------------------------- | -------------------------- |
| 后台数据字典 | `admin.resource.dictionary` | `admin`       | `topUnit`                  | 管理租户/平台资源字典      |
| 应用内字典   | 现有 dictionary 插件        | `application` | `applicationId` / 当前应用 | 限制在当前应用下使用或配置 |

后续如果同一页面需要显示“后台字典”和“应用字典”的关系，只能在 adapter 和页面文案中显式标注来源，不能把两类记录混成一种业务对象。

## 分阶段计划

### 阶段 1：布局和映射

- 将 `admin.resource.dictionary` 的查询字段改为 `catalogCode / catalogName / catalogType`。
- 将列表列改为字典目录列。
- 保留 mock/placeholder 数据，但字段名对齐后端结构。
- 本文档作为接口 mapping 基准。

### 阶段 2：只读列表接入

- 新增字典专属 Locode admin adapter。
- 接入 `GET /res/dict`。
- 使用 runtime 注入 `topUnit`。
- 完成分页、查询参数和列表返回归一化。

### 阶段 3：目录详情和编辑

- 接入 `GET /res/dict/{catalogCode}`。
- 接入 `GET /res/dict/details/{catalogCode}`。
- 用 IDE admin 的抽屉/弹层交互承载目录和明细编辑。
- 接入 `POST /res/dict`、`PUT /res/dict/{catalogCode}`、`DELETE /res/dict/{catalogCode}`。

### 阶段 4：扩展能力

- 接入 Excel 导出。
- 接入 Excel 导入。
- 评估是否恢复元数据同步明细能力。
- 根据真实权限规则补充按钮可见性和禁用态。

## 待确认项

- Locode shell 下真实请求前缀是直接走 `/apis/res/dict`，还是通过 `/apis/locode` 宿主代理转发。
- `admin` 鉴权范围下 create/update/delete 的按钮权限来源，是后端返回权限、用户角色，还是前端能力开关。
- Excel 导入导出是否进入第一批验收。
- `fieldDesc` 是否需要新的可视化编辑组件，还是第一批仅保留 JSON/键值编辑。
- 字典明细树型排序当前后端实现疑似依赖 `extraCode` 关系，迁移交互前需要用真实数据确认。
