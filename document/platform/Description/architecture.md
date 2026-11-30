# Locode AI 版总体架构

本文介绍 Locode AI 版（内部代号 ShenBi 平台）的当前架构。各领域文档记录相应的实现合同、验收范围和遗留工作。

## 四大基础模块与统一入口

Locode 的产品首页 `/home` 按文档中心、模板中心、领域中心、研发中心的顺序提供导航。四个模块在本地共用 **5173** 的 Web 入口，服务端业务统一由 **8080** 的 Java 主 API 承载。**3100** 是独立的 ShenBi Agent 引擎，处理模型会话、编排和工具调用。部署时可通过同一域名反向代理这些请求。[前端架构](../../frontend/Description/architecture.md) · [服务与端口](../../operations/Description/architecture.md)

| 基础模块 | 5173 页面 | 用户在这里完成的工作 |
| --- | --- | --- |
| 文档中心 | `/documents/` | 阅读平台指南和研发合同。站点直接提供构建好的文档，登录态等动态信息沿用平台 Java 接口。 |
| 模板中心 | `/template` | 浏览和维护经审核的应用模板，在有权限的目标项目导入模板。[模板中心](../../template/README.md) |
| 领域中心 | `/specialty` | 访客可按行业、业务、来源地区和有效期查阅已发布知识。维护角色与模板中心一致，可编修、删除草稿和直接发布。第二期接入项目资料提交与审核、ShenBi 生成。[领域中心功能说明](../../domain-knowledge/Description/product.md) |
| 研发中心 | `/admin`，从项目进入 `/ide?id=…` | 选择项目、编辑和发布工件。Java 校验项目权限并持久化工件，使用开发助手时调用 ShenBi 引擎。[应用研发指南](../../app-development/README.md) |

```mermaid
flowchart TB
  Home["平台首页 /home · 5173"]
  Home --> Docs["文档中心 /documents/"]
  Home --> Templates["模板中心 /template"]
  Home --> Specialty["领域中心 /specialty"]
  Home --> Dev["研发中心 /admin · /ide"]
  Java["Java 主 API · 8080"]
  Docs -. "登录态等动态请求" .-> Java
  Templates --> Java
  Dev --> Java
  Specialty --> Java
  Dev -. "使用开发助手" .-> ShenBi["ShenBi Agent 引擎 · 3100"]
  ShenBi -->|"按权限调用工具"| Java
  External["外部 Agent · 本机 stdio MCP"] -->|"领域知识工具"| Java
```

文档、模板、领域三个中心复用同一套公共页眉和页脚。页眉用下划线标识当前中心，页脚在窗口底部显示南大先腾与乐扣标识、ICP备案链接、版权和咨询热线。页脚换行时正文为其预留相应空间。构建参数 `VITE_SHOW_BRAND_FOOTER=false` 可关闭品牌页脚。[共享门户布局](../../../locode-www/apps/documents/src/portal-layout.ts)

领域中心前端源码归入 `locode-www/specialty/`，由现有 Web 宿主加载。Java 业务归入 `locode-platform-core` 的 `net.locode.platform.specialty` 包，由 `locode-background-apis` 启动。领域知识归平台全局所有，访客可直接浏览已发布的版本。维护使用具名平台身份，向知识库提交的项目材料在二期按来源项目权限提取。

## 1. 平台定位

Locode以租户topUnit、应用applicationId和业务模块moduleId组织业务；以workspace稳定对象与目录组织设计文件；页面、数据表、API和流程由可编辑描述保存，再经各自发布与执行引擎运行。开发助手服务于需求、工件设计和开发验证，应用业务助手服务于已发布业务，Java保持业务执行与鉴权权威。

```mermaid
flowchart TB
  Dev[应用开发者] --> IDE[IDE 设计器与 ShenBi 开发助手]
  External[外部开发 Agent] --> MCP[locode-mcp]
  User[业务用户] --> App[应用框架与业务页签]
  App --> Bubble[页内或框架内 AgentBubble]
  Bubble --> Node[业务助手 Node 编排]
  API[主Spring Boot API]
  Domains[系统 / 应用 / 资源 / 页面 / DDE / 工作流 / IM]
  Store[平台库 / Redis / 文件存储 / 可选ES]
  Data[授权应用数据服务]
  Agent[独立定时任务与JobRun执行代理]
  IDE & MCP & App & Node --> API
  API --> Domains
  Domains --> Store & Data
  Agent --> Store & Domains
```

## 2. 分层与进程

| 层次 | 当前实现 | 职责与边界 |
| --- | --- | --- |
| 前端设计/运行 | locode-www，React/TypeScript/Vite，含 Web 宿主、共享包及 specialty 模块 | schema/engine、editor-core/ui、editor-plugin-api及领域插件；包README维护包接口 |
| 移动原生宿主 | `apps/mobile-shell`，React Native / Expo | 原生登录和菜单，WebView 打开 H5 设计稿预览。宿主、页面类型与验收范围见[前端架构](../../frontend/Description/architecture.md)。 |
| 主API | locode-background-apis，/apis | 聚合领域控制器、认证、应用与资源服务 |
| 核心领域 | locode-platform-core | PO/DAO/Manager、DDE/工作流/资源执行与应用版本 |
| 适配契约 | locode-platform-adaptor | DDE图、业务操作、文件/响应跨域合同 |
| 定时任务 | locode-timed-task-agent | Quartz、JobRun PENDING轮询/CAS执行，控制面与agent共享平台库 |
| Node Agent API | `locode-www/vendor/claude-lib/apps/web-api` | 为业务助手编排模型、工具与会话。正式业务调用和私人会话持久化分别由 Java 相应领域处理 |
| 外部CLI | locode-mcp | 独立stdio开发MCP，HTTP调用Java；Shell只配置与显示连接 |

平台库、Redis、文件服务及租户数据服务分别管理；定时任务agent不等于LLM Agent。部署、参数和服务启停见 [operations](../../operations/README.md)。

## 3. 租户、应用与权限

topUnit是共享平台服务中的逻辑租户键；是否一租户一物理数据源由资源配置决定，不能由字段推断。UserUnit成员、角色/组角色、应用归属、ApplicationResources R/W、控制器/服务断言、API操作权限和DDE数据范围共同形成隔离。

业务模块组织菜单可见权限、API、业务日志、流程上下文与数据范围；workspace组织文件目录与remoteId。移动文件不会修改模块或授予权限。M是模块/菜单授权，A是API调用授权，查询与保存均须限定类型和真实对象归属。

新应用只初始化通用业务模块，读取使用现有唯一C模块原生ID。应用/模块支持32字符合同；文档/节点/资源/工件ID各有自身合同，不存在“所有工件统一12位ID”。

详细边界见 [system](../../system/README.md)、[application合同](../../application/Description/contracts.md)、[平台权限](permission-model.md)。

## 4. 工件、发布与执行

| 工件 | 设计载体 | 发布/运行 | 领域说明 |
| --- | --- | --- | --- |
| 数据表/资源 | TableStruct共享草稿、tableDesign文档与ER V2来源/布局 | 物理DDL、MetaTable/Column/Relation、发布日志 | [resource](../../resource/README.md) |
| 页面 | PageDraft，PC/移动/React正文与PageSchema | PageDefine，前端engine/React/mobile运行 | [page](../../page/README.md) |
| 业务API | OptApiDraft，dataOptDescJson/extProps/schemaProps | OptApiInfo、动态路由、RunOptApi/BizOptFlow | [dde](../../dde/README.md) |
| 工作流 | FlowInfo版本0与模块上下文 | 正版本定义、FlowInstance/节点实例、审批服务 | [workflow](../../workflow/README.md) |
| 业务本体（可选） | `.ontology.json` 模型记录对象、关系、动作与需求来源，供开发助手读取 | 本体发布追加模型快照、重建依赖索引。所生成的业务工件各自发布、授权和运行 | [业务本体](../../ontology/README.md) |

页面和API发布将草稿复制为正式记录，流程保留正版本定义，表发布执行DDL并同步正式元数据；生命周期并非单一通用版本模型。页面PO定义字段为JSONObject，归档保留语义/null和源码字符串，不重写已冻结Git/ZIP字节。

## 5. 领域功能与实现

| 领域 | 功能与实现方式 | 首读文档 |
| --- | --- | --- |
| system | 登录、企业目录、租户/组织/角色、M2M/PAT；Filter+Session/JWT+CertificateFilter/服务断言 | [系统架构](../../system/Description/architecture.md) |
| application | 管理应用、模块、workspace 与工件发布恢复。运行宿主负责框架选择、正式业务页签和临时补参页签 | [应用架构](../../application/Description/architecture.md) · [业务助手框架](../../application/Description/access-and-runtime.md#业务助手框架试用版) |
| resource | DataService、ER共享草稿、三方结构、元数据/字典/规则、资源事务/连接池 | [资源架构](../../resource/Description/architecture.md) |
| page | Schema组件/上下文、ActionChain、PC/移动/React、草稿发布与运行 | [页面架构](../../page/Description/architecture.md) |
| dde | Gateway图与算子注册、API元数据、strict SQL/数据范围、JobRun、集成治理工具 | [DDE架构](../../dde/Description/architecture.md) |
| workflow | 定义版本、实例/节点、审批宏、超时/重试、业务绑定和投影；发布使用数据库行锁 | [工作流架构](../../workflow/Description/architecture.md) |
| ontology | 可视化业务建模、草稿和发布快照、共享诊断，按需核对工件关联并为 Agent 提供生成上下文 | [业务本体](../../ontology/README.md) |
| specialty | 全局知识的公开检索、候选维护与直接发布。Web 和外部 MCP 共用 Java 领域服务，已发行知识写入专用 Git 仓库 | [领域知识库](../../domain-knowledge/README.md) · [运行与授权](../../domain-knowledge/Description/operations.md) |
| frontend | 宿主、PluginContext贡献、命令/历史、VFS客户端、预览、跨包i18n/UI/性能 | [前端架构](../../frontend/Description/architecture.md) |
| file | 管理文件库和目录，提供文件上传、读取、静态资源引用和目录 ZIP | [文件合同](../../file/Description/contracts.md) |
| shenbi | 开发任务编排、来源/上下文投影、Skills、委派、恢复、分层验收 | [ShenBi](../../shenbi/README.md) |
| mcp | 外部开发stdio工具、连接、工件stage/commit及原生回执 | [MCP](../../mcp/README.md) |
| business-assistant | AgentBubble 发现正式能力，按页面契约生成带参导航卡，按 API 契约查询、展示统计或确认办理 | [业务助手](../../business-assistant/README.md) |
| im | 管理应用和编辑器的共享消息，以及按应用、租户和所有者隔离的业务助手私人会话 | [IM](../../im/README.md) · [业务助手私人会话](../../im/Description/contracts.md#业务助手私人会话) |
| sop | SOP 指导编写普通 Markdown 研发计划。明确委托后，ShenBi 可在 IDE 打开期间连续开发，刷新或中断后由用户明确继续 | [普通研发计划与 SOP 指导](../../app-development/sop/README.md) |
| operations | 配置、构建、启动、部署、日志/监控与故障恢复 | [运维](../../operations/README.md) |

DDE运行链路为动态路由/调试/定时 → RunOptApiImpl → BizOptFlowImpl → 注册算子 → 数据源/领域服务 → DataOptResult/日志。后端注册、Gateway合同与可执行fixture三源门禁在schema/contracts/gateway维护；AI引用从合同生成，文档不另维护数量全集。

JobRun使用PENDING/RUNNING/终态及CAS/dedupeKey，支持依赖barrier、backfill、断点重试与协作取消；DDE jobControl不提供pause/resume。治理事实由被研发项目库承载，平台不内置完整业务中台。

## 6. AI的四条相关链路

IDE 内的 ShenBi 和外部 stdio MCP 面向应用开发。开发者在相应领域发布工件后，应用内 AgentBubble 才能从正式目录发现页面或 API。DDE 的 HTTP 元数据入口负责 API 发现，实际请求的访问权和数据范围由 Java 核验。发布页面、菜单推荐和本人待办各有自己的发现规则。[工具治理与能力边界](tool-governance.md)

开发对话从浏览器项目库恢复。业务用户的对话从 Java IM 恢复，右侧页签和未发送输入则由应用宿主管理。跨入口排查从[两类助手与资料归属](tool-governance.md#两类助手与资料归属)进入。现行能力、现场验收与下一步建议分别见[业务助手验证记录](../../business-assistant/Description/testing.md)和[能力建设方案](../../business-assistant/process/capability-plan.md)。

## 7. 文档与运行资产

按任务操作可从[任务指南](../../app-development/README.md)进入对应领域。向他人介绍平台可查[产品材料](../../product/README.md)。选择建模与研发方法、讨论是否引入规格驱动开发，可查[研发方法](../../methods/README.md)。

仓库document只保存说明/阅读示例。运行Schema、bootstrap、部署SQL、Skills、自动化fixture和校验工具归代码位置；生产、构建和测试不依赖文档目录。根README → 模块README → 对应合同/开发 → 代码/测试 → backlog是渐进检索路径。
