# locode-www 前端分析报告

## 一、技术路线

### 1.1 整体架构

```
locode-www/                          # pnpm monorepo 工作区
├── packages/
│   ├── base/                        # React 19 前端应用
│   ├── base_vue/                    # Vue 3 前端应用
│   └── materials/                   # 物料类型定义包（TS 纯库）
├── pnpm-workspace.yaml              # 工作区配置
├── tsconfig.base.json               # 共享 TS 配置
├── .eslintrc.js                     # ESLint 配置
├── .prettierrc                      # Prettier 配置
└── .husky/                          # Git hooks
```

### 1.2 技术栈详情

| 技术            | base (React)           | base_vue (Vue)       | materials        |
| --------------- | ---------------------- | -------------------- | ---------------- |
| **框架**        | React 19.2.0           | Vue 3.5.26           | -                |
| **UI 库**       | Ant Design 6.1.2       | Ant Design Vue 4.2.1 | -                |
| **状态管理**    | Zustand 5.0.9          | Vuex 4.1.0           | -                |
| **路由**        | React Router DOM 7.9.6 | Vue Router 4.3.0     | -                |
| **构建工具**    | Vite 7.2.6             | Vite 7.2.6           | TypeScript (tsc) |
| **HTTP 客户端** | Axios 1.13.2           | Axios 1.13.2         | -                |
| **日期处理**    | dayjs 1.11.19          | dayjs 1.11.19        | -                |
| **加密**        | crypto-js 4.2.0        | crypto-js 4.2.0      | -                |
| **样式预处理**  | Less 4.4.2             | Less 4.4.2           | -                |
| **流程图**      | -                      | LogicFlow 2.1.x      | -                |
| **代码编辑器**  | -                      | Monaco Editor 0.38.0 | -                |

### 1.3 开发工具链

- **包管理器**: pnpm 10.19.0 (workspace monorepo)
- **代码规范**: ESLint 8 + @typescript-eslint + Prettier 3
- **Git Hooks**: Husky 9 + lint-staged
- **脚手架**: Plop.js (代码生成)

---

## 二、目录功能

### 2.1 base (React 版) - `packages/base/`

```
src/
├── api/                    # API 接口层
│   ├── index.js           # 接口定义：auth/user/tenant/personal/file
│   └── core.jsx           # Axios 拦截器、自动登录、错误处理
├── components/            # 公共组件
│   ├── guard/             # 应用守卫（初始化主题/dayjs）
│   ├── auth/              # 认证守卫
│   ├── header/            # 页面头部
│   ├── footer/            # 页面底部
│   ├── table/             # 表格组件
│   ├── modal/             # 模态框
│   ├── captcha/           # 验证码
│   ├── send_verify/       # 发送验证码
│   └── upload/            # 文件上传
├── pages/                 # 页面
│   ├── login/             # 登录（含租户选择）
│   ├── register/          # 注册
│   ├── retrieve/          # 找回密码
│   ├── personal/          # 个人中心（修改信息/密码/手机/邮箱/加入租户）
│   ├── unit/              # 机构管理（占位）
│   └── application/       # 应用管理（占位）
├── utils/                 # 工具函数
│   ├── index.js           # 缓存/加密/URL处理
│   └── rules.js           # 表单校验规则
├── image/                 # 静态图片
├── App.jsx                # 根组件
├── index.jsx              # 入口
├── router.jsx             # 路由配置
└── zustand.jsx            # 全局状态
```

**功能说明**:

- 用户认证：登录、注册、找回密码
- 个人中心：修改信息、密码、手机、邮箱、加入租户
- 机构管理、应用管理：占位页面，未实现

### 2.2 base_vue (Vue 版) - `packages/base_vue/`

```
src/
├── api/                    # API 接口层（更完整）
│   ├── index.js           # 接口定义：auth/user/org/tenant/group/power/log...
│   └── core.js            # Axios 拦截器
├── components/            # 公共组件
│   ├── logic_flow/        # LogicFlow 流程图编辑器
│   ├── Header.vue         # 页面头部
│   ├── Table.vue          # 表格组件
│   ├── Form.vue           # 动态表单
│   ├── MonacoEditor.vue   # Monaco 代码编辑器
│   ├── DictSelect.vue     # 字典选择器
│   ├── UserSelect.vue     # 用户选择器
│   └── ...                # 更多选择器组件
├── pages/                 # 页面（功能更完整）
│   ├── login/             # 登录
│   ├── register/          # 注册
│   ├── retrieve/          # 找回密码
│   ├── personal/          # 个人设置
│   ├── system/            # 系统管理布局
│   │   ├── unit/          # 机构维护
│   │   ├── user/          # 用户管理
│   │   ├── role/          # 角色管理
│   │   ├── tenant/        # 租户管理
│   │   ├── log/           # 系统日志
│   │   └── ...
│   ├── resource/          # 资源管理布局
│   │   ├── database/      # 数据与服务
│   │   ├── dict/          # 数据字典
│   │   ├── rule/          # 校验规则
│   │   └── formula/       # 权限表达式
│   ├── application/       # 我的应用
│   ├── app/               # 应用详情
│   │   ├── design/        # 应用设计
│   │   ├── develop/       # 应用开发
│   │   ├── setting/       # 应用设置
│   │   └── recycle/       # 回收站
│   └── logicFlow/         # 数据编排
├── utils/                 # 工具函数
├── App.vue                # 根组件
├── main.js                # 入口
├── router.js              # 路由配置
└── store.js               # Vuex 状态管理
```

**功能说明**:

- **用户认证**：登录、注册、找回密码
- **系统管理**：机构、用户、角色、租户、日志、日历、App管理
- **资源管理**：数据库、数据字典、校验规则、权限表达式
- **应用管理**：应用创建、设计、开发、设置、版本管理
- **数据编排**：基于 LogicFlow 的可视化流程编排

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

## 三、问题与改进建议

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

`base` (React) 和 `base_vue` (Vue) 功能高度重复，但 Vue 版功能更完整：
- React 版缺少：系统管理、资源管理、应用详情等核心功能; 这部分代码已经废弃，不再使用
- Vue 版缺少：主题紧凑模式切换； 所有的后续开发工作将在这个版本中进行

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

| 维度           | 评估                               |
| -------------- | ---------------------------------- |
| **技术选型**   | 现代化 (React 19 / Vue 3 / Vite 7) |
| **代码规范**   | 有 ESLint + Prettier + Husky       |
| **功能完整度** | Vue 版较完整，React 版功能缺失     |
| **代码质量**   | 有调试残留、变量未定义等 bug       |
| **安全性**     | 敏感信息硬编码、密码存储不当       |
| **测试覆盖**   | 无测试框架                         |
| **文档**       | 缺少开发文档                       |

**优先修复**:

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
