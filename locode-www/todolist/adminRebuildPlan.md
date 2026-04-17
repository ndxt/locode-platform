# admin 重构研发计划

> 版本：1.0 | 日期：2026-04-14
> 基于 adminRebuid.md 方案二（React 19 + TypeScript 重写）
> 落地路径：`locode-www/apps/admin/`（`@locode/admin`）

---

## 一、目标与约束

### 目标

将 `packages/base_vue/`（Vue 3 管理后台）重构为 `apps/admin/`（React 19 + TypeScript），与 `apps/preview/` 技术栈统一，消除双框架维护成本。

### 约束

1. **`packages/base_vue/` 全程只读，不做任何修改**：重构过程中不触碰旧版本任何文件，新版本完全独立在 `apps/admin/` 中开发
2. **新老版本并行运行**：`packages/base_vue/`（端口 8080）与 `apps/admin/`（独立端口）可同时启动，便于功能对照、视觉比对和回归验证
3. **base_vue 作为"黄金参考"**：功能基准、视觉参考、接口行为参考，新版本以旧版本为对齐目标
4. **legacy 移入是收尾动作**：`packages/base_vue/` 移入 `legacy/` 仅在全部功能验证通过后执行，不在重构过程中进行
5. **技术栈与 preview 一致**：React 19 + TypeScript + Vite 6 + Tailwind CSS 4 + Ant Design 6 + React Router 7
6. **共享公共代码**：与 preview 共同访问的后端 API 封装到 `packages/api-client/`，共享 UI 组件封装到 `packages/ui/`
7. **充分利用 AI**：Vue SFC → React TSX 转换、API 层批量生成、CRUD 页面生成均由 AI Agent 完成，人工负责审查和业务逻辑验证

---

## 二、目录结构规划

```
locode-www/
├── apps/
│   └── admin/                         # @locode/admin（新建）
│       ├── src/
│       │   ├── main.tsx               # 应用入口
│       │   ├── App.tsx                # 根组件（路由 + 全局 Provider）
│       │   ├── router/
│       │   │   └── index.tsx          # React Router 7 路由配置（全懒加载）
│       │   ├── store/
│       │   │   ├── useUserStore.ts    # 用户信息（Zustand）
│       │   │   ├── useAppStore.ts     # 当前应用信息
│       │   │   └── useDictStore.ts    # 数据字典缓存
│       │   ├── api/                   # admin 特有 API（复用 @locode/api-client）
│       │   │   └── index.ts
│       │   ├── components/            # admin 特有通用组件
│       │   │   ├── Layout/            # 主布局（侧边栏 + 顶栏 + 内容区）
│       │   │   ├── LogicFlowEditor/   # LogicFlow React 版封装
│       │   │   ├── MonacoEditor/      # Monaco Editor React 封装
│       │   │   ├── CodeEditor/        # CodeMirror 6 封装
│       │   │   └── Expression/        # 表达式编辑器
│       │   ├── pages/
│       │   │   ├── login/             # 登录（含租户选择/LDAP）
│       │   │   ├── register/          # 注册
│       │   │   ├── retrieve/          # 找回密码
│       │   │   ├── personal/          # 个人设置
│       │   │   ├── system/            # 系统管理
│       │   │   │   ├── unit/          # 机构维护
│       │   │   │   ├── user/          # 用户管理
│       │   │   │   ├── role/          # 角色管理
│       │   │   │   ├── log/           # 系统日志
│       │   │   │   ├── calendar/      # 企业日历
│       │   │   │   ├── deptUnit/      # 部门机构树
│       │   │   │   ├── deptUser/      # 部门用户关系
│       │   │   │   ├── mobile/        # 移动 App 管理
│       │   │   │   ├── lessee/        # 当前租户
│       │   │   │   └── tenant/        # 多租户管理
│       │   │   ├── resource/          # 资源管理
│       │   │   │   ├── database/      # 数据库表设计
│       │   │   │   ├── dict/          # 数据字典
│       │   │   │   ├── rule/          # 校验规则
│       │   │   │   └── formula/       # 权限表达式
│       │   │   ├── logicFlow/         # 数据编排
│       │   │   ├── application/       # 我的应用
│       │   │   └── app/               # 应用开发
│       │   │       ├── design/
│       │   │       ├── develop/       # 内嵌 preview 编辑器
│       │   │       ├── setting/
│       │   │       └── recycle/
│       │   ├── hooks/                 # 通用 hooks
│       │   ├── utils/                 # 工具函数（从 base_vue 迁移）
│       │   └── types/                 # TypeScript 类型定义
│       ├── index.html
│       ├── vite.config.ts
│       ├── tsconfig.json
│       └── package.json               # @locode/admin
│
├── packages/
│   ├── api-client/                    # @locode/api-client（新建，admin + preview 共享）
│   │   ├── src/
│   │   │   ├── core.ts                # Axios 封装 + 认证拦截器
│   │   │   ├── auth.ts                # 认证 API
│   │   │   ├── user.ts                # 用户 API
│   │   │   ├── org.ts                 # 组织机构 API
│   │   │   ├── tenant.ts              # 租户 API
│   │   │   ├── app.ts                 # 应用管理 API
│   │   │   ├── page.ts                # 页面管理 API
│   │   │   ├── dde.ts                 # DDE API
│   │   │   ├── resource.ts            # 资源管理 API
│   │   │   └── index.ts               # 统一导出
│   │   └── package.json
│   │
│   └── ui/                            # @locode/ui（新建，admin + im 共享）
│       ├── src/
│       │   ├── UserSelect/            # 用户选择器
│       │   ├── UnitSelect/            # 机构选择器
│       │   ├── RoleSelect/            # 角色选择器
│       │   ├── DictSelect/            # 字典选择器
│       │   ├── PageSelect/            # 页面选择器
│       │   └── index.ts
│       └── package.json
```

---

## 三、技术选型

| 技术 | 选型 | 说明 |
|------|------|------|
| 框架 | React 19 + TypeScript | 与 preview 一致 |
| UI 库 | Ant Design 6.x | 与 preview 一致 |
| 路由 | React Router 7 | 支持路由级懒加载 |
| 状态管理 | Zustand | 轻量，替代 Vuex |
| 样式 | Tailwind CSS 4 | 与 preview 一致 |
| HTTP | Axios（封装到 @locode/api-client） | 统一拦截器 |
| 流程图 | LogicFlow React 版 | 替代 Vue 版 |
| 代码编辑器 | Monaco Editor + vite-plugin-monaco-editor | 按需加载 |
| 富文本 | CodeMirror 6 | 升级自 5.x |
| 构建 | Vite 6 + manualChunks 分包 | 与 preview 一致 |
| 测试 | Vitest + Playwright | 复用 preview 测试体系 |

---

## 四、分阶段研发计划

### 阶段 0：准备工作（第 1 周，约 3 天）

**目标**：搭建 admin 应用骨架，建立共享包，确保开发环境可运行。

**任务**：

1. **创建 `apps/admin/` 应用骨架**
   - 初始化 package.json（`@locode/admin`）
   - 配置 vite.config.ts（代理、分包、Monaco Worker）
   - 配置 tsconfig.json、tailwind.config.ts
   - 创建 main.tsx、App.tsx 入口
   - 配置 React Router 7 路由骨架（所有路由占位）
   - 配置 Zustand store 骨架

2. **创建 `packages/api-client/` 共享 API 包**
   - 封装 Axios 核心（拦截器、Token 刷新、错误处理）
   - 将 base_vue 的 `api/core.js` 迁移为 TypeScript 版本
   - AI Agent 批量将 base_vue 的 37 个 API 模块转换为 TypeScript 类型化版本

3. **创建 `packages/ui/` 共享 UI 包**
   - 初始化包结构
   - 迁移通用选择器组件（UserSelect、UnitSelect、RoleSelect、DictSelect、PageSelect）

4. **配置 pnpm workspace**
   - 将 `apps/admin/` 和新建包加入 workspace
   - 验证包间依赖解析正常

**AI 辅助**：
- API 层批量转换（37 个模块）由 AI Agent 完成，人工审查类型定义
- 选择器组件 Vue → React 转换由 AI 完成

**验收标准**：`pnpm --filter @locode/admin dev` 可启动，显示空白路由骨架页面。

---

### 阶段 1：认证与基础框架（第 1-2 周，约 5 天）

**目标**：完成登录流程和主布局框架，建立权限控制体系。

**任务**：

1. **认证页面**（AI 辅助转换，人工验证）
   - 登录页（含租户选择、LDAP 登录、记住密码）
   - 注册页
   - 找回密码页
   - 对照 base_vue 登录页验证 UI 和交互一致性

2. **主布局组件**
   - 侧边栏导航（动态菜单，基于权限）
   - 顶部工具栏（用户信息、主题切换、退出）
   - 内容区域（面包屑 + 路由出口）
   - 响应式折叠

3. **权限控制**
   - 路由守卫（`NO_AUTH` / `AUTH` 路由分类，与 base_vue 保持一致）
   - 权限判断 hooks（`usePermission`，基于 `topUnit` 和 `tenantRole`）
   - 菜单动态渲染

4. **全局状态**
   - `useUserStore`：用户信息、登录状态
   - `useDictStore`：字典缓存（12 个字典类型）
   - `useAppStore`：当前应用上下文

**AI 辅助**：
- 登录页 Vue SFC → React TSX 转换
- 布局组件骨架生成

**验收标准**：可完整走通登录 → 进入主界面 → 退出登录流程，权限路由守卫生效。

---

### 阶段 2：系统管理模块（第 2-4 周，约 8 天）

**目标**：完成系统管理全部 10 个子模块，对照 base_vue 验证功能完整性。

**子模块清单**（按优先级排序）：

| 子模块 | 文件数估计 | AI 辅助策略 |
|--------|-----------|------------|
| 用户管理（user） | 4-5 | Vue → React 转换 + CRUD 模板生成 |
| 机构维护（unit） | 4-5 | 树形组件 + LDAP 同步 |
| 角色管理（role） | 3-4 | CRUD 模板 |
| 系统日志（log） | 2-3 | 表格 + 筛选 |
| 企业日历（calendar） | 2-3 | 日历组件 |
| 部门机构树（deptUnit） | 2-3 | 树形组件 |
| 部门用户关系（deptUser） | 2-3 | 关联管理 |
| 移动 App 管理（mobile） | 2-3 | CRUD 模板 |
| 当前租户（lessee） | 2-3 | 表单 |
| 多租户管理（tenant） | 3-4 | CRUD + 管理员分配 |

**AI 辅助**：
- 每个子模块：提供 base_vue 对应 Vue 文件 → AI 输出 React TSX
- CRUD 页面（表格 + 弹窗表单）由 AI 基于模板批量生成
- 人工负责：业务逻辑验证、权限判断、边界情况处理

**测试策略**：
- 每个子模块完成后，对照 base_vue 进行功能对比测试
- 使用 base_vue 作为视觉参考，确保 UI 布局和交互一致

**验收标准**：系统管理 10 个子模块全部可用，与 base_vue 功能对等。

---

### 阶段 3：资源管理模块（第 4-5 周，约 6 天）

**目标**：完成资源管理 4 个子模块，重点处理复杂的数据库表设计功能。

**子模块清单**：

| 子模块 | 复杂度 | 说明 |
|--------|--------|------|
| 数据库表设计（database） | 高 | 元数据管理、字段设计、发布、SQL 生成 |
| 数据字典（dict） | 中 | 目录树 + 明细管理、导入导出 |
| 校验规则（rule） | 中 | CRUD + 公式测试 |
| 权限表达式（formula） | 中 | CRUD + 计算用户/机构 |

**特殊处理**：
- `database` 模块包含 `meta_data/` 下 7 个字段操作子组件，需逐一迁移
- 字段类型选择、关联关系配置等复杂交互需人工重点审查

**AI 辅助**：
- 提供 base_vue 的 `resource/` 目录下所有 Vue 文件 → AI 批量转换
- 复杂子组件（meta_data）逐个转换并验证

**验收标准**：资源管理 4 个子模块全部可用，数据库表设计功能与 base_vue 对等。

---

### 阶段 4：应用管理与数据编排（第 5-6 周，约 5 天）

**目标**：完成应用管理和数据编排（LogicFlow）模块。

**任务**：

1. **应用管理（application）**
   - 应用列表（卡片/列表视图）
   - 应用创建/编辑/删除
   - 应用分配

2. **数据编排（logicFlow）**
   - LogicFlow React 版适配（base_vue 使用 Vue 版，需切换到 React 版 API）
   - 流程节点定义迁移
   - 流程编辑器集成

**LogicFlow 迁移注意事项**：
- `@logicflow/core` 和 `@logicflow/extension` 支持 React，但 API 与 Vue 版有差异
- 自定义节点（CustomNode）需要用 React 方式重写
- 这是 AI 辅助效果最有限的部分，需要较多人工投入

**AI 辅助**：
- 应用管理页面 Vue → React 转换
- LogicFlow 节点定义转换（AI 辅助，人工验证 API 差异）

**验收标准**：应用列表可用，数据编排流程图可正常编辑和保存。

---

### 阶段 5：应用开发模块（第 6-8 周，约 8 天）

**目标**：完成应用开发主框架，集成 preview 编辑器，实现完整的应用开发流程。

**任务**：

1. **应用开发框架（app/）**
   - 应用开发主布局（左侧文件树 + 右侧内容区）
   - 应用设计（design）
   - 应用设置（setting）：信息/数据库/字典/角色/版本
   - 回收站（recycle）

2. **集成 preview 编辑器（app/develop/）**
   - 页面开发：通过路由跳转或 iframe 内嵌 preview
   - DDE 开发：内嵌 DDE 编辑器
   - 工作流开发：内嵌工作流编辑器
   - 认证上下文传递（同域路由跳转，无需 postMessage）

3. **个人设置（personal/）**
   - 个人信息修改
   - 密码修改
   - 手机/邮箱绑定
   - 登录记录

**preview 集成方案**：
- admin 和 preview 同域部署，通过 URL 参数传递 `applicationId`、`fileId` 等上下文
- Token 通过共享 localStorage（统一 key 规范）传递，消除 URL 传 token 的安全隐患
- 或直接路由跳转到 preview 应用（`/locode/shenbi/?mode=shell&...`）

**AI 辅助**：
- 应用开发各子页面 Vue → React 转换
- 个人设置弹窗组件转换

**验收标准**：可完整走通"创建应用 → 进入开发 → 打开页面编辑器 → 保存"全流程。

---

### 阶段 6：性能优化与测试（第 8-9 周，约 5 天）

**目标**：完成按需加载优化，建立测试体系，确保生产可用。

**任务**：

1. **按需加载优化**（参考 adminRebuid.md 方案二优化方案）
   - 路由级懒加载（所有页面路由改为 `lazy: () => import(...)`）
   - Vite manualChunks 分包配置
   - Monaco Editor Worker 异步加载（`vite-plugin-monaco-editor`）
   - LogicFlow 懒加载
   - Prefetch 预加载策略

2. **测试**
   - 单元测试：核心 hooks、utils、API 层（Vitest）
   - E2E 测试：登录、用户管理 CRUD、应用创建（Playwright）
   - 对照 base_vue 进行全功能回归测试

3. **安全修复**（修复 base_vue 中已知问题）
   - AES 加密变量定义
   - 移除硬编码内网 IP（改用环境变量）
   - 密码不存储到 localStorage

4. **部署配置**
   - Nginx 配置（admin 和 preview 同域部署）
   - 环境变量配置（`.env.production`、`.env.development`）

**验收标准**：首屏 TTI < 2 秒，核心功能测试覆盖，无已知安全漏洞。

---

### 阶段 7：迁移切换（第 9-10 周，约 3 天）

**目标**：将 base_vue 移入 legacy，完成正式切换。

**任务**：

1. **并行验证**
   - admin 与 base_vue 并行运行，逐模块对比验证
   - 收集用户反馈，修复遗漏功能

2. **切换**
   - 将 `packages/base_vue/` 移入 `legacy/base_vue/`
   - 更新 pnpm-workspace.yaml
   - 更新部署脚本，切换到 admin

3. **文档更新**
   - 更新 CLAUDE.md 中的前端应用说明
   - 更新 analyse.md

**验收标准**：admin 正式上线，base_vue 进入只读状态。

---

## 五、时间安排总览

| 阶段 | 内容 | 时长 | 人工工作量 | AI 辅助后 |
|------|------|------|-----------|----------|
| 阶段 0 | 准备工作（骨架 + 共享包） | 第 1 周 | 5 天 | 3 天 |
| 阶段 1 | 认证与基础框架 | 第 1-2 周 | 7 天 | 5 天 |
| 阶段 2 | 系统管理模块 | 第 2-4 周 | 12 天 | 8 天 |
| 阶段 3 | 资源管理模块 | 第 4-5 周 | 8 天 | 6 天 |
| 阶段 4 | 应用管理与数据编排 | 第 5-6 周 | 7 天 | 5 天 |
| 阶段 5 | 应用开发模块 | 第 6-8 周 | 12 天 | 8 天 |
| 阶段 6 | 性能优化与测试 | 第 8-9 周 | 8 天 | 5 天 |
| 阶段 7 | 迁移切换 | 第 9-10 周 | 4 天 | 3 天 |
| **合计** | | **约 10 周** | **63 天** | **约 43 天** |

> 开发人员：1 人 + N 个 AI Agent
> 时长为工作日，不含节假日
> AI 辅助后的工作量基于 adminRebuid.md 中的估算（Vue→React 转换准确率约 80%）

---

## 六、AI 辅助策略

### 高效利用 AI 的任务

| 任务类型 | AI 辅助方式 | 预期准确率 |
|---------|------------|-----------|
| Vue SFC → React TSX 转换 | 提供 Vue 文件，AI 输出等价 React 组件 | ~80% |
| API 层 TypeScript 化 | 提供 JS API 文件，AI 输出带类型的 TS 版本 | ~95% |
| CRUD 页面生成 | 提供表格字段和 API 定义，AI 生成完整页面 | ~75% |
| 工具函数迁移 | 纯函数逻辑，AI 转换准确率高 | ~95% |
| 测试用例生成 | 提供组件/函数，AI 生成 Vitest 测试 | ~70% |

### 需要人工重点审查的任务

- **业务逻辑验证**：权限判断、状态流转、边界情况
- **LogicFlow React 版适配**：API 差异需人工处理
- **preview 集成**：认证上下文传递方案
- **集成测试**：需连接真实后端验证
- **安全相关代码**：认证、加密、权限

### AI Agent 工作流建议

```
1. 准备阶段：将 base_vue 对应模块的所有 Vue 文件提供给 Agent
2. 转换阶段：Agent 批量输出 React TSX 文件
3. 审查阶段：人工审查业务逻辑，修正 AI 错误（约 20% 需要修改）
4. 验证阶段：对照 base_vue 进行功能对比测试
5. 迭代阶段：修复测试中发现的问题
```

---

## 七、风险与应对

| 风险 | 概率 | 影响 | 应对措施 |
|------|------|------|---------|
| LogicFlow React 版 API 差异大 | 高 | 中 | 提前调研 React 版文档，预留额外时间 |
| AI 转换准确率低于预期 | 中 | 中 | 增加人工审查时间，降低 AI 依赖比例 |
| preview 集成复杂度超预期 | 中 | 高 | 优先采用路由跳转方案，降低集成复杂度 |
| base_vue 中存在未文档化的业务逻辑 | 高 | 中 | 以 base_vue 为参考，逐功能对比验证 |
| 性能优化效果不达预期 | 低 | 中 | 参考 adminRebuid.md 中的详细优化方案 |

---

## 八、与 preview 的共享边界

### 放入 `packages/api-client/`（admin + preview 共享）

- Axios 核心封装（拦截器、Token 刷新）
- 认证 API（`/apis/sys/auth`）
- 用户 API（`/apis/sys/user`）
- 组织机构 API（`/apis/sys/org`）
- 应用管理 API（`/apis/app/info`）
- 页面管理 API（`/apis/page/info`）
- DDE API（`/apis/dde/info`）

### 放入 `packages/ui/`（admin + im 共享）

- UserSelect（用户选择器）
- UnitSelect（机构选择器）
- RoleSelect（角色选择器）
- DictSelect（字典选择器）
- PageSelect（页面选择器）

### 保留在 `apps/admin/src/`（admin 特有）

- 主布局（侧边栏 + 顶栏）
- 系统管理、资源管理等业务页面
- LogicFlow 编辑器封装
- Monaco Editor 封装
- admin 特有的 Zustand store

---

## 九、参考资源

- **旧版本参考**：`packages/base_vue/`（功能参考 + 视觉参考）
- **技术参考**：`apps/preview/`（技术栈参考 + 代码风格参考）
- **API 文档**：`packages/base_vue/src/api/index.js`（37 个 API 模块清单）
- **目录规划**：`todolist/structure.md`
- **方案分析**：`todolist/adminRebuid.md`
