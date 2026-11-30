# Locode IDE 文档

欢迎来到 **乐扣 Locode 企业级全栈研发平台** 官方文档中心。本文档基于当前版本 IDE 实际工作区与运行时架构编写，覆盖**可视化页面设计（PC / 移动 / React 代码页）**、**接口与数据作业编排（Gateway / DDE）**、**多模式审批工作流**、**数据库 ER 与业务本体建模**、**权限与行级数据范围**、**AI 智能研发助手与 MCP 协议**以及**运行期应用业务助手**。

![Locode IDE 工作台全景：文件树、上下文栏、设计画布、检查器与 AI 智能助手](/screenshots/ide-shell/ai-agents-panel.png)

## 五大栏目阅读路线

可以从左侧目录打开任意栏目，也可以按以下顺序阅读。

- **[快速开始](./quick-start/)**。注册并登录，选择租户和应用，再完成第一张页面的编辑、保存和调试。
- **[项目实战](./guide/zero-to-one/)**：端到端实机录屏教程——基于真实工程《库存管理系统（`TestOnt01`）》与《移动端壳测试（`Pntkpkaw`）》，用内置 `ShenBi Max` 与外部 MCP 完成双端交付并打包独立 Android APK。
- **[操作指南](./guide/ide-overview.md)**：最完整的日常研发手册，覆盖全部编辑器画布、配置管理中心、三大典型企业场景与全界面面板速查。
- **[深入理解](./deep/)**：面向架构师与高阶开发者，剖析六类工件 Schema、插件化宿主边界、本地 VFS 缓存与云端 Git/发布同步机制。
- **[常见问题](./faq.md)**：汇总界面布局隐藏、审批变量失效、草稿与发布差异、权限隔离与联调日志排查等高频问答。

---

## 按研发目标快速直达

### 一、从 0 到 1 完整项目实战（强烈推荐）

如果您希望完整体验如何**以内置 ShenBi 智能体与外部 MCP 作为主力构建者**，从空白立项一路做到双端页面与手机独立安装包交付，请直接进入全新实战系列：

- **[项目实战（全 7 步）](./guide/zero-to-one/)**：基于租户「测试与演示」真实应用《库存管理系统（`TestOnt01`）》与《移动端壳测试（`Pntkpkaw`）》实机录制，串联 **新建应用与 Locode MCP 向导 → SRS 分栏与重设计计划 → 21 对象业务本体与物理表 ER → 11 节点 Gateway 接口与 S/O/W/L/F 审批流 → PC（`1200×800`）与移动端（`375×667`）页面设计 → 角色权限矩阵与发布中心/Git → `@shenbi/mobile-shell` 原生混合壳与一键打包 Android Release APK**。

---

### 二、日常构建四层核心工件

| 您的研发目标                                           | 推荐阅读入口                                                                                                  | 涉及核心工件 / 工作台                       |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| **熟悉顶部栏、7 大活动栏、布局开关与快捷键**           | [IDE 整体操作](./guide/ide-overview.md)                                                                       | 全局壳层、项目切换器、面板显隐条            |
| **搭建桌面管理页、移动端 H5 或 React 代码页**          | [页面设计器](./guide/page-designer.md) · [移动端与 React 页面](./guide/page-designer/multi-surface.md)        | `.page.json` / `.mobile.json` / `.page.tsx` |
| **编排在线 CRUD 接口、SQL 聚合、加解密与调试**         | [接口编排（Gateway）](./guide/api-gateway.md)                                                                 | `.api.json` 可视化节点画布                  |
| **设计数据库 ER 表结构、主外键与发布 DDL**             | [数据库与数据模型](./guide/database-modeling.md)                                                              | `.db.json` ER 画布与数据库资源中心          |
| **统一领域业务对象、关联基数、状态机与动作契约**       | [业务本体建模](./guide/ontology-modeling.md)                                                                  | `.ontology.json` 业务本体工作台             |
| **管理业务枚举字典、角色权限、菜单树与行级数据范围**   | [配置与管理](./guide/admin-tools.md) · [权限管理](./guide/admin-tools/permission.md)                          | 左侧活动栏 `配置与管理`                     |
| **用 AI 智能助手提效，或用外部 Claude/Codex 接入 MCP** | [AI 研发助手与 MCP](./guide/ai-agents-mcp.md)                                                                 | 右侧 `AI 智能助手` + 顶部栏 `>_ 接入 MCP`   |
| **追踪迭代任务、查看接口分步日志与提交 Git 发布**      | [运行监控与团队协作](./guide/collaboration-monitoring.md) · [版本与发布](./reference/activity-bar/release.md) | `任务` / `运行与监控` / `版本与发布（Git）` |

---

### 三、三大企业级典型场景深度指南（重点推荐）

针对企业数字化项目中最复杂的三类架构课题，文档中心提供了结合底层契约与实际画布操作的专题实战指南：

1. **[五种典型的审批流程](./guide/scenarios/approval-workflows.md)**
   深入拆解零扩表三层审批架构，手把手演示 **`S` 并行会签**、**`O` 并行或签**、**`W` 并行票决**、**`L` 逐层审批** 与 **`F` 动态自由链（后加签）** 五种模式，辨析前加签 `addPreNode` 与后加签差异，详解同人自动去重 `dedup`、四种拒绝策略、一键生成办理页及 `_approveResult_<nodeCode>` 持久变量规范。
2. **[数据集成与治理实战](./guide/scenarios/data-governance.md)**
   详解 **全表分页同步 / 水位窗口增量同步 / 受控 DDL** 三大离线模板、跨进程 `F_DDE_JOB_RUN` CAS 调度协议与四个作业控制 Hub 算子、`schemaInspect` 有界元数据探查、`sqlAnalyze` SQL 表级血缘与递归影响分析，以及 `check + stat + results:error` 可阻断下游的数据质量门禁。
3. **[应用业务助手架构与契约](./guide/scenarios/business-assistant.md)**
   解析 `AgentBubble` 浏览器层 + Node 意图核验层 + Java 鉴权执行层三层运行链，指导开发者如何配置页面 `paramsSchema` 单次预填契约与接口 `extProps` / `x-agent.execution.effect` 读写副作用声明，打造零越权、带 `formDraft` 确认草稿的对话式业务办理体验。

---

## 阅读约定

- 文档中的所有按钮名称、页签标题（如右侧检查器的 **`属性 / 事件 / 高级 / 样式`**）均与当前 IDE 中文界面严格保持一致。
- 建议初次上手的开发者先花 10 分钟通读 **[新手入门闭环](./quick-start/)**，随后结合手头任务查阅对应的 **[操作指南](./guide/ide-overview.md)** 与 **典型场景**。
