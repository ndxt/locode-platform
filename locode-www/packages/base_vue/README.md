# @locode/base

## 项目概述

`@locode/base` 是乐扣平台的 Vue 3 管理端工程，基于 `Vite + Ant Design Vue + Vuex + Vue Router`。

本项目已形成清晰的“平台控制台”形态，覆盖登录注册、系统管理、资源管理、应用管理、流程/接口开发（DDE/Flow）等核心能力。

## 技术栈

- Vue 3（Composition API）
- Vue Router 4（Hash 路由）
- Vuex 4
- Vite 7
- Ant Design Vue 4
- Axios 1.x（统一拦截器）
- LogicFlow 2.x（流程/图编排）
- Monaco Editor / CodeMirror
- dayjs / lodash / crypto-js

## 启动与构建

- `pnpm dev`：启动开发服务（当前脚本是 `vite --mode production`）
- `pnpm build`：构建（当前脚本是 `vite build --mode testline`）
- `pnpm publish`：通过 `pscp` 发布 `dist`

## 项目结构

```text
src/
  main.js                  # 入口：挂载 App、router、store、全局图标、axios 拦截器
  App.vue                  # 根布局：ConfigProvider + Header + RouterView + Footer
  router.js                # 路由定义、前置守卫、app 级 beforeEnter
  store.js                 # 全局状态：配置、用户、主题、字典、应用上下文
  api/
    core.js                # axios 请求/响应拦截、自动登录、全局错误提示
    flow.js                # Flow 专属 API
    index.js               # 业务域 API 聚合（sys/res/app/file/page/dde...）
  components/
    index.js               # 组件统一导出
    Form.vue               # 配置驱动表单渲染
    Table.vue              # 配置驱动表格渲染 + 统一分页/排序/选中
    logic_flow/            # 流程图组件
    meta_data/             # 元数据编辑组件
  pages/
    index.js               # 页面统一导出
    */index.vue            # 模块页面入口
    */columns.js           # 表格列配置
    */form_items.js        # 表单项配置
    */operation/*.vue      # 业务操作弹窗/面板
  utils/
    index.js               # cache/加解密/tree/日期/翻译等工具
    db.js                  # IndexedDB 轻量封装
    rules.js               # 校验规则
```

## 代码架构分析（结合现有实现）

### 1) 总体分层

项目是典型的前端中后台分层架构：

1. 入口层（`main.js` / `App.vue`）：初始化运行时和全局 UI 外壳。
2. 路由层（`router.js`）：组织业务模块路径，承担路由切换与基础权限门控。
3. 状态层（`store.js`）：管理用户、租户、应用上下文、主题和字典缓存。
4. 服务层（`api/*.js`）：统一封装后端接口，页面不直接操作 axios。
5. 视图层（`pages/**`）：按业务域拆分页面，内部再按配置和操作组件细分。
6. 组件层（`components/**`）：沉淀通用能力，支持“配置驱动页面”。
7. 工具层（`utils/**`）：缓存、序列化、加密、树结构处理、IndexedDB 等支撑能力。

### 2) 运行链路

1. `main.js` 中 `createApp(App)`，注入 Antd、router、store，并注册 Outlined 图标。
2. `import '@/api/core'` 激活 axios 全局拦截器（token 注入、错误提示、自动登录）。
3. `App.vue` 根据 store 提供 `locale/theme/header`，统一页面容器。
4. 页面通过 `Form/Table + api + operation` 组合完成业务交互。

### 3) 路由与导航架构

- 路由采用 `createWebHashHistory()`，适配管理端部署与多环境代理。
- 一级业务区分清晰：
  - 账号域：`/login` `/retrieve` `/register` `/personal`
  - 系统域：`/system/*`
  - 资源域：`/resource/*`
  - 应用域：`/application`、`/app/:applicationId/*`
  - 编排域：`/logicFlow/:applicationId`
- `/app/:applicationId` 在 `beforeEnter` 中触发 `store.dispatch('reloadApp')`，保证应用上下文先加载再进入子页。
- `system/index.vue`、`resource/index.vue`、`app/index.vue` 使用左侧菜单作为“模块内二级路由容器”。

说明：`router.js` 里预留了 `AUTH/NO_AUTH + beforeAuth` 的权限守卫框架，但 `beforeAuth` 当前逻辑默认放行（`result = true`），权限控制更多依赖页面菜单展示和后端接口鉴权。

### 4) 状态管理架构

`store.js` 的职责明确且偏“平台级”：

- `config`：全局常量（错误码、权限名单、上传规则、离线 DB 配置）。
- `userInfo`：登录用户、登录信息、租户列表、当前租户、租户角色等聚合态。
- `appInfo`：当前应用信息（由路由切换触发刷新）。
- `dict`：常用字典缓存（内置 + 动态写入）。
- `theme/locale`：外观状态。

关键 action：

- `reloadUser`：并行拉取用户信息、登录信息、应用设置、租户，并补齐当前租户权限。
- `reloadApp`：按 `applicationId` 刷新应用上下文。
- `logout`：调用退出接口并清理本地 token/cache。

### 5) API 服务层架构

`api/index.js` 采用“按业务域导出命名空间”的组织方式，规模化后仍可维护：

- 系统域：`authApi/userApi/orgApi/tenantApi/powerApi/...`
- 资源域：`serviceApi/tableApi/metaApi/metaDataApi/dictApi/ruleApi/formulaApi`
- 应用域：`appApi/moduleApi/helpApi/versionApi/pageApi/ddeApi`
- 文件域：`libraryApi/folderApi/fileApi`
- 流程域：`flowDefineApi/flowModuleApi/flowManagerApi/flowEngineApi`

`api/core.js` 的统一拦截逻辑：

- 请求自动注入 `Accept-Language` 与本地 `x-auth-token`。
- 响应更新 token 缓存。
- 统一处理业务错误码和 HTTP 错误，使用 `notification/message` 输出详细上下文。
- 会话失效时尝试 `autoLogin`（基于本地保存账号）。

### 6) 页面开发范式（本项目最核心特征）

项目不是“每个页面都手写表单和表格”，而是显式采用了配置驱动模式：

1. `form_items.js` 定义搜索/编辑表单项配置。
2. `columns.js` 定义表格列配置。
3. `operation/*.vue` 负责新增/编辑/发布/授权等动作弹窗。
4. `index.vue` 负责页面编排、状态组装和 API 调度。
5. 通用渲染由 `components/Form.vue` 和 `components/Table.vue` 承担。

这个模式带来两点收益：

- 新增模块速度快，风格统一。
- 复杂业务可在 operation 组件中局部扩展，不破坏整体框架。

### 7) 应用开发子系统（`pages/app/**`）

`app` 模块是一个“应用内工作台”，在单一路由下组织四个子域：

- `design`：应用设计
- `develop`：开发（页面、接口 DDE、流程 Flow）
- `setting`：应用设置（版本、资源、字典、规则、角色等）
- `recycle`：回收站

其中 `develop/index.vue` 使用标签页切换 `page/dde/flow`，并通过 `localStorage` 保留用户最后操作的 tab，提升连续操作体验。

### 8) 工具层与本地缓存策略

- `utils/index.js`
  - `getCache/setCache/delCache`：统一本地存储空间（`locode2_store`）。
  - `setSecret/getSecret`：支持 AES 或 Base64 的登录信息编码。
  - `buildTree/flatTree/searchTree`：支撑菜单、模块树和关系型结构处理。
- `utils/db.js`
  - 对 IndexedDB 的极简 Promise 封装，用于离线缓存（如 LogicFlow 图数据）。

## 与原 README 合并后的结论

在保留原 README “技术栈 + 目录 + 启动方式 + 模块说明”基础上，结合代码实现可以得出：

1. 本工程是成熟的“平台中台前端壳”，而非单页业务应用。
2. 核心架构优势在于“配置驱动页面 + 统一 API/拦截器 + 模块化路由”。
3. `app` 与 `resource` 模块是业务复杂度最高区域，已具备子系统化特征。
4. 当前权限控制是“前端轻门控 + 后端实鉴权”组合，路由守卫仍有强化空间。
5. 代码组织已适合持续迭代，新增模块建议继续遵循 `index + form_items + columns + operation` 模式，避免回退到页面内散写逻辑。

## 后续建议（可选）

1. 补充 `README` 中的接口分域表（可自动生成）。
2. 为 `router beforeAuth` 恢复并完善真实权限判断。
3. 在 `store` 中收敛 `isSystem/isAdmin` 的来源，避免默认值语义漂移。
4. 增加最小化测试基线（先从 `utils` 与关键 API 适配层开始）。

