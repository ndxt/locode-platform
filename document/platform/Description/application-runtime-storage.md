# 应用运行时上下文与浏览器本地存储（8890）

本文记录**现行**运行端行为。跨租户同时打开多个应用，以及 admin、IDE、AgentBubble 和 ShenBi 开发助手的存储现状与后续设计，见[浏览器存储隔离方案](browser-storage-isolation.md)。

在 `/applications/{applicationId}/app` 或 `/applications/{applicationId}/page/{pageId}` 打开应用时，运行端从**当前路由**取得应用 ID，再通过 `GET /app/info/{applicationId}` 加载应用详情。应用详情及其中的运行设置 `appSetUp` 保存在当前宿主的内存中。登录身份按浏览器同源缓存，部分外观偏好和工作区页签另行保存。以下契约适用于 `apps/applications`，本机默认端口为 8890。

| 数据 | 来源与位置 | 生效范围 |
| --- | --- | --- |
| 当前应用 ID | 路由路径中的 `applicationId`，由宿主传给页面 | 当前打开的应用。刷新、直接打开页面和切换应用均按当前路径重新解析 |
| 应用详情、业务租户、应用运行设置 | 应用详情接口，宿主内存中的 `application`、`application.topUnit` 和 `application.appSetUp` | 当前应用。重新打开或刷新后从服务端读取 |
| 当前用户、登录审计及会话凭据 | 会话接口与同源 `localStorage` 的 `locode2_store`、`locode2_autologin` | 同一浏览器源下的应用共享登录。同源由协议、主机和端口共同决定 |
| 界面语言、菜单栏宽度 | 8890 的 `localStorage` | 当前浏览器源内跨应用共享 |
| 个人主题与布局 | 8890 的 `localStorage` | 当前后端环境、账号和应用所属租户下的该应用 |
| 业务助手框架的左右栏宽 | 8890 的 `localStorage` 和当前用户的应用个人设置 | 按后端环境、应用所属租户、账号、应用缓存左栏占比。登录用户重新打开同一应用时恢复 |
| 业务助手的个人模型选择 | 8890 的 `localStorage` | 按后端环境、应用所属租户、账号、应用和 Agent Profile 保存 |
| 业务助手的普通问答与办理卡 | 新普通问答与首问摘要保存在本机 IndexedDB，已同步的办理草稿、卡片、回执及原有服务端历史从 IM 回读。未发送文字留在气泡内存中 | 本机按后端环境、账号、目标应用所属租户、应用、Profile 和会话隔离。换设备可继续已同步的 API 补参。清除本机文字保留服务端回执。[浏览器隔离与清理](browser-storage-isolation.md#运行态-agentbubble业务助手) · [私人会话合同](../../im/Description/contracts.md#业务助手私人会话) |
| 工作区页签 | 确认账号与应用租户并启用多页签恢复时写入 `sessionStorage` | 当前浏览器标签页内，按业务租户、用户、应用、正式／草稿模式分开 |

## 页面如何取得当前应用

在 8890 原生 PageSchema 的表达式中读取 `app.applicationId`。宿主提供的只读 `app` 对象结构为 `{ readonly applicationId?: string }`。组件属性、动作和数据源表达式均可读取该字段，计算属性可在 `deps` 中声明 `app.applicationId`。页面声明的业务参数和状态分别通过 `params`、`state` 读取。例如，以下两个 `fetch` 动作的 URL 分别用于查询应用关联字典和角色。

```text
{{ '/app/info/resources/dictionaries/' + encodeURIComponent(app.applicationId) }}
{{ '/sys/power/appRole/' + encodeURIComponent(app.applicationId) }}
```

把同一个页面安装到另一个应用，接口路径就随当前应用变化。服务端仍依据目标应用的实际租户、登录成员关系、接口权限及资源归属裁定访问。登录记录中的 `loginInfo.applicationId`、`loginInfo.topUnit` 描述登录来源；业务租户取自与当前应用 ID 相符的服务端应用详情。[应用请求的租户上下文](permission-model.md#应用请求的租户上下文)

直接打开独立页面（`?view=standalone`）仍有路由应用 ID。8890 的 `?__locodePreview=draft` 预览同样以该 ID 加载应用，目标页面读取从 `/page/info/definition/{pageId}` 切换到 `/page/info/draft/{pageId}`。页面内的弹窗和嵌套 `Model` 沿用父页面的应用上下文。IDE 的执行预览传入应用 ID 时也可读取该字段。设计画布和无应用的离线宿主可以省略 `app`，依赖此值的请求应在有应用上下文时发出。[运行路由](../../../locode-www/apps/applications/src/runtime/entry-path.ts) · [应用和页面加载](../../../locode-www/apps/applications/src/App.tsx) · [页面运行器](../../../locode-www/apps/applications/src/runtime/RuntimePageView.tsx)

## 当前应用和应用设置（内存）

应用详情标准化后的结构如下。只有后端实际返回的非空字段才会进入对应可选属性。JSON 字符串形式的 `appSetUp` 也会解析为对象，解析失败时省略该属性。

```ts
type ApplicationDetail = {
  applicationId?: string
  appName?: string
  logoFileId?: string
  topUnit?: string
  tenantName?: string
  appType?: string
  appStatus?: string
  appSetUp?: Record<string, unknown>
  raw: Record<string, unknown>  // 服务器返回的应用详情
}
```

例如，配置内置登录页和框架、使用多页签的应用可以返回以下 `appSetUp`。它是应用管理保存的服务器配置。运行时读取这份配置来选择模板、业务首页和工作区行为。

```json
{
  "loginPage": { "source": "builtin", "id": "login-default" },
  "frameworkPage": { "source": "builtin", "id": "framework-default" },
  "pageCode": "<业务首页 ID>",
  "workspace": { "mode": "tabs", "restoreTabs": true, "menuOverrides": {} },
  "im": { "enabled": false, "placement": "right-bottom" }
}
```

页面引用的 `source` 可为 `builtin` 或 `platform`。工作区的 `mode` 可为 `single`（默认）或 `tabs`，`menuOverrides` 以菜单的 `moduleId` 为键。未定义设置时由运行宿主采用各项默认值。可配置字段、补丁保存及默认模板详见[应用设置与运行](../../application/Description/access-and-runtime.md)。[应用详情请求及标准化](../../../locode-www/apps/locode-shell/src/locode/application.ts) · [工作区配置结构](../../../locode-www/packages/schema/types/workspace.ts)

8890 和 IDE 都从当前路由和服务端详情确定本页签的目标应用。IDE 确认应用后另外按环境、用户、实际租户和应用保存最近打开时间，应用详情保存在页签内存；旧缓存中可能留下的 `currentApplication` 不参与最近列表或目标应用解析。[IDE 启动](../../../locode-www/apps/locode-shell/src/locode/project-bootstrap.ts) · [最近项目记录](../../../locode-www/apps/preview/src/recent-project-history.ts) · [运行端加载入口](../../../locode-www/apps/locode-shell/src/locode/runtime-api.ts)

## 登录存储（localStorage）

`locode2_store` 的值是序列化 JSON 对象。以下列出登录及运行入口使用的字段，原始响应对象保留服务器实际返回的字段。各页面只能依赖自己宿主公开的上下文；这些内部缓存可以被清理或被浏览器拒绝写入。

```ts
type LoginCache = {
  accessToken?: string
  user?: {
    displayName: string
    loginName: string
    userCode?: string
    avatarUrl?: string
    raw: Record<string, unknown>  // /sys/auth/currentUser 响应数据
  }
  loginInfo?: {
    accessToken?: string
    topUnit?: string
    tenantName?: string
    applicationId?: string
    loginSource?: string
    loginType?: string
    raw: Record<string, unknown>  // /sys/auth/loginInfo 响应数据
  }
  loginMode?: 'password' | 'ldap'  // 内置登录页的方式偏好
}

// 独立键 locode2_autologin 的 JSON 结构
type AutoLoginCredential = { userCode: string, accessToken: string }
```

有可恢复的凭据时，启动会话先请求 `/sys/auth/currentUser`。若登录已过期，会尝试 `POST /sys/auth/autoLogin`，然后重读用户和 `/sys/auth/loginInfo`。校验成功后才更新身份缓存。手动退出清除主缓存里的身份字段和独立的自动登录凭据；普通未登录响应触发清理主身份缓存时，独立凭据可用于恢复会话。浏览器配额不足时客户端会尝试缩小主缓存，最后只保留令牌。凭据值不应写入页面、文档或诊断日志。[会话结构与恢复](../../../locode-www/apps/locode-shell/src/locode/session.ts) · [存储读写与清理](../../../locode-www/apps/locode-shell/src/locode/client.ts)

本机从 5173 IDE 打开 8890 时，两边的 localStorage 独立。支持登录交接的启动链接可通过 URL 片段传送凭据。8890 会先移除片段并检查运行路由，再把凭据写入本源缓存，用于上述会话校验。[运行入口的登录交接](../../../locode-www/apps/applications/src/App.tsx)

## 框架与组件如何使用应用个人设置

`/sys/person/appSet/{applicationId}` 提供当前登录用户在指定应用下的一份个人设置 JSON。应用框架和前端组件都可以读写它。服务端从登录会话取得用户，调用方使用运行时的实际应用 ID。应用详情中的 `appSetUp` 保存所有用户共用的框架、首页等配置。[个人设置接口](../../../locode-platform-core/src/main/java/net/locode/platform/system/controller/PersonalSettingController.java) · [应用公共配置](../../application/Description/access-and-runtime.md)

- **应用框架**可以在打开应用时 GET 个人主题和布局，在用户修改或重置外观时 POST。8890 默认框架目前通过设置抽屉的 `onChange` 保存到本地，服务端同步已列为后续需求。[默认框架同步方案](browser-storage-isolation.md#8890-页面设置与服务端个人设置)
- **业务助手框架**使用 `assistantFramework.chatShare` 保存左栏占比（0.3 至 0.7）。打开应用时优先使用当前用户的本地栏宽，本地没有记录时从服务端恢复。松开分隔条或用方向键调整后，立即保存本地值，同时读取最新应用个人设置，合并栏宽字段后提交。后台请求失败时静默处理。访客可在当前页面调整栏宽。[栏宽实现](../../../locode-www/apps/applications/src/builtin_pages/framework/assistant/useAssistantChatShare.ts)
- **前端组件**也可以保存个人偏好，例如表格的每页条数。PageSchema 可在页面加载时通过“HTTP 请求”（`fetch`）动作读取设置，在用户确认修改时通过同一动作提交。请求路径可写为 `{{ '/sys/person/appSet/' + encodeURIComponent(app.applicationId) }}`。读取、应用和保存的时机由页面显式配置。[页面动作合同](../../../locode-www/packages/schema/contracts/action-contracts.ts)

同一用户在同一应用下，框架和各组件共享这一份 JSON。POST 会整体替换，调用方需要约定各自负责的字段，保存时保留其他字段。多个标签页同时提交仍可能互相覆盖，服务端目前没有版本冲突检测。[个人设置读写实现](../../../locode-platform-core/src/main/java/net/locode/platform/system/dao/UserAppSetUpDao.java)

## 浏览器偏好与页签恢复

| 存储 | 键 | 值 |
| --- | --- | --- |
| localStorage | `locode:applications:locale` | 纯字符串 `zh-CN` 或 `en-US` |
| localStorage | `locode:applications:sider-width` | 像素宽度的十进制字符串，默认 `220`，取值限制在 `200` 至 `360` |
| localStorage | `locode:applications:layout-settings:` + `JSON.stringify([apiPrefix, topUnit, userCode, applicationId])` | 抽屉修改或重置后保存，刷新时读取。值结构和默认值见下方 |
| localStorage | `locode:applications:assistant-split:` + `JSON.stringify([apiPrefix, topUnit, userCode, applicationId])` | 左栏占比的十进制字符串。没有已保存值时，左右栏按 1.1∶1 分配分隔条以外的宽度 |
| localStorage | `locode:applications:agent-model:` + `JSON.stringify([apiPrefix, topUnit, userCode, applicationId, profileId])` | 业务用户显式切换后保存所选供应商和模型的编码标识 `provider::model`，恢复时用当前可选模型目录校验。同一应用的框架助手和页内气泡按 Profile 共享。[模型偏好](../../../locode-www/apps/applications/src/runtime/agent/agent-model-preference.ts) |
| sessionStorage | `locode:applications:workspace:v1:` + `JSON.stringify([topUnit, userCode, applicationId, previewSearch])` | 版本 1 的页签快照。正式模式 `previewSearch` 为 `""`，草稿为 `"?__locodePreview=draft"` |

```json
{
  "pageStyle": "side-dark",
  "primaryColor": "#2563eb",
  "navigationMode": "side",
  "menuBackground": "auto",
  "contentWidth": "fluid",
  "fixedHeader": true,
  "fixedSidebar": true
}
```

匿名公开页面可以在当前标签中打开多个业务页签，刷新后从当前路由重新进入。缺少账号或应用所属租户时，框架仅在内存中保留页签和外观。

页签快照包含 `{version: 1, activeId?, tabs: [...]}`。每个页签保存 `id`、`identity`、`route`，以及可选的 `businessKey`、`openerId`、`initialTitle`、`pageTitle`、`menuId`。路由保存 `pathname`、`search`、`hash` 和菜单导航来源，保存时从查询串移除 `token`、`unit`、`accessToken`。刷新同一标签页可恢复最多 20 个匹配当前应用的页签；业务表单状态、运行组件实例和权限不在该快照内。[布局设置](../../../locode-www/apps/applications/src/runtime/application_pages/application-layout-settings.ts) · [语言偏好](../../../locode-www/apps/applications/src/locale.tsx) · [页签隔离范围](../../../locode-www/apps/applications/src/runtime/application_pages/ApplicationRuntimeLayout.tsx) · [页签序列化及恢复](../../../locode-www/apps/applications/src/runtime/workspace/controller.ts)

使用问题反馈时还可能产生 `locode:runtime-feedback:` 前缀的业务草稿。其键由 `[workspaceId, namespace, key]` 的 JSON 编码组成，其中 `workspaceId` 是 `[topUnit, applicationId, userCode]` 的 JSON 编码。值是反馈功能自行保存的 JSON，按用户和应用隔离。[反馈草稿存储](../../../locode-www/apps/applications/src/issues/runtime-feedback-context.ts)
