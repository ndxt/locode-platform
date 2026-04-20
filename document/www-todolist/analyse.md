# locode-www 前端分析报告

## 一、技术路线

### 1.1 整体架构

```
locode-www/                          # pnpm monorepo 工作区
├── packages/
│   ├── base/                        # [已废弃] React 19 前端应用，忽略
│   ├── base_vue/                    # [应用一] Vue 3 低代码平台管理前端（有效代码）
│   ├── materials/                   # 物料类型定义包（TS 纯库，早期阶段）
│   └── editor-plugins/              # 编辑器插件包集合（@shenbi/* 系列）
├── apps/
│   └── preview/                     # [应用二] @shenbi/preview 低代码页面编辑器与预览应用
├── pnpm-workspace.yaml              # 工作区配置
├── tsconfig.base.json               # 共享 TS 配置
├── .eslintrc.js                     # ESLint 配置
├── .prettierrc                      # Prettier 配置
└── .husky/                          # Git hooks
```

**两个核心应用定位：**
- **应用一 `packages/base_vue/`**：低代码平台的管理后台，Vue 3 技术栈，负责系统管理、资源管理、应用管理等后台功能
- **应用二 `apps/preview/`**：低代码页面可视化编辑器与预览运行时，React 19 + TypeScript 技术栈，负责页面 Schema 的可视化编辑、预览和运行

### 1.2 技术栈详情

| 技术            | base_vue（应用一）     | preview（应用二）      | materials        |
| --------------- | ---------------------- | ---------------------- | ---------------- |
| **框架**        | Vue 3.5.26             | React 19.0.0           | -                |
| **UI 库**       | Ant Design Vue 4.2.1   | Ant Design 6.3.0       | -                |
| **状态管理**    | Vuex 4.1.0             | React Hooks（自定义）  | -                |
| **路由**        | Vue Router 4.3.0       | URL 参数（无路由库）   | -                |
| **构建工具**    | Vite 7.2.6             | Vite 6.0.0             | TypeScript (tsc) |
| **HTTP 客户端** | Axios 1.13.2           | fetch（原生）          | -                |
| **日期处理**    | dayjs 1.11.19          | -                      | -                |
| **加密**        | crypto-js 4.2.0        | -                      | -                |
| **样式预处理**  | Less 4.4.2             | Tailwind CSS 4.0       | -                |
| **流程图**      | LogicFlow 2.1.x        | -                      | -                |
| **代码编辑器**  | Monaco Editor 0.38.0   | -                      | -                |
| **持久化**      | localStorage           | IndexedDB + localStorage | -              |
| **测试**        | 无                     | Vitest + Playwright    | -                |

### 1.3 开发工具链

- **包管理器**: pnpm 10.19.0 (workspace monorepo)
- **代码规范**: ESLint 8 + @typescript-eslint + Prettier 3
- **Git Hooks**: Husky 9 + lint-staged
- **脚手架**: Plop.js (代码生成)

---

## 二、目录功能

### 2.1 base (React 版) - `packages/base/` [已废弃，忽略]

此包已废弃，不再使用，所有后续开发工作在 `base_vue` 中进行。

### 2.2 base_vue（应用一）- `packages/base_vue/`

**定位**：低代码平台管理后台，Vue 3 技术栈，覆盖系统管理、资源管理、应用开发全流程。

**启动命令**：`pnpm --filter @locode/base dev`（注意：包名为 `@locode/base`，与已废弃的 base 包名冲突，需修复）

```
src/
├── main.js                          # 应用入口
├── App.vue                          # 根组件
├── router.js                        # 路由配置（含权限控制）
├── store.js                         # Vuex 状态管理
│
├── api/                             # API 接口层（37 个模块）
│   ├── index.js                     # 主 API 导出
│   ├── core.js                      # Axios 拦截器
│   └── flow.js                      # 工作流 API
│
├── components/                      # 通用组件库（30+ 个）
│   ├── Form.vue                     # 动态表单
│   ├── Table.vue                    # 表格
│   ├── Modal.vue                    # 模态框
│   ├── Upload.vue                   # 文件上传
│   ├── TreeSelect.vue               # 树形选择
│   ├── Expression.vue               # 表达式编辑器
│   ├── CodeEditor.vue               # CodeMirror 编辑器
│   ├── MonacoEditor.vue             # Monaco 编辑器
│   ├── DictSelect.vue               # 字典选择
│   ├── UserSelect.vue               # 用户选择
│   ├── UnitSelect.vue               # 机构选择
│   ├── RoleSelect.vue               # 角色选择
│   ├── PageSelect.vue               # 页面选择
│   ├── ModuleSelect.vue             # 模块选择
│   ├── ResourceSelect.vue           # 资源选择
│   ├── logic_flow/                  # LogicFlow 流程图组件
│   └── meta_data/                   # 元数据操作组件（7 个字段操作子组件）
│
├── pages/                           # 页面模块（30+ 个功能模块）
│   ├── login/                       # 登录（含租户选择、密码重置）
│   ├── register/                    # 注册
│   ├── retrieve/                    # 找回密码
│   ├── personal/                    # 个人设置（信息/密码/手机/邮箱/登录记录）
│   │
│   ├── system/                      # 系统管理（父路由）
│   │   ├── unit/                    # 机构维护（含 LDAP 同步）
│   │   ├── user/                    # 用户管理（角色/机构分配）
│   │   ├── role/                    # 角色管理
│   │   ├── log/                     # 系统日志
│   │   ├── calendar/                # 企业日历
│   │   ├── deptUnit/                # 部门机构树
│   │   ├── deptUser/                # 部门用户关系
│   │   ├── mobile/                  # 移动 App 管理
│   │   ├── lessee/                  # 当前租户
│   │   └── tenant/                  # 多租户管理
│   │
│   ├── resource/                    # 资源管理（父路由）
│   │   ├── database/                # 数据库表设计、元数据管理、发布
│   │   ├── dict/                    # 数据字典（导入导出）
│   │   ├── rule/                    # 数据校验规则
│   │   └── formula/                 # 权限表达式
│   │
│   ├── logicFlow/                   # 数据编排（基于 LogicFlow）
│   ├── application/                 # 我的应用列表
│   └── app/                         # 应用开发主框架
│       ├── design/                  # 应用设计
│       ├── develop/                 # 应用开发（页面/DDE/工作流）
│       ├── setting/                 # 应用设置（信息/数据库/字典/角色/版本）
│       ├── recycle/                 # 回收站
│       └── toolbar/                 # 工具栏（AI助手/文件/帮助）
│
├── utils/                           # 工具函数（40+ 个）
│   ├── index.js                     # 缓存/加密/树操作/日期/文件工具
│   ├── db.js                        # IndexedDB 操作
│   └── rules.js                     # 表单验证规则
│
└── image/                           # 静态资源（Logo/背景/标记图标）
```

**路由结构**：

```
/ → /login
├── /login                           # 登录
├── /retrieve                        # 找回密码
├── /register                        # 注册
├── /personal                        # 个人设置
├── /system                          # 系统管理
│   ├── unit / user / log / calendar
│   ├── deptUnit / deptUser / role
│   ├── mobile / lessee / tenant
├── /resource                        # 资源管理
│   ├── database / dict / rule / formula
├── /logicFlow/:applicationId        # 数据编排
├── /application                     # 我的应用
└── /app/:applicationId              # 应用开发
    ├── design / develop / setting / recycle
```

**权限控制**：
- `NO_AUTH` 路由（无需登录）：`/`, `login`, `retrieve`, `register`, `logicFlow`
- `AUTH` 路由（需要特定权限）：`deptUnit`, `deptUser`, `role`, `mobile`, `lessee`, `tenant`
- 权限判断基于 `topUnit`（是否顶级机构）和 `tenantRole`（租户角色）

**Vuex 状态结构**：

```javascript
{
  config: { CATCH_CODES, AUTH, NO_AUTH, UPLOAD_SIZE, DB, DEFAULT_ROLE },
  locale: zhCN,          // Ant Design 中文语言包
  theme: {},             // 主题配置（algorithm + token）
  userInfo: null,        // 当前用户信息（含权限、租户）
  appInfo: {},           // 当前应用信息
  dict: {                // 数据字典缓存（12 个字典类型）
    TENANT_ROLE, INDEX_TYPE, RULE_TYPE, AUTO_RULE_TYPE,
    SENSITIVE_TYPE, QUOTE_TYPE, FOLDER_POWER, DDE_TYPE,
    DDE_LOG_LEVEL, DDE_BUFFER_PERIOD, FLOW_STATE, FLOW_INSTANCE_STATE
  }
}
```

**Vite 配置**：
- 开发端口：8080
- 代理：`/apis` → `http://192.168.133.23:8080`（内网后端），`/locode/api` → `https://cloud.centit.com`
- 构建模式：`production`（base: `/`）、`testline`（base: `/`）、`cloud`（base: `/locode/v2`）

### 2.3 materials - `packages/materials/`

```
src/
├── index.ts               # 导出（仅 hello 函数）
└── types/
    ├── index.ts           # 空
    └── nodes/
        ├── index.ts       # 空
        └── node-material.ts  # 类型设计文档（TSDoc 注释）
```

**设计目标**: 低代码节点物料类型定义包，包含：

- 节点端口定义 (NodePort)
- 节点属性定义 (NodeProperty)
- 节点物料主接口 (NodeMaterial)

**当前状态**: 早期开发阶段，仅有设计文档注释，无实际代码实现。

---

### 2.4 preview（应用二）- `apps/preview/`

**定位**：低代码页面可视化编辑器与预览运行时，React 19 + TypeScript 技术栈。负责 PageSchema 的可视化编辑、场景预览、AI 辅助生成和 GitLab 版本同步。

**启动命令**：`pnpm --filter @shenbi/preview dev`

**包名**：`@shenbi/preview`（与 `packages/` 下的 `@shenbi/*` 系列插件包同属一个命名空间）

```
src/
├── main.tsx                             # 应用入口（React 18 StrictMode + Ant Design ConfigProvider）
├── App.tsx                              # 主应用组件（971 行，含两个导出组件）
├── constants.ts                         # 常量定义
├── preview-types.ts                     # TypeScript 类型定义
├── preview-plugin-registry.tsx          # 编辑器插件注册表
├── project-registry.ts                  # IndexedDB 项目注册表
├── project-catalog.ts                   # 项目目录合并（本地 + 后端）
├── ProjectListPage.tsx                  # 项目列表页面
├── ProjectManagerDialog.tsx             # 项目管理对话框
├── WelcomeScreen.tsx                    # 欢迎屏幕（首次启动）
├── demo-schema.ts / demo-compiled.ts    # 演示 Schema
├── gateway-debug.tsx                    # 网关调试页面
├── bootstrap-locale.ts                  # 本地化启动
│
├── components/
│   ├── PreviewCanvasStage.tsx           # 画布舞台（渲染 ScenarioRuntimeView）
│   └── PreviewToolbar.tsx               # 工具栏（场景切换/导入导出/撤销重做）
│
├── hooks/
│   ├── useProjectIdFromUrl.ts           # 从 URL 解析项目 ID
│   ├── usePreviewProjectState.ts        # 项目状态管理（IndexedDB 加载/切换/删除）
│   ├── usePreviewCanvasState.ts         # 画布编辑状态（节点选择/删除/复制/移动）
│   ├── usePreviewPersistence.ts         # 持久化（标签/文件树/场景/渲染模式）
│   ├── usePreviewPlugins.tsx            # 插件加载与注册
│   └── usePreviewWorkspaceState.ts      # 工作区状态（标签/文件树/撤销重做/导入导出）
│
├── editor/
│   └── previewSchemaUtils.ts            # Schema 工具（创建/克隆/验证/解析拖放位置）
│
├── schemas/                             # 7 个预定义场景 Schema
│   ├── user-management.ts               # 用户管理（CRUD 演示）
│   ├── form-list-skeleton.ts            # 表单列表
│   ├── tabs-detail-skeleton.ts          # 标签详情
│   ├── tree-management-skeleton.ts      # 树形管理
│   ├── descriptions-skeleton.ts         # 描述列表
│   ├── drawer-detail-skeleton.ts        # 抽屉详情
│   └── nine-grid-skeleton.ts            # 九宫格
│
├── runtime/
│   └── ScenarioRuntimeView.tsx          # 场景运行时（编译 PageSchema → 可执行代码）
│
├── services/
│   ├── index.ts                         # 服务容器
│   └── gitlab/previewGitLabService.ts   # GitLab 服务（认证/分支/项目列表）
│
├── features/
│   └── gitlab-sync/createPreviewGitLabSyncAdapter.ts  # GitLab 同步适配器
│
├── mock/
│   ├── mock-fetch.ts                    # Mock HTTP 请求拦截
│   └── users-repo.ts                    # 用户数据仓库（内存 CRUD）
│
├── locode/
│   └── LocodeLoginDialog.tsx            # Locode 后端登录对话框
│
└── test/
    ├── setup.ts                         # 测试设置
    └── contracts.test.ts                # 合约测试
```

**两个核心导出组件（App.tsx）**：

| 组件 | 功能 |
|------|------|
| `PreviewShellApp` | 完整编辑器 Shell：多项目管理、场景/Shell 编辑模式、GitLab 同步、撤销/重做、导入/导出 |
| `PreviewLocodeHost` | Locode 后端集成：OAuth 认证、项目引导加载、与后端应用列表合并 |

**编辑模式**：
- `scenarios` 模式：在 7 个预定义场景中编辑
- `shell` 模式：自由编辑任意 PageSchema

**渲染模式**：
- `direct`：直接渲染
- `iframe`：隔离渲染

**数据持久化**：
- IndexedDB：项目注册表（`project-registry.ts`）
- localStorage：工作区状态（标签、文件树展开、活跃场景、渲染模式）

**依赖的 workspace 内部包**（`@shenbi/*` 系列）：

| 包名 | 功能 |
|------|------|
| `@shenbi/editor-core` | 编辑器核心 |
| `@shenbi/editor-ui` | 编辑器 UI 组件 |
| `@shenbi/engine` | 运行时引擎 |
| `@shenbi/schema` | Schema 类型定义 |
| `@shenbi/i18n` | 国际化 |
| `@shenbi/editor-plugin-ai-chat` | AI 聊天插件 |
| `@shenbi/editor-plugin-ai-chat-agent` | AI Agent 插件 |
| `@shenbi/editor-plugin-page-canvas` | 页面画布插件 |
| `@shenbi/editor-plugin-database-er` | 数据库 ER 图插件 |
| `@shenbi/editor-plugin-files` | 文件管理插件 |
| `@shenbi/editor-plugin-gitlab-sync` | GitLab 同步插件 |
| `@shenbi/editor-plugin-gateway` | 网关插件 |
| `@shenbi/editor-plugin-shadow-docs-viewer` | 文档查看插件 |

**Vite 配置**：
- 生产环境基础路径：`/locode/shenbi/`
- 代理：`/apis/locode` → `https://cloud.centit.com/locode/v2`，`/api` → `http://localhost:3100`
- 20+ 个包别名（开发时直接引用 packages 源文件）
- 双入口：`index.html`（主应用）+ `gateway-debug.html`（网关调试）
- 自定义插件：`aiAgentDebugLogPlugin`（AI Agent 调试日志）

**测试覆盖**：
- 单元测试：Vitest（覆盖 hooks、utils、services、schemas）
- E2E 测试：Playwright（`e2e/crud.spec.ts` 测试用户管理 CRUD 完整流程）

---

### 3.1 严重错误 (Critical Bugs)

#### AES 加密变量未定义

**位置**:

- `packages/base/src/utils/index.js:31-32`
- `packages/base_vue/src/utils/index.js:32-33`

```javascript
// 错误代码
export function aesEncrypt(word) {
    let srcs = crypto.enc.Utf8.parse(word)
    let encrypted = crypto.AES.encrypt(srcs, key, { iv: iv, ... })  // key, iv 未定义
    // ...
}
```

**影响**: 当 `window.$AESLogin = true` 时，登录/注册功能将抛出 `ReferenceError: key is not defined`

**修复方案**:

```javascript
const key = crypto.enc.Utf8.parse('your-secret-key-16'); // 16字节密钥
const iv = crypto.enc.Utf8.parse('your-iv-vector-16'); // 16字节偏移
```

---

### 3.2 安全问题 (Security Issues)

#### 敏感信息硬编码

**位置**:

- `packages/base/vite.config.js:31`
- `packages/base_vue/vite.config.js:22-28`

```javascript
proxy: {
    '/apis': {
        target: 'http://192.168.134.250:31175',  // 内网 IP 硬编码
    },
}
```

**位置**: `packages/base/package.json:20-21`

```json
"publish_cloud": "pscp -r -pw centit.1 ./dist/* front@192.168.128.71:..."  // 密码明文
```

**建议**:

- 使用环境变量 (`.env.development.local`)
- 使用 SSH 密钥认证替代密码

#### localStorage 明文存储敏感信息

**位置**: 登录页存储密码

```javascript
// packages/base/src/pages/login/index.jsx:64-69
setCache('saveMe_lc', {
  [username]: {
    ...data,
    pwd: setSecret(password), // 仅 Base64 或 AES 编码，非加密
  },
});
```

**建议**: 不应在前端存储用户密码，即使编码过也不安全。

---

### 3.3 代码质量问题 (Code Quality)

#### 残留调试代码

| 文件                                   | 行号 | 问题            |
| -------------------------------------- | ---- | --------------- |
| `base/src/api/core.jsx`                | 70   | `debugger` 语句 |
| `base/src/components/header/index.jsx` | 31   | `console.log`   |
| `base/src/api/index.js`                | 155  | `console.log`   |
| `base_vue/src/api/index.js`            | 155  | `console.log`   |
| `materials/src/index.ts`               | 2    | `console.log`   |

#### 包名冲突

**问题**: `base` 和 `base_vue` 的 package.json 中 `name` 都是 `@locode/base`

```json
// packages/base/package.json:2
"name": "@locode/base"

// packages/base_vue/package.json:2
"name": "@locode/base"  // 重复
```

**建议**: 改为 `@locode/base` 和 `@locode/base-vue`

#### localStorage Key 不一致

| 包       | Key                                                         |
| -------- | ----------------------------------------------------------- |
| base     | `accessToken_lc`, `currentUser_lc`, `saveMe_lc`, `theme_lc` |
| base_vue | `locode2_store` (统一存储对象)                              |

**建议**: 统一命名规范

---

### 3.4 架构问题 (Architecture)

#### 前端技术方案 `base_vue`

`base` (React) 已废弃，`base_vue` (Vue) 是唯一有效的管理后台：
- React 版缺少：系统管理、资源管理、应用详情等核心功能；已废弃，不再使用
- Vue 版缺少：主题紧凑模式切换；所有后续开发工作将在这个版本中进行

`preview` (React 19 + TypeScript) 是独立的编辑器应用，与 `base_vue` 无直接依赖关系，通过后端 API 集成。

#### materials 包空壳

仅有类型设计文档，无实际代码，无法被其他包使用。

#### 缺少测试

- 无测试框架配置
- `test` script 仅输出错误
- `src/test/` 下为手动测试组件

---

### 3.5 其他改进建议

| 问题               | 位置                                             | 建议                 |
| ------------------ | ------------------------------------------------ | -------------------- |
| 路由守卫被注释     | `base_vue/src/router.js:69-80`                   | 恢复或删除           |
| 权限硬编码         | `store.js:45-46` `isSystem: true, isAdmin: true` | 从后端获取           |
| 未使用 TypeScript  | `base/`, `base_vue/` 主要是 JS/JSX               | 迁移到 TS            |
| 缺少错误边界       | React 应用                                       | 添加 ErrorBoundary   |
| 缺少请求取消       | Axios 请求                                       | 添加 AbortController |
| 表单校验规则硬编码 | `utils/rules.js`                                 | 改为服务端配置       |

---

## 四、总结

| 维度           | base_vue（应用一）                 | preview（应用二）                  |
| -------------- | ---------------------------------- | ---------------------------------- |
| **定位**       | 低代码平台管理后台                 | 页面可视化编辑器与预览运行时       |
| **技术栈**     | Vue 3 + Ant Design Vue + Vuex      | React 19 + Ant Design + TypeScript |
| **功能完整度** | 较完整，覆盖系统/资源/应用全流程   | 核心功能完整，插件体系丰富         |
| **代码质量**   | 有调试残留、变量未定义等 bug       | TypeScript 严格类型，质量较高      |
| **安全性**     | 敏感信息硬编码、密码存储不当       | 无明显安全问题                     |
| **测试覆盖**   | 无测试框架                         | Vitest 单元测试 + Playwright E2E   |
| **文档**       | 缺少开发文档                       | 代码注释较完整                     |

**优先修复（base_vue）**:

1. AES 加密变量未定义 (阻塞登录功能)
2. 移除硬编码密码
3. 清理 debugger/console.log

---

## 五、全局公共 API 函数库

**文件**: `packages/base_vue/src/api/index.js`

这是 base_vue 应用的全局公共 API 函数库，基于 Axios 封装了所有后端 REST 接口调用。每个 API 模块以命名导出的对象字面量形式组织，按业务域分组：

| 导出名             | 基础路径                  | 说明                                                            |
| ------------------ | ------------------------- | --------------------------------------------------------------- |
| `authApi`          | `/apis/sys/auth`          | 认证：登录、登出、验证码、权限查询                              |
| `userApi`          | `/apis/sys/user`          | 用户管理：CRUD、密码修改、租户列表                              |
| `orgApi`           | `/apis/sys/org`           | 组织机构：机构树、用户-机构关系、邀请/申请                      |
| `tenantApi`        | `/apis/sys/tenant`        | 租户管理：CRUD、管理员、资源配置                                |
| `groupApi`         | `/apis/sys/group`         | 用户组管理                                                      |
| `personalApi`      | `/apis/sys/person`        | 个人中心：注册、修改信息/密码/手机/邮箱、租户申请               |
| `powerApi`         | `/apis/sys/power`         | 权限管理：角色CRUD、用户-角色、角色-权限                        |
| `logApi`           | `/apis/sys/log`           | 系统日志：查询、删除                                            |
| `ldapApi`          | `/apis/sys/ldap`          | LDAP 集成：配置、同步、登录                                     |
| `calendarApi`      | `/apis/sys/calendar`      | 系统日历                                                        |
| `mobileApi`        | `/apis/sys/appInfo`       | 移动端 App 信息管理                                             |
| `libraryApi`       | `/apis/file/info/library` | 文件库管理                                                      |
| `folderApi`        | `/apis/file/info/folder`  | 文件夹管理                                                      |
| `fileApi`          | `/apis/file`              | 文件操作：上传、下载、预览、批量下载                            |
| `serviceApi`       | `/apis/res/service`       | 数据与服务（资源库）：CRUD、连接测试、SOAP                      |
| `tableApi`         | `/apis/res/table`         | 表结构设计：CRUD、发布、SQL生成、翻译                           |
| `metaApi`          | `/apis/res/meta`          | 元数据管理：表/字段/关联关系的查询与修改                        |
| `metaDataApi`      | `/apis/res/data`          | 基于元数据的数据操作：CRUD                                      |
| `dictApi`          | `/apis/res/dict`          | 数据字典：目录CRUD、明细查询(`details/{catalogCode}`)、导入导出 |
| `ruleApi`          | `/apis/res/check`         | 校验规则：CRUD、公式测试                                        |
| `formulaApi`       | `/apis/res/roleFormula`   | 权限表达式：CRUD、计算用户/机构                                 |
| `appApi`           | `/apis/app/info`          | 应用管理：CRUD、资源分配、预览                                  |
| `moduleApi`        | `/apis/app/module`        | 应用模块：CRUD、表设计、需求文档                                |
| `helpApi`          | `/apis/pm/help`           | 帮助文档：树形结构、CRUD                                        |
| `versionApi`       | `/apis/app/version`       | 应用版本：上传、同步、发布、导入、下载                          |
| `pageApi`          | `/apis/page/info`         | 页面管理：草稿CRUD、发布、锁定、回收站                          |
| `ddeApi`           | `/apis/dde/info`          | 数据编排(DDE)：草稿CRUD、发布、锁定、回收站                     |
| `flowDefineApi` 等 | (从 `./flow` 导入)        | 工作流相关：流程定义、模块、管理、引擎                          |

**使用方式**: 在组件中按需导入，如 `import { dictApi, serviceApi } from '@/api'`。

**注意**: `DictSelect` 组件获取字典明细时调用 `dictApi.getDetail`，对应 URL 为 `apis/res/dict/details/{catalogCode}`（非 `apis/res/service/dictionaryPiece`）。
