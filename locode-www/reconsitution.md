# 两个前端应用合并分析

## 背景

当前 locode-www 存在两个独立前端应用：
- **应用一** `packages/base_vue/`：Vue 3 低代码平台管理后台（`@locode/base`）
- **应用二** `apps/preview/`：React 19 低代码页面编辑器（`@shenbi/preview`）

两者通过 `window.open()` 松散集成，用户体验割裂。本文档分析是否应该合并、如何合并、以及合并后的按需加载方案。

---

## 一、两个应用的技术架构区别

### 框架与语言

| 维度 | base_vue（应用一） | preview（应用二） |
|------|-------------------|------------------|
| 框架 | Vue 3.5 + Options/Composition API | React 19 + TypeScript |
| UI 库 | Ant Design Vue 4.2 | Ant Design 6.3（React 版） |
| 状态管理 | Vuex 4（集中式 store） | React Hooks（分散式，无全局 store） |
| 路由 | Vue Router 4（Hash 模式，多级嵌套路由） | 无路由库，基于 URL 参数（`?id=&unit=&token=`） |
| 样式 | Less 4 | Tailwind CSS 4 |
| HTTP | Axios（统一拦截器，Token 自动刷新） | 原生 fetch |
| 持久化 | localStorage（`locode2_store`） | IndexedDB（项目注册表）+ localStorage（工作区状态） |
| 测试 | 无 | Vitest 单元测试 + Playwright E2E |
| 构建 | Vite 7，输出 `/`（testline）或 `/locode/v2`（cloud） | Vite 6，输出 `/locode/shenbi/` |

### 职责定位

- **base_vue**：平台管理后台，负责系统/资源/应用的 CRUD 管理，是"管理控制台"
- **preview**：页面编辑器与运行时，负责 PageSchema 的可视化编辑、AI 生成、GitLab 同步，是"设计工具"

### 集成现状

base_vue 中 `page.vue`、`dde.vue`、`flow.vue` 通过硬编码 URL 打开 preview：
```javascript
window.open(`https://cloud.centit.com/locode/shenbi/?mode=shell`)
```
preview 通过 URL 参数接收上下文（`?id=appId&unit=topUnit&token=accessToken&resourceType=page&fileId=pageId`）。

**两者无任何代码共享**，认证 token 通过 URL 参数传递，存在安全隐患。

---

## 二、是否可以合并为同一个应用

**技术上可行，但存在重大挑战**：

### 可行性依据
1. 两者都通过同一套后端 API（`/apis/*`）通信
2. 认证机制相同（`x-auth-token` header）
3. 用户数据结构相同（topUnit、tenantRole）
4. preview 已有 `PreviewLocodeHost` 组件专门处理 Locode 后端集成

### 主要挑战
1. **框架异构**：Vue 3 vs React 19，无法直接共享组件
2. **依赖体积**：preview 依赖 13 个 `@shenbi/*` 包（编辑器核心、插件体系），体积庞大
3. **构建工具版本差异**：base_vue 用 Vite 7，preview 用 Vite 6
4. **状态管理模式不同**：Vuex 集中式 vs React Hooks 分散式

### 合并方案选择

**推荐方案：以 base_vue 为宿主，通过 iframe 嵌入 preview**

理由：
- 避免框架混用（Vue + React 混用会引入 react-dom 到 Vue 应用，增加复杂度）
- preview 已有 iframe 渲染模式（`renderMode: 'iframe'`）
- 用户体验从"新窗口"升级为"内嵌面板"，无需重新登录
- 两个应用可独立部署和更新

**备选方案：Vue 应用中通过 `@vitejs/plugin-react` 混用 React 组件**（复杂度高，不推荐）

---

## 三、合并优缺点对比

### 优点

| 优点 | 说明 |
|------|------|
| 统一认证 | 无需通过 URL 传递 token，消除安全隐患 |
| 无缝导航 | 从管理后台直接进入编辑器，无新窗口跳转 |
| 共享用户上下文 | topUnit、appInfo 等上下文无需重复传递 |
| 统一部署 | 一个服务地址，简化运维 |
| 统一主题 | 可共享主题配置（深色/浅色模式） |

### 缺点

| 缺点 | 说明 |
|------|------|
| 首屏体积增大 | preview 的 @shenbi/* 插件包体积大，影响管理后台首屏 |
| 维护复杂度增加 | 两套框架代码在同一仓库，需要协调版本升级 |
| 构建时间增加 | 合并后构建产物更大 |
| 独立部署能力丧失 | 无法单独更新编辑器而不影响管理后台 |

---

## 四、按需加载方案

合并后通过以下策略避免首屏加载过多资源：

### 4.1 路由级代码分割（Route-based Code Splitting）

在 base_vue 的路由配置中，将编辑器相关路由改为动态导入：

```javascript
// router.js - 编辑器路由懒加载
{
  path: '/app/:applicationId/develop',
  name: 'develop',
  component: () => import('@/pages/app/develop/index.vue'),  // 已有懒加载
}
```

对于嵌入的 preview iframe，仅在用户进入编辑页面时才加载 iframe src。

### 4.2 iframe 延迟加载

```vue
<!-- page.vue -->
<template>
  <iframe v-if="editorVisible" :src="editorUrl" />
  <button v-else @click="editorVisible = true">打开编辑器</button>
</template>
```

### 4.3 preview 应用内部的插件按需加载

preview 的插件注册表（`preview-plugin-registry.tsx`）已支持条件加载：
```typescript
// shellMode 才加载文件管理插件
{ id: 'shenbi.plugin.files', enabled: shellMode }
// shellMode + gitlabSync 才加载 GitLab 同步插件
{ id: 'shenbi.plugin.gitlab-sync', enabled: shellMode && enableGitlabSync }
```

可进一步扩展为动态 import：
```typescript
const plugin = await import('@shenbi/editor-plugin-ai-chat');
```

### 4.4 Vite 手动分包（Manual Chunks）

在 preview 的 `vite.config.ts` 中配置手动分包：
```typescript
build: {
  rollupOptions: {
    output: {
      manualChunks: {
        'editor-core': ['@shenbi/editor-core', '@shenbi/schema', '@shenbi/engine'],
        'editor-ui': ['@shenbi/editor-ui'],
        'plugin-ai': ['@shenbi/editor-plugin-ai-chat', '@shenbi/editor-plugin-ai-chat-agent'],
        'plugin-canvas': ['@shenbi/editor-plugin-page-canvas'],
        'plugin-gitlab': ['@shenbi/editor-plugin-gitlab-sync'],
        'vendor-antd': ['antd'],
      }
    }
  }
}
```

### 4.5 预加载策略

用户进入应用开发页面时，预加载编辑器资源（不阻塞当前页面）：
```javascript
// 用户进入 /app/:id 时，预加载编辑器 chunk
router.beforeEach((to) => {
  if (to.name === 'app') {
    const link = document.createElement('link');
    link.rel = 'prefetch';
    link.href = '/locode/shenbi/assets/editor-core.js';
    document.head.appendChild(link);
  }
});
```

---

## 五、合并的具体步骤

### 阶段一：统一认证（1-2天）

**目标**：消除 URL 传递 token 的安全隐患

1. **修改 base_vue 的跳转逻辑**（`page.vue`、`dde.vue`、`flow.vue`）：
   - 从硬编码 URL 改为读取当前环境的 preview 地址（环境变量 `VITE_EDITOR_URL`）
   - 传递当前用户的 topUnit 和 applicationId，但不传递 token
   - 改用 postMessage 或共享 cookie 传递认证信息

2. **修改 preview 的认证接收**（`LocodeLoginDialog.tsx`、`useLocodePreviewHost.tsx`）：
   - 支持从父窗口接收认证上下文（postMessage）
   - 或改为共享 cookie 域认证

**关键文件**：
- `packages/base_vue/src/pages/app/develop/page.vue`
- `packages/base_vue/src/pages/app/develop/dde.vue`
- `packages/base_vue/src/pages/app/develop/flow.vue`
- `apps/preview/src/locode/LocodeLoginDialog.tsx`
- `apps/preview/src/App.tsx`（`PreviewLocodeHost` 组件）

### 阶段二：iframe 内嵌集成（2-3天）

**目标**：将 preview 从新窗口改为内嵌 iframe

1. **在 base_vue 中创建编辑器容器组件**：
   - 新建 `packages/base_vue/src/components/EditorFrame.vue`
   - 封装 iframe 加载、通信、全屏切换逻辑

2. **修改应用开发页面**：
   - `page.vue`：将 `window.open()` 替换为 `<EditorFrame>` 组件
   - `dde.vue`：同上
   - `flow.vue`：同上

3. **配置 preview 的 CORS 和 iframe 嵌入策略**：
   - 修改 preview 的 `vite.config.ts`，允许被 base_vue 域名嵌入
   - 配置 `X-Frame-Options` 或 `Content-Security-Policy`

4. **实现 postMessage 通信协议**：
   - base_vue → preview：传递 `{ type: 'auth', token, topUnit, applicationId, fileId }`
   - preview → base_vue：传递 `{ type: 'ready' }` / `{ type: 'saved', fileId }` / `{ type: 'error', message }`

### 阶段三：统一部署配置（1天）

**目标**：一个服务地址提供两个应用

1. **修改 Nginx/反向代理配置**：
   ```nginx
   location / {
     root /dist/base_vue;
     try_files $uri $uri/ /index.html;
   }
   location /locode/shenbi/ {
     root /dist/preview;
     try_files $uri $uri/ /locode/shenbi/index.html;
   }
   ```

2. **修改 base_vue 的 `VITE_EDITOR_URL`**：
   - 开发环境：`http://localhost:5174`（preview 独立端口）
   - 生产环境：`/locode/shenbi/`（同域路径）

3. **更新 CI/CD 流程**：
   - 同时构建两个应用
   - 将产物合并到同一部署目录

### 阶段四：按需加载优化（2-3天）

**目标**：优化首屏性能

1. **preview 应用分包**：
   - 修改 `apps/preview/vite.config.ts`，配置 `manualChunks`
   - 将 AI 插件、GitLab 插件等非核心功能分离为独立 chunk

2. **base_vue 路由懒加载审查**：
   - 确认所有路由组件已使用动态 import
   - 对编辑器相关路由添加预加载提示

3. **iframe 懒加载**：
   - 编辑器 iframe 仅在用户点击"打开编辑器"时才设置 src
   - 用户进入应用开发页面时，预加载 preview 的关键 chunk

---

## 验证方案（方案一）

1. **认证验证**：在 base_vue 登录后，进入应用开发页面，确认 preview iframe 无需重新登录
2. **通信验证**：在 base_vue 中选择一个页面，确认 preview 打开对应文件
3. **性能验证**：使用 Chrome DevTools Network 面板，确认首屏不加载编辑器 chunk
4. **E2E 验证**：运行 `pnpm --filter @shenbi/preview test:e2e`，确认 CRUD 流程正常
5. **构建验证**：`pnpm -r build`，确认两个应用均可正常构建

---

## 六、方案二：用 React 19 + TypeScript 重写管理后台

### 6.1 方案描述

废弃 `packages/base_vue/` 的 Vue 3 代码，以 `apps/preview/` 的技术栈（React 19 + TypeScript + Ant Design 6.3 + Tailwind CSS 4 + Vite 6）为基础，在同一个 React 应用中重新实现管理后台的全部功能，与 preview 编辑器合并为一个统一的前端应用。

**目标产物**：一个 React 应用，同时包含：
- 原 base_vue 的所有管理后台功能（系统管理、资源管理、应用管理等）
- 原 preview 的页面编辑器与运行时功能

### 6.2 需要重写的功能清单

base_vue 中需要迁移到 React 的内容：

| 模块 | 页面数 | 主要功能 |
|------|--------|---------|
| 认证 | 3 | 登录（含租户选择/LDAP）、注册、找回密码 |
| 个人设置 | 1+6弹窗 | 信息/密码/手机/邮箱/登录名/登录记录 |
| 系统管理 | 10 | 机构、用户、角色、租户、日志、日历、部门、移动App |
| 资源管理 | 4 | 数据库表设计、数据字典、校验规则、权限表达式 |
| 数据编排 | 1 | LogicFlow 可视化流程编排 |
| 应用管理 | 1 | 应用列表、分配 |
| 应用开发 | 4+工具栏 | 设计、开发（页面/DDE/工作流）、设置、回收站 |
| 通用组件 | 30+ | 表单、表格、选择器、编辑器等 |
| API 层 | 37个模块 | 全部后端接口封装 |
| 工具函数 | 40+ | 缓存、加密、树操作、日期等 |

**总计**：约 200+ 个 Vue 组件文件需要用 React/TypeScript 重写。

---

## 七、两个方案的优缺点对比

### 方案一：iframe 集成（保留双框架）

| 维度 | 优点 | 缺点 |
|------|------|------|
| 技术风险 | 低，两个应用独立演进 | iframe 通信复杂，postMessage 协议需维护 |
| 用户体验 | 比新窗口好，但 iframe 有边界感 | 全屏编辑器体验受限，iframe 内外样式隔离 |
| 代码复用 | 无需重写，保留现有 Vue 代码 | 两套框架长期并存，技术债务持续积累 |
| 团队成本 | 短期工作量小 | 需要同时维护 Vue 和 React 两套技术栈 |
| 性能 | 管理后台首屏不受编辑器影响 | iframe 额外内存开销，两套运行时并存 |
| 部署 | 两个应用可独立部署更新 | 需要 Nginx 路由配置，跨域问题需处理 |
| 认证安全 | 通过 postMessage 传递 token，比 URL 参数安全 | 仍需跨应用传递认证信息 |
| 长期维护 | 编辑器升级不影响管理后台 | Vue 3 → Vue 4 升级时仍需处理 |

### 方案二：React 重写（统一技术栈）

| 维度 | 优点 | 缺点 |
|------|------|------|
| 技术风险 | 长期低，统一技术栈 | 短期高，重写过程中功能可能缺失或有 bug |
| 用户体验 | 完全无缝，管理后台与编辑器深度集成 | 重写期间用户需使用旧版本 |
| 代码复用 | 与 preview 共享组件、hooks、工具函数 | Vue 代码无法直接复用，需逐一重写 |
| 团队成本 | 长期只维护一套技术栈 | 短期工作量大，需要 React/TypeScript 能力 |
| 性能 | 单一运行时，无 iframe 开销，代码分割更灵活 | 重写初期可能引入性能问题 |
| 部署 | 单一应用，部署简单 | 重写完成前需维护两套部署 |
| 认证安全 | 统一认证，无跨应用 token 传递 | 重写期间需维护两套认证逻辑 |
| 长期维护 | 技术栈统一，升级成本低 | 重写本身是一次大规模技术债务清偿 |
| TypeScript | 全面 TypeScript，类型安全 | 需要补充大量类型定义 |
| 测试 | 可复用 preview 的 Vitest + Playwright 体系 | 需要为新写的管理后台补充测试 |

### 综合对比

| 对比维度 | 方案一（iframe 集成） | 方案二（React 重写） |
|---------|---------------------|-------------------|
| 短期工作量 | 小（1-2周） | 大（2-4个月） |
| 长期维护成本 | 高（双框架） | 低（单框架） |
| 用户体验上限 | 中（iframe 边界） | 高（完全集成） |
| 技术债务 | 持续积累 | 一次性清偿 |
| 适合场景 | 快速上线、资源有限 | 长期产品、追求质量 |

---

## 八、借助 AI 能力的工作量评估

### 方案一工作量（iframe 集成）

| 阶段 | 任务 | 人工工作量 | AI 辅助后 |
|------|------|-----------|----------|
| 统一认证 | postMessage 协议设计 + 实现 | 3天 | 1天 |
| iframe 集成 | EditorFrame.vue + 3个页面改造 | 3天 | 1天 |
| 部署配置 | Nginx + CI/CD | 1天 | 0.5天 |
| 按需加载 | manualChunks + prefetch | 2天 | 1天 |
| 测试验证 | 集成测试 | 2天 | 1天 |
| **合计** | | **11天** | **4.5天** |

### 方案二工作量（React 重写）

base_vue 功能规模：
- 约 200+ 个 Vue 组件（含弹窗、表单、表格等）
- 37 个 API 模块（约 300+ 个接口函数）
- 40+ 个工具函数
- 路由配置、状态管理、认证逻辑

| 模块 | 组件/文件数 | 人工工作量 | AI 辅助后 |
|------|-----------|-----------|----------|
| 项目脚手架（路由/状态/认证） | 5 | 3天 | 1天 |
| API 层（37个模块） | 37 | 5天 | 1天 |
| 工具函数迁移 | 3 | 2天 | 0.5天 |
| 通用组件（Form/Table/Modal等） | 15 | 5天 | 2天 |
| 选择器组件（10+个） | 10 | 3天 | 1天 |
| 认证页面（登录/注册/找回密码） | 3 | 3天 | 1天 |
| 个人设置（6个弹窗） | 7 | 2天 | 0.5天 |
| 系统管理（10个页面+弹窗） | 30+ | 8天 | 3天 |
| 资源管理（4个页面+弹窗） | 20+ | 6天 | 2天 |
| 数据编排（LogicFlow） | 10+ | 5天 | 2天 |
| 应用管理 | 5 | 2天 | 0.5天 |
| 应用开发（设计/开发/设置/回收站） | 30+ | 10天 | 3天 |
| 集成测试 + bug 修复 | - | 10天 | 5天 |
| **合计** | **175+** | **64天** | **22.5天** |

### AI 辅助的关键假设

AI 能显著提速的任务：
- **Vue → React 组件转换**：给定 Vue SFC，AI 可直接输出等价的 React TSX，准确率约 80%，人工只需审查和修正
- **API 函数迁移**：Axios 调用模式固定，AI 可批量转换为 TypeScript 类型化版本
- **工具函数迁移**：纯函数逻辑与框架无关，AI 转换准确率接近 100%
- **表单/表格页面**：CRUD 页面模式固定，AI 可基于模板批量生成

AI 无法替代的任务：
- **业务逻辑验证**：需要人工对照后端 API 文档确认行为正确性
- **边界情况处理**：权限判断、错误处理等需要人工审查
- **集成测试**：需要连接真实后端验证
- **LogicFlow 集成**：需要适配 React 版本的 LogicFlow（目前 base_vue 用的是 Vue 版）

### 方案选择建议

| 条件 | 推荐方案 |
|------|---------|
| 团队有 React/TypeScript 经验，追求长期质量 | 方案二（React 重写） |
| 需要快速上线，资源有限 | 方案一（iframe 集成）作为过渡 |
| 产品处于快速迭代期，需求变化频繁 | 方案一先行，稳定后再考虑方案二 |
| 有明确的技术统一规划 | 方案二，借助 AI 降低重写成本 |

**综合建议**：如果团队能接受约 3-4 周（借助 AI）的重写周期，方案二是更优解——它彻底消除技术债务，获得完整的 TypeScript 类型安全、统一的组件体系和更好的长期维护性。方案一适合作为临时过渡方案，但 iframe 的技术边界和双框架维护成本会长期存在。

---

## 九、方案二合并后的首屏加载分析与优化

### 9.1 合并后首屏加载量变化

**结论：首屏加载量会显著增大，但可通过分包策略控制在合理范围内。**

#### 当前两个应用的依赖体积（pnpm store 实测）

| 依赖 | base_vue | preview | 合并后 | 说明 |
|------|---------|---------|--------|------|
| ant-design-vue | 90 MB | - | 废弃 | 用 antd React 版替代 |
| antd (React) | - | ~50 MB | ~50 MB | 保留 |
| monaco-editor | 85 MB | - | 85 MB | 需迁移到 React 版 |
| @logicflow/core + extension | 14 MB | - | 14 MB | 需迁移到 React 版 |
| codemirror 5.x | 3.5 MB | - | 3.5 MB | 可考虑升级到 6.x |
| md-editor-v3 | 0.7 MB | - | 废弃 | 用 React 版 Markdown 编辑器替代 |
| lexical (富文本) | - | ~10 MB | ~10 MB | preview 已有 |
| @xyflow/react (流程图) | - | ~5 MB | ~5 MB | preview 已有 |
| react + react-dom | - | ~3 MB | ~3 MB | 保留 |
| @shenbi/* 编辑器插件 | - | ~20 MB | ~20 MB | 保留 |

**合并后新增的主要体积**：monaco-editor（85MB）+ logicflow（14MB）+ codemirror（3.5MB）≈ **102 MB 未压缩**，gzip 后约 **15-20 MB**。

#### 当前问题（两个应用都存在）

- **base_vue**：23 个页面组件全部静态 import，无任何懒加载；无 manualChunks 配置
- **preview**：11 个编辑器插件全部静态 import；无 manualChunks 配置
- **两者都没有做代码分割**，所有代码打包进主 bundle

---

### 9.2 分包与按需加载策略

合并后的应用分为两个功能域，用户通常只使用其中一个：
- **管理后台用户**：使用系统管理、资源管理、应用管理，不需要编辑器插件
- **开发者用户**：使用页面编辑器，不需要系统管理功能

因此核心策略是：**让两个功能域的代码互不影响首屏加载**。

#### 策略一：路由级懒加载（最高优先级）

React Router 的动态 import 实现路由级代码分割，每个路由对应一个独立 chunk，只在访问时加载：

```typescript
// router.tsx
const routes = [
  // 管理后台路由 - 懒加载
  {
    path: '/system',
    lazy: () => import('./pages/system/layout'),
    children: [
      { path: 'unit', lazy: () => import('./pages/system/unit') },
      { path: 'user', lazy: () => import('./pages/system/user') },
      { path: 'role', lazy: () => import('./pages/system/role') },
      // ...
    ]
  },
  {
    path: '/resource',
    lazy: () => import('./pages/resource/layout'),
    children: [
      { path: 'database', lazy: () => import('./pages/resource/database') },
      { path: 'dict', lazy: () => import('./pages/resource/dict') },
    ]
  },
  // 编辑器路由 - 懒加载（最重要）
  {
    path: '/app/:applicationId/develop',
    lazy: () => import('./pages/app/develop'),  // 编辑器入口，按需加载
  },
]
```

**效果**：用户访问登录页时，不加载任何管理后台或编辑器代码。

#### 策略二：编辑器插件动态加载

将 preview 的插件注册从静态 import 改为动态 import，只在编辑器页面初始化时加载：

```typescript
// preview-plugin-registry.tsx - 改为动态加载
export async function createPluginRegistrations(context) {
  const plugins = await Promise.all([
    import('@shenbi/editor-plugin-setter').then(m => m.createSetterPlugin()),
    import('@shenbi/editor-plugin-page-canvas').then(m => m.createPageCanvasPlugin()),
    // AI 插件按需加载
    context.featureFlags.aiEnabled
      ? import('@shenbi/editor-plugin-ai-chat').then(m => m.createAIChatPlugin())
      : null,
    // GitLab 同步按需加载
    context.featureFlags.shellMode && context.featureFlags.gitlabSync
      ? import('@shenbi/editor-plugin-gitlab-sync').then(m => m.createGitLabSyncPlugin())
      : null,
  ]);
  return plugins.filter(Boolean);
}
```

**效果**：管理后台用户永远不加载编辑器插件代码（约 20 MB）。

#### 策略三：大型库独立分包（Vite manualChunks）

```typescript
// vite.config.ts
build: {
  rollupOptions: {
    output: {
      manualChunks: {
        // 框架基础（首屏必须加载）
        'vendor-react': ['react', 'react-dom', 'react-router-dom'],
        'vendor-antd': ['antd', '@ant-design/icons'],

        // 编辑器核心（进入编辑器时加载）
        'editor-core': ['@shenbi/editor-core', '@shenbi/schema', '@shenbi/engine'],
        'editor-ui': ['@shenbi/editor-ui'],

        // 大型编辑器库（按需加载）
        'monaco-editor': ['monaco-editor'],          // ~15MB gzip后
        'logicflow': ['@logicflow/core', '@logicflow/extension'],  // ~3MB gzip后
        'lexical': ['lexical', '@lexical/react'],    // ~2MB gzip后
        'xyflow': ['@xyflow/react'],                 // ~1MB gzip后

        // 编辑器插件（进入编辑器时加载）
        'plugin-ai': ['@shenbi/editor-plugin-ai-chat', '@shenbi/editor-plugin-ai-chat-agent'],
        'plugin-canvas': ['@shenbi/editor-plugin-page-canvas'],
        'plugin-database': ['@shenbi/editor-plugin-database-er'],
        'plugin-gateway': ['@shenbi/editor-plugin-gateway'],
        'plugin-gitlab': ['@shenbi/editor-plugin-gitlab-sync'],

        // 工具库（共享）
        'vendor-utils': ['axios', 'dayjs', 'lodash', 'crypto-js'],
      }
    }
  }
}
```

#### 策略四：Monaco Editor Worker 异步加载

Monaco Editor 是体积最大的依赖（~15MB gzip），必须单独处理：

```typescript
// 使用 vite-plugin-monaco-editor 或手动配置 worker
import { defineConfig } from 'vite';
import monacoEditorPlugin from 'vite-plugin-monaco-editor';

export default defineConfig({
  plugins: [
    monacoEditorPlugin({
      languageWorkers: ['editorWorkerService', 'typescript', 'json', 'css'],
    }),
  ],
});
```

Monaco 的 worker 文件会被单独输出，浏览器按需加载对应语言的 worker。

#### 策略五：预加载（Prefetch/Preload）

用户进入应用开发页面时，提前预加载编辑器资源，不阻塞当前页面：

```typescript
// 用户进入 /app/:id 路由时，预加载编辑器 chunk
// React Router loader 中触发
export async function appLoader({ params }) {
  // 预加载编辑器相关 chunk（不等待完成）
  import('./pages/app/develop');  // 触发预加载
  import('@shenbi/editor-core');

  // 正常加载应用数据
  return fetchAppInfo(params.applicationId);
}
```

也可以在 HTML 中配置 `<link rel="prefetch">` 提示浏览器预加载关键 chunk。

---

### 9.3 优化后的加载分层

```
用户访问 /login（首屏）
├── 必须加载（~500KB gzip）
│   ├── react + react-dom + react-router
│   ├── antd（仅登录页用到的组件，tree-shaking 后）
│   └── 登录页组件代码
│
用户进入 /system/user（管理后台）
├── 按需加载（~1-2MB gzip）
│   ├── 系统管理路由 chunk
│   ├── 用户管理页面 chunk
│   └── vendor-utils（axios、dayjs 等）
│
用户进入 /app/:id/develop（编辑器）
├── 按需加载（~8-12MB gzip，分多个 chunk 并行加载）
│   ├── editor-core chunk
│   ├── editor-ui chunk
│   ├── plugin-canvas chunk
│   ├── plugin-ai chunk（如启用）
│   └── monaco-editor chunk（代码编辑器页面才加载）
│
用户进入 /resource/database（数据库设计）
├── 按需加载（~3MB gzip）
│   ├── database 页面 chunk
│   └── logicflow chunk（数据编排页面才加载）
```

---

### 9.4 其他优化手段

#### HTTP/2 多路复用
将大 bundle 拆分为多个小 chunk 后，HTTP/2 可以并行加载，比 HTTP/1.1 的串行加载快 3-5 倍。配合 CDN 缓存，二次访问时大部分 chunk 直接命中缓存。

#### Tree Shaking
Ant Design 6.x 支持完整的 tree shaking，只打包实际使用的组件。登录页只用到 `Form`、`Input`、`Button` 等少数组件，不会把整个 antd 打包进首屏。

#### 服务端渲染（SSR）/ 静态预渲染
对登录页、应用列表等静态内容做预渲染，用户首次访问直接看到 HTML 内容，不需要等待 JS 执行。适合 Next.js 或 Vite SSR 方案。

#### 资源压缩
- Brotli 压缩（比 gzip 压缩率高 15-20%）
- 图片使用 WebP/AVIF 格式
- 字体子集化（只包含中文常用字符）

---

### 9.5 优化效果预估

| 场景 | 优化前（合并后无优化） | 优化后 |
|------|---------------------|--------|
| 首屏（登录页） | ~20MB gzip | ~500KB gzip |
| 管理后台首页 | ~20MB gzip | ~2MB gzip |
| 编辑器首次打开 | ~20MB gzip | ~10MB gzip（分多个 chunk 并行） |
| 编辑器二次打开 | ~20MB gzip | ~0（全部命中缓存） |
| 首屏 TTI（Time to Interactive） | ~8-15秒（慢网络） | ~1-2秒 |

**关键结论**：合并后如果不做任何优化，首屏加载量会从约 5MB 增加到 20MB+，用户体验会明显变差。但通过路由懒加载 + 插件动态加载 + manualChunks 分包这三个核心策略，可以将首屏控制在 500KB 以内，与优化前的单独应用相当，甚至更好。
