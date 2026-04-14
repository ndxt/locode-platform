# 前端应用合并重构分析

## 背景

当前 locode-www 存在两个独立前端应用：

- **应用一** `packages/base_vue/`：Vue 3 低代码平台管理后台（`@locode/base`）
- **应用二** `apps/preview/`：React 19 低代码页面编辑器（`@shenbi/preview`）

两者通过 `window.open()` 松散集成，用户体验割裂。base_vue 中 `page.vue`、`dde.vue`、`flow.vue` 通过硬编码 URL 打开 preview：

```javascript
window.open(`https://cloud.centit.com/locode/shenbi/?mode=shell`)
```

preview 通过 URL 参数接收上下文（`?id=appId&unit=topUnit&token=accessToken&resourceType=page&fileId=pageId`）。**两者无任何代码共享，认证 token 通过 URL 参数传递，存在安全隐患。**

本文档分析两种合并方案的可行性、优缺点、工作量及性能影响。

---

## 一、两个应用的技术架构区别

### 框架与技术栈

| 维度 | base_vue（应用一） | preview（应用二） |
|------|-------------------|------------------|
| 框架 | Vue 3.5 + Options/Composition API | React 19 + TypeScript |
| UI 库 | Ant Design Vue 4.2 | Ant Design 6.3（React 版） |
| 状态管理 | Vuex 4（集中式 store） | React Hooks（分散式，无全局 store） |
| 路由 | Vue Router 4（Hash 模式，多级嵌套路由） | 无路由库，基于 URL 参数 |
| 样式 | Less 4 | Tailwind CSS 4 |
| HTTP | Axios（统一拦截器，Token 自动刷新） | 原生 fetch |
| 持久化 | localStorage（`locode2_store`） | IndexedDB + localStorage |
| 测试 | 无 | Vitest 单元测试 + Playwright E2E |
| 构建 | Vite 7，无代码分割，所有页面静态 import | Vite 6，无代码分割，所有插件静态 import |

### 职责定位

- **base_vue**：平台管理控制台，负责系统/资源/应用的 CRUD 管理
- **preview**：页面编辑器与运行时，负责 PageSchema 可视化编辑、AI 生成、GitLab 同步

### 现有问题

两个应用**目前都没有做任何代码分割**：
- base_vue：23 个页面组件全部静态 import，无 manualChunks 配置
- preview：11 个编辑器插件全部静态 import，无 manualChunks 配置

---

## 二、合并可行性与优缺点对比

### 可行性依据

1. 两者都通过同一套后端 API（`/apis/*`）通信
2. 认证机制相同（`x-auth-token` header）
3. 用户数据结构相同（topUnit、tenantRole）
4. preview 已有 `PreviewLocodeHost` 组件专门处理 Locode 后端集成

### 主要挑战

1. **框架异构**：Vue 3 vs React 19，无法直接共享组件
2. **依赖体积**：preview 依赖 13 个 `@shenbi/*` 包，体积庞大
3. **大型库冲突**：base_vue 有 monaco-editor（85MB）、logicflow（14MB）、codemirror（3.5MB），合并后需迁移
4. **状态管理模式不同**：Vuex 集中式 vs React Hooks 分散式

### 合并的共同收益（两种方案均可获得）

| 收益 | 说明 |
|------|------|
| 统一认证 | 消除 URL 传递 token 的安全隐患 |
| 无缝导航 | 从管理后台直接进入编辑器，无新窗口跳转 |
| 共享用户上下文 | topUnit、appInfo 等无需重复传递 |
| 统一部署 | 一个服务地址，简化运维 |
| 统一主题 | 可共享深色/浅色主题配置 |

---

## 三、合并方案一：iframe 集成

### 方案描述

保留两个应用的独立技术栈，以 base_vue 为宿主，将 preview 从新窗口改为内嵌 iframe，通过 postMessage 协议传递认证和上下文信息。

理由：
- 避免框架混用（Vue + React 混用复杂度高）
- preview 已有 iframe 渲染模式（`renderMode: 'iframe'`）
- 两个应用可独立部署和更新

### 实施步骤

**阶段一：统一认证（1-2天）**

修改 base_vue 跳转逻辑（`page.vue`、`dde.vue`、`flow.vue`）：
- 从硬编码 URL 改为环境变量 `VITE_EDITOR_URL`
- 改用 postMessage 传递认证信息，不再通过 URL 传 token

实现 postMessage 通信协议：
- base_vue → preview：`{ type: 'auth', token, topUnit, applicationId, fileId }`
- preview → base_vue：`{ type: 'ready' }` / `{ type: 'saved', fileId }` / `{ type: 'error', message }`

关键文件：
- `packages/base_vue/src/pages/app/develop/page.vue`
- `packages/base_vue/src/pages/app/develop/dde.vue`
- `packages/base_vue/src/pages/app/develop/flow.vue`
- `apps/preview/src/locode/LocodeLoginDialog.tsx`
- `apps/preview/src/App.tsx`（`PreviewLocodeHost` 组件）

**阶段二：iframe 内嵌集成（2-3天）**

新建 `packages/base_vue/src/components/EditorFrame.vue`，封装 iframe 加载、通信、全屏切换逻辑，替换三个页面中的 `window.open()`。配置 preview 的 iframe 嵌入策略（`X-Frame-Options` / `Content-Security-Policy`）。

**阶段三：统一部署（1天）**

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

开发环境：`VITE_EDITOR_URL=http://localhost:5174`，生产环境：`VITE_EDITOR_URL=/locode/shenbi/`

**阶段四：按需加载优化（2-3天）**

iframe 延迟加载——仅在用户点击"打开编辑器"时才设置 src：

```vue
<template>
  <iframe v-if="editorVisible" :src="editorUrl" />
  <button v-else @click="editorVisible = true">打开编辑器</button>
</template>
```

用户进入应用开发页面时，通过 prefetch 预加载 preview 关键 chunk：

```javascript
router.beforeEach((to) => {
  if (to.name === 'app') {
    const link = document.createElement('link');
    link.rel = 'prefetch';
    link.href = '/locode/shenbi/assets/editor-core.js';
    document.head.appendChild(link);
  }
});
```

对 preview 配置 manualChunks 分包：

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

---

## 四、合并方案二：React 19 + TypeScript 重写管理后台

### 核心约束

> **`packages/base_vue/` 在整个重构过程中保持只读，不做任何修改。**
>
> - 新版本重构到 `apps/admin/`，与 `packages/base_vue/` 完全独立，互不干扰
> - 两个版本可同时启动运行，便于功能对照、视觉比对和回归验证
> - `packages/base_vue/` 作为"黄金参考"：功能基准 + 视觉参考 + 接口行为参考
> - 迁移完成并验证通过后，再将 `packages/base_vue/` 整体移入 `legacy/`（此操作在重构计划末尾单独执行）

### 方案描述

以 `apps/preview/` 的技术栈（React 19 + TypeScript + Ant Design 6.3 + Tailwind CSS 4 + Vite 6）为基础，在 `apps/admin/` 中重新实现管理后台的全部功能，`packages/base_vue/` 全程保持不变、可独立运行。

**目标产物**：`apps/admin/`，一个独立的 React 应用，包含原 base_vue 的所有管理后台功能，与 preview 编辑器通过路由集成。`packages/base_vue/` 全程不变，两者并行可用。

### 需要重写的功能清单

| 模块 | 文件数 | 主要功能 |
|------|--------|---------|
| 认证 | 3 | 登录（含租户选择/LDAP）、注册、找回密码 |
| 个人设置 | 7 | 信息/密码/手机/邮箱/登录名/登录记录 |
| 系统管理 | 30+ | 机构、用户、角色、租户、日志、日历、部门、移动App |
| 资源管理 | 20+ | 数据库表设计、数据字典、校验规则、权限表达式 |
| 数据编排 | 10+ | LogicFlow 可视化流程编排 |
| 应用管理 | 5 | 应用列表、分配 |
| 应用开发 | 30+ | 设计、开发（页面/DDE/工作流）、设置、回收站 |
| 通用组件 | 15 | Form/Table/Modal/Upload/选择器等 |
| API 层 | 37 | 全部后端接口封装（TypeScript 类型化） |
| 工具函数 | 3 | 缓存/加密/树操作/日期等 |

**总计**：约 175+ 个文件需要用 React/TypeScript 重写。

### 首屏加载分析

**合并后新增的主要依赖体积（pnpm store 实测）：**

| 依赖 | 原所在 | 合并后处理 | 未压缩体积 |
|------|--------|-----------|-----------|
| monaco-editor | base_vue | 迁移到 React 版 | 85 MB |
| @logicflow/core + extension | base_vue | 迁移到 React 版 | 14 MB |
| codemirror 5.x | base_vue | 可升级到 6.x | 3.5 MB |
| ant-design-vue | base_vue | 废弃，用 antd 替代 | - |
| antd (React) | preview | 保留 | ~50 MB |
| lexical (富文本) | preview | 保留 | ~10 MB |
| @xyflow/react | preview | 保留 | ~5 MB |
| @shenbi/* 编辑器插件 | preview | 保留 | ~20 MB |

**如果不做任何优化**，合并后首屏加载量从约 5MB 增加到 20MB+，TTI 在慢网络下可达 8-15 秒，用户体验会明显变差。

### 按需加载优化方案

合并后的应用分为两个功能域，用户通常只使用其中一个：
- **管理后台用户**：使用系统管理、资源管理，不需要编辑器插件
- **开发者用户**：使用页面编辑器，不需要系统管理功能

核心策略：**让两个功能域的代码互不影响首屏加载**。

**策略一：路由级懒加载（最高优先级）**

React Router 动态 import，每个路由对应独立 chunk，只在访问时加载：

```typescript
const routes = [
  {
    path: '/system',
    lazy: () => import('./pages/system/layout'),
    children: [
      { path: 'unit', lazy: () => import('./pages/system/unit') },
      { path: 'user', lazy: () => import('./pages/system/user') },
      { path: 'role', lazy: () => import('./pages/system/role') },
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
  // 编辑器路由——必须懒加载
  {
    path: '/app/:applicationId/develop',
    lazy: () => import('./pages/app/develop'),
  },
]
```

效果：用户访问登录页时，不加载任何管理后台或编辑器代码。

**策略二：编辑器插件动态加载**

将 11 个静态 import 的插件改为动态 import，只在编辑器初始化时加载：

```typescript
export async function createPluginRegistrations(context) {
  const plugins = await Promise.all([
    import('@shenbi/editor-plugin-setter').then(m => m.createSetterPlugin()),
    import('@shenbi/editor-plugin-page-canvas').then(m => m.createPageCanvasPlugin()),
    context.featureFlags.aiEnabled
      ? import('@shenbi/editor-plugin-ai-chat').then(m => m.createAIChatPlugin())
      : null,
    context.featureFlags.shellMode && context.featureFlags.gitlabSync
      ? import('@shenbi/editor-plugin-gitlab-sync').then(m => m.createGitLabSyncPlugin())
      : null,
  ]);
  return plugins.filter(Boolean);
}
```

效果：管理后台用户永远不加载编辑器插件代码（约 20MB）。

**策略三：Vite manualChunks 分包**

```typescript
build: {
  rollupOptions: {
    output: {
      manualChunks: {
        'vendor-react': ['react', 'react-dom', 'react-router-dom'],
        'vendor-antd': ['antd', '@ant-design/icons'],
        'editor-core': ['@shenbi/editor-core', '@shenbi/schema', '@shenbi/engine'],
        'editor-ui': ['@shenbi/editor-ui'],
        'monaco-editor': ['monaco-editor'],
        'logicflow': ['@logicflow/core', '@logicflow/extension'],
        'lexical': ['lexical', '@lexical/react'],
        'xyflow': ['@xyflow/react'],
        'plugin-ai': ['@shenbi/editor-plugin-ai-chat', '@shenbi/editor-plugin-ai-chat-agent'],
        'plugin-canvas': ['@shenbi/editor-plugin-page-canvas'],
        'plugin-database': ['@shenbi/editor-plugin-database-er'],
        'plugin-gateway': ['@shenbi/editor-plugin-gateway'],
        'plugin-gitlab': ['@shenbi/editor-plugin-gitlab-sync'],
        'vendor-utils': ['axios', 'dayjs', 'lodash', 'crypto-js'],
      }
    }
  }
}
```

**策略四：Monaco Editor Worker 异步加载**

Monaco Editor 是体积最大的依赖（~15MB gzip），通过 `vite-plugin-monaco-editor` 让语言 worker 按需加载：

```typescript
import monacoEditorPlugin from 'vite-plugin-monaco-editor';
export default defineConfig({
  plugins: [
    monacoEditorPlugin({
      languageWorkers: ['editorWorkerService', 'typescript', 'json', 'css'],
    }),
  ],
});
```

**策略五：Prefetch 预加载**

用户进入应用开发页面时，提前预加载编辑器资源，不阻塞当前页面：

```typescript
export async function appLoader({ params }) {
  import('./pages/app/develop');   // 触发预加载，不等待
  import('@shenbi/editor-core');
  return fetchAppInfo(params.applicationId);
}
```

**策略六：其他优化**

- **Tree Shaking**：Ant Design 6.x 支持完整 tree shaking，登录页只打包 Form/Input/Button 等少数组件
- **HTTP/2 多路复用**：多个小 chunk 并行加载，比单一大 bundle 快 3-5 倍
- **Brotli 压缩**：比 gzip 压缩率高 15-20%
- **CDN 缓存**：chunk 文件名含 hash，二次访问直接命中缓存

### 优化后的加载分层

```
用户访问 /login（首屏）
├── 必须加载（~500KB gzip）
│   ├── react + react-dom + react-router
│   ├── antd（tree-shaking 后仅登录页组件）
│   └── 登录页组件代码

用户进入 /system/user（管理后台）
├── 按需加载（~1-2MB gzip）
│   ├── 系统管理路由 chunk
│   ├── 用户管理页面 chunk
│   └── vendor-utils（axios、dayjs 等）

用户进入 /app/:id/develop（编辑器）
├── 按需加载（~8-12MB gzip，多 chunk 并行）
│   ├── editor-core / editor-ui chunk
│   ├── plugin-canvas / plugin-ai chunk
│   └── monaco-editor chunk（代码编辑器才加载）

用户进入 /resource/database（数据库设计）
├── 按需加载（~3MB gzip）
│   ├── database 页面 chunk
│   └── logicflow chunk（数据编排才加载）
```

### 优化效果预估

| 场景 | 无优化（合并后） | 优化后 |
|------|----------------|--------|
| 首屏（登录页） | ~20MB gzip | ~500KB gzip |
| 管理后台首页 | ~20MB gzip | ~2MB gzip |
| 编辑器首次打开 | ~20MB gzip | ~10MB gzip（多 chunk 并行） |
| 编辑器二次打开 | ~20MB gzip | ~0（全部命中缓存） |
| 首屏 TTI（慢网络） | ~8-15秒 | ~1-2秒 |

---

## 五、两个方案的优缺点对比

### 技术与体验对比

| 维度 | 现状（两个独立应用） | 方案一（iframe 集成） | 方案二（React 重写） |
|------|-------------------|---------------------|-------------------|
| 技术风险 | 无（现状维持） | 低，两个应用独立演进 | 短期高（重写过程中功能可能缺失），长期低 |
| 用户体验 | 差，新窗口跳转，需重新登录 | 比新窗口好，但 iframe 有边界感，全屏受限 | 完全无缝，管理后台与编辑器深度集成 |
| 代码复用 | 无，两套代码完全独立 | 无需重写，保留现有 Vue 代码 | 与 preview 共享组件、hooks、工具函数 |
| 认证安全 | 差，token 通过 URL 参数明文传递 | postMessage 传递 token，仍需跨应用通信 | 统一认证，无跨应用 token 传递 |
| 框架维护 | 长期维护 Vue + React 双技术栈 | 长期维护 Vue + React 双技术栈 | 统一 React + TypeScript，升级成本低 |
| TypeScript | Vue 侧是 JS，无类型安全 | Vue 侧仍是 JS，无类型安全 | 全面 TypeScript，类型安全 |
| 测试体系 | 两套测试体系（base_vue 无测试） | 两套测试体系，难以统一 | 复用 preview 的 Vitest + Playwright |
| 部署 | 两个独立服务，各自部署 | 需要 Nginx 路由配置，跨域处理 | 单一应用，部署简单 |

### 性能对比

| 场景 | 现状（两个独立应用） | 方案一（iframe 集成） | 方案二（优化后） |
|------|-------------------|---------------------|----------------|
| 管理后台首屏 | 无优化，全量加载 | 不受编辑器影响 | ~500KB gzip（路由懒加载后） |
| 编辑器首次加载 | 新窗口重新加载整个应用 | iframe 额外内存开销，两套运行时 | ~10MB gzip（多 chunk 并行，HTTP/2） |
| 编辑器二次加载 | 新窗口重新加载 | 每次新 iframe 重新加载 | ~0（chunk 缓存命中） |
| 内存占用 | 两个独立标签页，各自占用 | 高（两套 JS 运行时同时存在） | 低（单一运行时） |
| 跨应用通信延迟 | 无通信，完全割裂 | 有（postMessage 异步） | 无（同一进程内） |

### 工作量对比（借助 AI 辅助）

**方案一：**

| 阶段 | 任务 | 人工工作量 | AI 辅助后 |
|------|------|-----------|----------|
| 统一认证 | postMessage 协议设计 + 实现 | 3天 | 1天 |
| iframe 集成 | EditorFrame.vue + 3个页面改造 | 3天 | 1天 |
| 部署配置 | Nginx + CI/CD | 1天 | 0.5天 |
| 按需加载 | manualChunks + prefetch | 2天 | 1天 |
| 测试验证 | 集成测试 | 2天 | 1天 |
| **合计** | | **11天** | **4.5天** |

**方案二：**

| 模块 | 文件数 | 人工工作量 | AI 辅助后 |
|------|--------|-----------|----------|
| 项目脚手架（路由/状态/认证） | 5 | 3天 | 1天 |
| API 层（37个模块，TypeScript 类型化） | 37 | 5天 | 1天 |
| 工具函数迁移 | 3 | 2天 | 0.5天 |
| 通用组件（Form/Table/Modal 等） | 15 | 5天 | 2天 |
| 选择器组件（10+个） | 10 | 3天 | 1天 |
| 认证页面（登录/注册/找回密码） | 3 | 3天 | 1天 |
| 个人设置（6个弹窗） | 7 | 2天 | 0.5天 |
| 系统管理（10个页面+弹窗） | 30+ | 8天 | 3天 |
| 资源管理（4个页面+弹窗） | 20+ | 6天 | 2天 |
| 数据编排（LogicFlow React 版） | 10+ | 5天 | 2天 |
| 应用管理 | 5 | 2天 | 0.5天 |
| 应用开发（设计/开发/设置/回收站） | 30+ | 10天 | 3天 |
| 按需加载优化（分包/懒加载） | - | 3天 | 1天 |
| 集成测试 + bug 修复 | - | 10天 | 5天 |
| **合计** | **175+** | **67天** | **23.5天** |

**AI 辅助的关键假设：**

AI 能显著提速的任务：
- **Vue → React 组件转换**：给定 Vue SFC，AI 可直接输出等价 React TSX，准确率约 80%，人工只需审查修正
- **API 函数迁移**：Axios 调用模式固定，AI 可批量转换为 TypeScript 类型化版本
- **工具函数迁移**：纯函数逻辑与框架无关，AI 转换准确率接近 100%
- **CRUD 页面生成**：表单/表格页面模式固定，AI 可基于模板批量生成

AI 无法替代的任务：
- **业务逻辑验证**：需要人工对照后端 API 文档确认行为正确性
- **边界情况处理**：权限判断、错误处理等需要人工审查
- **集成测试**：需要连接真实后端验证
- **LogicFlow React 版适配**：base_vue 用的是 Vue 版，需要适配 React 版本

### 综合对比与选择建议

| 对比维度 | 现状（两个独立应用） | 方案一（iframe 集成） | 方案二（React 重写） |
|---------|-------------------|---------------------|-------------------|
| 工作量 | 0（无需改动） | 小（AI 辅助约 4.5天） | 大（AI 辅助约 23.5天） |
| 长期维护成本 | 高（双框架 + 安全隐患） | 高（双框架） | 低（单框架） |
| 用户体验上限 | 低（新窗口割裂） | 中（iframe 边界） | 高（完全集成） |
| 首屏性能 | 无优化 | 两个应用互不影响 | 优化后与方案一相当 |
| 认证安全 | 差（URL 传 token） | 中（postMessage） | 好（统一认证） |
| 技术债务 | 持续积累 | 持续积累 | 一次性清偿 |
| 适合场景 | 不建议长期维持 | 快速上线、资源有限 | 长期产品、追求质量 |

**综合建议**：借助 AI 能力，方案二的重写周期可压缩到约 4-5 周。如果团队能接受这个周期，方案二是更优解——彻底消除技术债务，获得完整的 TypeScript 类型安全、统一的组件体系、更好的用户体验和更低的长期维护成本。方案一适合作为临时过渡，但 iframe 的技术边界和双框架维护成本会长期存在。
