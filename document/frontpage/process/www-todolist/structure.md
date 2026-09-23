# locode-www 前端目录规划

> 2026-09-22 归档说明：本文是历史目录规划，当前目录及启动规则以仓库 README 和 AGENTS.md 为准。旧独立 `apps/im`（5180）及专属测试已删除；现有 IM 由 applications、编辑器 IM 插件及共享 `packages/im` 承载。下文旧门户目录和集成方案仅保留作历史记录。

> 版本：1.0 | 日期：2026-04-14
> 本文档为最高级别总体规划，其他子文档（ImDevPlan.md、reconsitution.md）中的目录方案以本文档为准。

---

## 一、现状梳理

### 当前目录

```
locode-www/
├── packages/
│   ├── base/              # [废弃] React 版管理后台，忽略
│   ├── base_vue/          # [有效] Vue 3 管理后台（@locode/base）
│   ├── materials/         # 物料类型定义（空壳，早期阶段）
│   ├── ai-agents/         # AI Agent 相关包
│   ├── ai-contracts/      # AI 合约包
│   ├── editor-core/       # 编辑器核心（@shenbi/editor-core）
│   ├── editor-plugins/    # 编辑器插件集合（@shenbi/editor-plugin-*）
│   ├── editor-ui/         # 编辑器 UI 组件（@shenbi/editor-ui）
│   ├── engine/            # 运行时引擎（@shenbi/engine）
│   ├── expression-input/  # 表达式输入组件
│   ├── i18n/              # 国际化（@shenbi/i18n）
│   └── schema/            # Schema 类型定义（@shenbi/schema）
└── apps/
    ├── preview/           # 低代码页面编辑器（@shenbi/preview）
    ├── locode-shell/      # 主壳应用（@shenbi/locode-shell）
    └── ai-api/            # AI API 应用
```

### 问题

1. `packages/base_vue/` 是 Vue 3 技术栈，与其他所有包（React 19 + TS）异构，长期维护成本高
2. `packages/base/`（废弃）占用目录，造成混乱
3. IM 应用尚未创建，缺少明确的落地位置
4. Flutter 壳代码不在 locode-www 中，需要明确其与前端的关系
5. `materials/` 是空壳，定位不清晰

---

## 二、规划原则

1. **技术栈统一**：所有新建应用统一使用 React 19 + TypeScript + Vite + Tailwind CSS 4 + Ant Design 6
2. **职责清晰**：`apps/` 放可独立运行的应用，`packages/` 放被多个应用共享的库
3. **移动端策略**：Flutter 原生壳 + H5 内嵌，H5 部分（IM、低代码运行时页面）在 locode-www 中开发
4. **渐进迁移**：base_vue 不立即废弃，新建 admin 应用逐步替代，两者并行运行直到迁移完成

---

## 三、目标目录结构

```
locode-www/
│
├── apps/                          # 可独立运行的应用
│   ├── admin/                     # [新建] 管理后台（React 19 重写，替代 base_vue）
│   │   ├── src/
│   │   ├── index.html
│   │   ├── vite.config.ts
│   │   ├── tsconfig.json
│   │   └── package.json           # @locode/admin
│   │
│   ├── im/                        # [新建] IM 即时通讯（PC + 移动端 H5）
│   │   ├── src/
│   │   ├── index.html
│   │   ├── vite.config.ts
│   │   ├── tsconfig.json
│   │   └── package.json           # @locode/im
│   │
│   ├── preview/                   # [保留] 低代码页面编辑器（@shenbi/preview）
│   ├── locode-shell/              # [保留] 主壳应用（@shenbi/locode-shell）
│   └── ai-api/                    # [保留] AI API 应用
│
├── packages/                      # 共享库（被多个 apps 依赖）
│   │
│   ├── # ── 编辑器核心（@shenbi/* 系列）──
│   ├── schema/                    # Schema 类型定义
│   ├── engine/                    # 运行时引擎
│   ├── editor-core/               # 编辑器核心
│   ├── editor-ui/                 # 编辑器 UI 组件
│   ├── editor-plugins/            # 编辑器插件集合
│   ├── i18n/                      # 国际化
│   ├── expression-input/          # 表达式输入组件
│   ├── ai-agents/                 # AI Agent 包
│   ├── ai-contracts/              # AI 合约包
│   │
│   ├── # ── 平台公共库（@locode/* 系列）──
│   ├── ui/                        # [新建] 平台通用 UI 组件（admin + im 共享）
│   │   └── package.json           # @locode/ui
│   │
│   ├── api-client/                # [新建] 平台 REST API 封装（admin + im 共享）
│   │   └── package.json           # @locode/api-client
│   │
│   └── materials/                 # [保留] 物料类型定义（待完善）
│
├── legacy/                        # [迁移过渡] 待废弃的旧代码
│   └── base_vue/                  # Vue 3 管理后台（迁移完成后删除）
│
├── flutter/                       # [新建] Flutter 移动端壳代码（或独立仓库）
│   └── README.md                  # 说明：Flutter 壳与 H5 的集成方式
│
├── pnpm-workspace.yaml
├── package.json
├── tsconfig.base.json
├── .eslintrc.js
├── .prettierrc
└── .husky/
```

---

## 四、各部分说明

### 4.1 apps/admin — 管理后台（新建）

- 对应 `reconsitution.md` 中的方案二：React 19 + TypeScript 重写 base_vue
- 技术栈：React 19 + TypeScript + Vite 6 + Tailwind CSS 4 + Ant Design 6 + React Router 7
- 包名：`@locode/admin`
- 功能：系统管理、资源管理、应用管理、应用开发入口（内嵌 preview 编辑器）
- 与 preview 的集成：通过 iframe + postMessage，或直接路由跳转（同域）
- 详细研发计划：见 `adminRebuildPlan.md`
- 约束：重构过程中 `packages/base_vue/` 全程只读不修改，新老版本并行运行，迁移验证完成后再移入 `legacy/`

### 4.2 apps/im — IM 即时通讯（新建）

- 技术栈：React 19 + TypeScript + Vite 6 + Tailwind CSS 4 + Ant Design 6 + Zustand
- 包名：`@locode/im`
- 运行环境：PC 浏览器（嵌入 admin）+ Flutter WebView（移动端）
- Flutter 集成：JavascriptChannel 注入 token/userCode
- 详细研发计划：见 `ImDevPlan.md`

**im 应用内部目录：**

```
apps/im/src/
├── api/           # REST API 封装（/im/message、/im/group）
├── ws/            # WebSocket STOMP 客户端
├── store/         # Zustand 全局状态（会话列表、未读数、在线状态）
├── components/    # 通用组件（MessageBubble、MessageInput、MessageList）
├── renderers/     # 消息内容渲染器（text/markdown/image/file/audio/video/form）
├── pages/
│   ├── ConversationList/   # 会话列表
│   ├── ChatWindow/         # 聊天窗口
│   └── GroupManage/        # 群组管理
├── hooks/         # useImClient、useMessages
├── types/         # im.ts 类型定义
├── App.tsx
└── main.tsx
```

### 4.3 apps/preview — 低代码页面编辑器（保留）

- 现有代码不变，技术方案不变
- 包名：`@shenbi/preview`
- 是平台核心，基于 Agent 的低代码研发平台

### 4.4 packages/ui — 平台通用 UI（新建）

- admin 和 im 共享的 UI 组件
- 包名：`@locode/ui`
- 内容：布局组件、用户头像、通用选择器（用户选择、机构选择等）

### 4.5 packages/api-client — 平台 API 封装（新建）

- admin 和 im 共享的后端 API 封装
- 包名：`@locode/api-client`
- 内容：Axios 封装、认证拦截器、系统 API（用户、组织、权限等）

### 4.6 legacy/base_vue — 过渡期保留

- 迁移期间与 admin 并行运行
- admin 功能验证完成后，逐模块停用 base_vue 对应功能
- 全部迁移完成后，整个 legacy/ 目录删除

### 4.7 Flutter 壳代码

- 移动端策略：Flutter 原生壳 + WebView 内嵌 H5
- H5 内嵌的两类页面：
  1. **低代码运行时页面**：由 preview 编译输出的应用页面
  2. **IM 页面**：`apps/im` 构建产物
- Flutter 代码建议独立仓库管理；若放在 locode-www，则置于 `flutter/` 目录
- 与 H5 的通信协议：JavascriptChannel（`FlutterBridge`）

---

## 五、包名规范

| 命名空间 | 用途 | 示例 |
|---|---|---|
| `@locode/*` | 平台业务应用和共享库 | `@locode/admin`、`@locode/im`、`@locode/ui`、`@locode/api-client` |
| `@shenbi/*` | 编辑器核心生态 | `@shenbi/preview`、`@shenbi/editor-core`、`@shenbi/engine` |

---

## 六、迁移路径

```
阶段 0（当前）
  packages/base_vue/  ←── 唯一有效管理后台
  apps/preview/       ←── 编辑器

阶段 1（IM 开发）
  apps/im/            ←── 新建，独立开发
  packages/base_vue/  ←── 继续维护

阶段 2（admin 重建）
  apps/admin/         ←── 新建，逐模块重写 base_vue 功能
  legacy/base_vue/    ←── 移入 legacy，只读参考
  apps/im/            ←── 嵌入 admin 侧边栏

阶段 3（清理）
  legacy/base_vue/    ←── 删除
  packages/base/      ←── 删除（已废弃）
```

---

## 七、对子文档的修订说明

### ImDevPlan.md 修订

原文档（第 3 节）中 IM 应用路径为 `locode-www/apps/im`，**与本规划一致，无需修改**。

### adminRebuid.md 修订

原文档分析了两种合并方案，本规划采用**方案二（React 重写）**，但调整了落地路径：
- 重写产物放入 `apps/admin/`（而非合并进 preview）
- admin 与 preview 保持独立应用，通过 iframe 或路由集成
- 共享逻辑抽取到 `packages/ui/` 和 `packages/api-client/`
