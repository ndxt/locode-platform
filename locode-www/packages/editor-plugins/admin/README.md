# `@shenbi/editor-plugin-admin`

全局数据与服务列表仅做资源读取，不批量依赖 `write-state`；进入具体数据库的编辑流程才读取写基线。单个资源版本校验失败不影响全局列表；同一租户刷新失败保留已有列表并显示错误，首次失败不显示为空数据，切租户清空列表且丢弃旧响应。数据库创建成功与后续刷新失败分别报告。项目解除关联的适配器从操作参数顶层取得已冻结的 `expectedGeneration`，嵌套资源 `record` 不覆盖该值。

`@shenbi/editor-plugin-admin` 是 IDE 内后台管理空间的框架插件。它只负责 admin 模式下的导航、Workbench View、页面布局协议和宿主命令边界，不负责迁移旧 `apps/admin` 的 router、store、axios 或具体业务页面。

管理空间通过宿主的租户标题入口和 `admin.openView` 打开；本插件不向 IDE 导航栏注册管理入口，也不注册返回旧 IDE 面板的导航项。“我的应用”、机构、人员、租户等管理页面保留在 admin 模式下，继续按租户角色控制导航及页面访问。

租户管理员可从「租户信息 → 模型设置」维护当前租户的供应商、默认模型与 API Key。宿主使用当前租户调用 Java 配置接口。表单仅显示 Key 的配置状态，保存时留空保留原 Key，勾选清除可移除原 Key。

「乐扣平台」使用 `topUnit=system`，通过同一入口维护该租户的模型。适用于所有应用的全局兜底由部署方在 Java 的 `platform.llm` 中配置。

新增供应商表单直接读取 `@shenbi/schema` 中的内置预设。Agent 使用同一份预设识别默认放行的供应商地址。

拉取结果和自定义模型在同一列表中勾选，可从已勾选的模型中指定一个默认模型。自定义模型包含 ID 和显示名称。每行可用表单当前的地址和凭据测试调用，结果显示在对应模型旁边。

设置或取消默认供应商即时生效，其余表单字段随保存提交。

`ModelSettingsForm` 供租户和 IDE 个人模型设置复用。宿主通过适配器接收列表、拉取、测试、保存、默认项和删除操作。个人设置首次打开直接显示供应商表单。浏览器首次保存时生成加密密钥，Key 随配置加密写入浏览器。

新建应用提交 `appSetUp.loginPage` / `frameworkPage` 的内置默认引用，使用 schema 共用稳定 ID；后台也在创建入口初始化相同合同。应用设置中的业务入口页随后独立选择，未配置时按可访问菜单自动选择。

应用列表用普通文本显示应用名称。列表和卡片的“进入应用”按钮共用宿主 `preview` 动作，打开正式发布版。IDE 顶部“预览应用”和页面草稿预览使用各自的草稿入口。

应用资源页加载目标项目时通过 `resourceState` 宿主动作读取 `GET /app/info/resources/{applicationId}/state`，固定其 `generation` 为资源任务基线。新建本地库、引入或解除资源只透传该基线给宿主，宿主以 `X-Project-Generation` 发送，禁止执行旧任务时读取新代数。资源管理权限不要求普通项目设计读取权限；新建项目后的第一项资源任务可以先读取该新项目状态。

“数据与服务”页面仅对关系型数据库（`serviceType: 'D'`）显示并加载元数据管理；其他资源保留定义和编辑操作。“引入资源”弹窗使用 `selectionMode`，统一隐藏元数据管理且不查询元数据，仅展示资源选择列表。资源编辑弹窗仅在当前类型为数据库时提供连接测试。切换资源或保存资源类型变更后，清空原元数据状态并忽略旧资源尚未完成的表查询。

个人设置修改密码以 `userCode` 传递用户代码，不能将其作为 `username` 登录名发送。身份由后端登录会话及原密码、验证码共同校验；成功后清空密码表单并通知宿主重新登录，失败时保留弹窗、清空验证码并刷新，不触发退出。

机构维护和部门机构的“机构用户”列表调用 `/sys/org/unitUsers/{topUnit}/{unitCode}` 获取完整成员数组；该接口不接受姓名筛选和分页。宿主适配层先按姓名进行不区分大小写的包含匹配，再分页并返回筛选后的总数；清空查询恢复完整列表。

授权管理调用 `/sys/power/topUnitRole/{topUnit}` 获取完整角色列表。该接口不接受角色名称、所属应用和分页条件；宿主适配层按角色名称进行不区分大小写的包含匹配，按所属应用精确筛选应用角色，并返回筛选后的总数。两个条件同时生效，重置后恢复完整列表。

用户角色关系没有生效/失效日期。角色管理、用户管理和机构用户管理均只维护角色关联及说明，不展示、校验或提交 `obtainDate/secedeDate`。后端的 `createTime` 仅记录关系创建时间，不参与鉴权，也不是可编辑的授权开始日期。

## 这个包负责什么

- `createAdminPlugin(...)`
- admin-only 左侧导航
- admin workbench view 注册
- `admin.openView` 页面打开命令
- `admin.invoke` 宿主命令边界
- `AdminPageModule` 页面模块元数据
- `AdminHostAdapter` / `AdminHostRuntimeContext` 宿主 adapter 协议
- admin 通用页面壳、查询区、操作栏、表格与行操作协议
- 公开 `ApplicationResourcesSection` 资源表格及资源归一化工具，供系统应用详情与项目配置复用。组件只接收数据和回调；请求及 workspace 刷新由各宿主调用既有应用资源命令完成，项目侧不传入“引入资源”操作。
- 公开 `AdminSystemLogView`，供运行与监控复用查询、列表和详情布局。应用侧以 `invokeHostAction` 提供限定当前租户及应用的只读查询，并传入 `readOnly` 隐藏批量删除；未提供回调的系统管理页面继续使用 `admin.invoke`。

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

`admin.invoke` 只校验调用协议并分发宿主操作，不复用页面访问权限拦截接口调用。所有操作的调用权限以后端校验结果为准，后台拒绝信息正常返回。按钮、导航、页面展示及组件操作逻辑保持既有判断；参数校验、加载完整性、版本冲突、重复提交防护与删除确认继续保留。

字典下拉框使用显式租户或插件后端上下文中的租户编码，不调用租户管理接口获取编码。字典详情由后台校验租户归属，页面及管理操作的权限规则保持不变。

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
4. 页面组件按具体业务独立实现，`AdminWorkbenchView` 只负责分发到对应业务视图。
5. 验证该页面不触发 schema 保存、文件 dirty、设计器 undo/redo。

## 变更规则

1. 新 admin 页面优先改 `src/admin-page-modules.ts`。
2. 新接口接入优先新增宿主 adapter，不改页面组件。
3. adapter 必须区分 `admin` 和 `application` 鉴权范围。
4. 不允许从 admin 页面直接调用旧 admin axios / store / router。
5. 不允许复用 `file.*`、`editor.*`、schema 保存命令表达后台管理语义。
6. 稳定协议变化时同步更新本 README。

一、缺失的页面/功能（未在新架构中定义）

┌─────────────────────┬──────────────────────────┬──────────────────────┐
│ 旧页面 │ 功能 │ 缺失原因 │
├─────────────────────┼──────────────────────────┼──────────────────────┤
│ DeptUnit (部门机构) │ 部门-机构映射 │ 未在新导航中定义 │
├─────────────────────┼──────────────────────────┼──────────────────────┤
│ DeptUser (部门用户) │ 部门-用户映射 │ 未在新导航中定义 │
├─────────────────────┼──────────────────────────┼──────────────────────┤
│ Tenant (租户管理) │ 租户CRUD │ 左侧导航按 system 隐藏 │
├─────────────────────┼──────────────────────────┼──────────────────────┤
│ IM (即时通讯) │ 即时通讯页面 │ 完全未迁移 │
└─────────────────────┴──────────────────────────┴──────────────────────┘

需要决策：以上4个页面是要补到 admin 插件中，还是放到其他地方（或废弃）？

---

二、已搭脚手架但未接真实 API 的页面

以下页面在新 admin 插件中已定义了导航和视图结构，但用的是 mock host adapter，数据是假的：

┌────────────┬─────────────────────────────────────┬──────────────────────────────────────────────────────────┐
│ 页面 │ View ID │ 状态 │
├────────────┼─────────────────────────────────────┼──────────────────────────────────────────────────────────┤
│ 机构维护 │ admin.system.unit │ 需接 LDAP 同步、用户邀请等 API │
├────────────┼─────────────────────────────────────┼──────────────────────────────────────────────────────────┤
│ 用户管理 │ admin.system.user │ 需接用户CRUD、角色分配等 API │
├────────────┼─────────────────────────────────────┼──────────────────────────────────────────────────────────┤
│ 系统日志 │ admin.system.log │ 需接日志查询 API │
├────────────┼─────────────────────────────────────┼──────────────────────────────────────────────────────────┤
│ 企业日历 │ admin.system.calendar │ 需接日历CRUD API │
├────────────┼─────────────────────────────────────┼──────────────────────────────────────────────────────────┤
│ 授权管理 │ admin.application.authorization │ 需接角色CRUD API │
├────────────┼─────────────────────────────────────┼──────────────────────────────────────────────────────────┤
│ Apk 管理 │ admin.application.apk │ 需接移动端版本 API │
├────────────┼─────────────────────────────────────┼──────────────────────────────────────────────────────────┤
│ 当前租户 │ admin.tenant.current │ 需接租户管理 API │
├────────────┼─────────────────────────────────────┼──────────────────────────────────────────────────────────┤
│ 数据与服务 │ admin.resource.database │ 需接表结构发布等大量 API │
├────────────┼─────────────────────────────────────┼──────────────────────────────────────────────────────────┤
│ 数据字典 │ admin.resource.dictionary │ 需接字典CRUD API（已有独立 dictionary 插件，需考虑去重） │
├────────────┼─────────────────────────────────────┼──────────────────────────────────────────────────────────┤
│ 校验规则 │ admin.resource.validationRule │ 需接规则CRUD API │
├────────────┼─────────────────────────────────────┼──────────────────────────────────────────────────────────┤
│ 权限表达式 │ admin.resource.permissionExpression │ 需接公式CRUD API（已有独立 permission 插件，需考虑去重） │
├────────────┼─────────────────────────────────────┼──────────────────────────────────────────────────────────┤
│ 我的应用 │ admin.myApplications │ 需接应用列表 API │
├────────────┼─────────────────────────────────────┼──────────────────────────────────────────────────────────┤
│ 个人设置 │ admin.personalSettings │ 需接个人信息修改 API │
└────────────┴─────────────────────────────────────┴──────────────────────────────────────────────────────────┘

---

三、需要实现的 Host Adapter

当前 admin 插件通过 AdminHostAdapter 接口与 IDE 宿主通信，目前只有 mock 实现。需要：

1. 实现真实的 AdminHostAdapter：对接旧 admin 中的 authApi、userApi、appApi、tenantApi 等 axios API 层
2. 注册适配器：将各业务域的 adapter 注册到 AdminHostAdapterRegistry
3. 覆盖所有 action 类型：list、refresh、create、update、delete、export 等

---

四、组件迁移/替换

旧 admin 中有 22 个共享组件（IconSelect、Captcha、RoleSelect、UserSelect、DictSelect 等），在新架构中：

- 部分由 IDE 的 inspector/setter 插件替代
- 部分需要作为 admin 插件的私有组件 重新实现
- 需逐一确认哪些需要迁移、哪些可以用 IDE 通用组件替代

---

五、其他待办

- 路由守卫逻辑迁移：旧 admin 的 Guard.tsx 中有权限控制（orgAdmin/admin/system+admin），需要在新 admin
  插件中实现对应的权限拦截
- 状态管理迁移：旧 admin 用 Zustand store（user/app/dict/theme），需确认 IDE 的 PluginContext 是否已覆盖
- 主题切换：旧 admin 的 dark/light 主题由 IDE AppShell 接管，需验证是否一致
- IM 模块：如果需要保留，是作为独立插件还是 admin 插件的一部分，需要决策
- 旧 admin 清理：确认所有功能迁移完成后，下线 apps/admin/

---

建议的优先级顺序：

1. 决策缺失页面的去留（DeptUnit/DeptUser/Tenant/IM）
2. 实现真实 Host Adapter（这是所有页面的基础）
3. 逐个页面接入真实 API（从高频使用的页面开始）
4. 处理组件迁移和权限控制
5. 最终清理旧 admin
