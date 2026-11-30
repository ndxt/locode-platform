# 前端分层与应用装配

所属领域：frontend。范围：React 前端与跨包编辑器架构。状态：当前实现。
分层说明核验于 2026-10-14，移动应用壳入口于 2026-11-10 对照源码补充。代码真源：[前端工作区](../../../locode-www/README.md)、[AppShell](../../../locode-www/packages/editor-ui/src/ui/AppShell.tsx)、[插件协议](../../../locode-www/packages/editor-plugins/api/src/index.ts)。

## 应用边界

| 应用 | 职责 | 主要入口 |
| --- | --- | --- |
| preview | 编辑器工作台、场景和隔离集成测试；默认本地 IndexedDB 与示例数据 | [App.tsx](../../../locode-www/apps/preview/src/App.tsx) |
| locode-shell | 登录、租户/应用上下文、原生 Locode VFS、草稿同步；复用 PreviewShellApp | [App.tsx](../../../locode-www/apps/locode-shell/src/App.tsx)、[宿主适配](../../../locode-www/apps/locode-shell/src/locode/useLocodePreviewHost.tsx) |
| applications | 已发布应用的业务运行门户、移动页缓存与业务助手 | [App.tsx](../../../locode-www/apps/applications/src/App.tsx) |
| documents | 研发和使用说明展示；其 Markdown 站点属于文档工具 | [目录](../../../locode-www/apps/documents) |
| mobile-shell | Expo 原生登录、会话恢复与菜单；WebView 带应用与页面身份打开 H5 设计稿（`__locodePreview=draft`） | [移动壳](../../../locode-www/apps/mobile-shell/App.tsx)、[页面 URL 构造](../../../locode-www/apps/mobile-shell/src/page-url.ts) |
| mobile-agent | 保留的 Expo 手机开发助手客户端，IDE 配对入口已移除 | [客户端与 relay](mobile-agent.md) |

现代前端为 React、TypeScript、Vite 与 pnpm workspace。依赖版本以 package.json、锁文件和工程 AGENTS 为准。旧 base/base_vue、admin 和独立 apps/im 已删除；IM 由 applications、编辑器 IM 插件和 packages/im 共享承载。

## 分层

| 层 | 所有者 | 允许承担的内容 |
| --- | --- | --- |
| 描述合同 | schema | PageSchema、动作、上下文与组件契约；无 React 宿主状态 |
| 页面执行 | engine | 编译、resolver、runtime、渲染、动作与数据源 |
| 编辑域 | editor-core | 文档会话、历史、命令、树 patch、TabManager、VFS adapter |
| 协议 | editor-plugins/api | PluginContext、manifest、contribution、宿主 accessor |
| 宿主 | editor-ui | 扩展点容器、命令与快捷键调度、布局、文档桥接 |
| 业务插件 | editor-plugins/* | Files、Setter、Gateway、Flow、ER、AI、版本及领域工作台 |
| 应用组合 | apps/* | 环境/认证/业务上下文、插件集合、runtime adapter、入口路由 |

纯 Schema patch 放 editor-core；插件协议只定义在 api；业务逻辑放所属插件；应用只组合。Preview 的场景宿主通过 useScenarioSession/useEditorHostBridge 等共享 hooks 接入，允许保留 demo 配置与应用适配，不把“薄宿主”误解为所有入口没有代码。

## 文档与状态链路

文件树节点定位真实 fileId，TabManager 持有标签与激活状态，DocumentSession 持有正文、持久化基线、dirty 和 revision。页面使用 page-document-provider；Gateway/Flow/JSON 等 renderer 使用 renderer-document-provider 与 CanvasRendererDocumentContext。宿主保存、撤销与关闭走同一命令链。

renderer 的临时画布编辑、host-visible 正文和持久化正文是不同阶段。实时工作副本通过 registerWorkingDocumentHandlers 接入，替换可撤销但不隐式保存或发布。关闭会释放会话与历史；切换仍打开标签保留历史。项目替换和干净重载先检查 dirty、同步队列、冲突、正在保存/生成及工作区作用域。

Locode VFS 按目录元数据加载树，正文按需加载；本地保存与远端草稿同步分开。workspace 身份与服务端版本语义见 [application](../../application/README.md)，前端并不以文件目录替代业务模块或权限归属。

## 当前界限

TabManager 当前为单一 activeTabId；没有多 pane group 的文件编辑协议。面板左右分隔不代表编辑器支持多个文件画布并行分屏。

语言切换刷新固定平台文案，保持插件、正文、dirty、撤销历史和业务 store。文件名与业务实例名称显示原文。诊断的计算/原始 store 与可见提示投影分开；当前页面和 API 静态诊断隐藏不代表停止校验，保存、解析、运行、加载和同步错误仍展示。
