# Locode当前总体架构

更新2026-10-14。范围为当前代码与现行领域合同，候选设计和验收限制见各领域backlog。测试和历史部署记录不自动证明当前所有环境都已运行该版本。

## 1. 平台定位

Locode以租户topUnit、应用applicationId和业务模块moduleId组织业务；以workspace稳定对象与目录组织设计文件；页面、数据表、API和流程由可编辑描述保存，再经各自发布与执行引擎运行。开发助手服务于需求、工件设计和开发验证，应用业务助手服务于已发布业务，Java保持业务执行与鉴权权威。

```mermaid
flowchart TB
  User[开发者 / 业务用户 / 外部Agent]
  IDE[IDE编辑器宿主与领域插件]
  App[应用门户与业务页面]
  AI[开发Runtime / MCP / 业务Agent编排]
  API[主Spring Boot API]
  Domains[系统 / 应用 / 资源 / 页面 / DDE / 工作流]
  Store[平台库 / Redis / 文件存储 / 可选ES]
  Data[授权应用数据服务]
  Agent[独立定时任务与JobRun执行代理]
  User --> IDE & App & AI
  IDE & App & AI --> API
  API --> Domains
  Domains --> Store & Data
  Agent --> Store & Domains
```

## 2. 分层与进程

| 层次 | 当前实现 | 职责与边界 |
| --- | --- | --- |
| 前端设计/运行 | locode-www，React/TypeScript/Vite，apps与packages | schema/engine、editor-core/ui、editor-plugin-api及领域插件；包README维护包接口 |
| 主API | locode-background-apis，/apis | 聚合领域控制器、认证、应用与资源服务 |
| 核心领域 | locode-platform-core | PO/DAO/Manager、DDE/工作流/资源执行与应用版本 |
| 适配契约 | locode-platform-adaptor | DDE图、业务操作、文件/响应跨域合同 |
| 定时任务 | locode-timed-task-agent | Quartz、JobRun PENDING轮询/CAS执行，控制面与agent共享平台库 |
| Node Agent API | vendor/claude-lib/apps/web-api | 模型/工具/会话编排，不替代Java业务鉴权 |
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
| 本体 | ontology模型、对象/动作/绑定与来源 | 领域批准/发布快照与运行索引 | [ontology](../../ontology/README.md) |

页面和API发布将草稿复制为正式记录，流程保留正版本定义，表发布执行DDL并同步正式元数据；生命周期并非单一通用版本模型。页面PO定义字段为JSONObject，归档保留语义/null和源码字符串，不重写已冻结Git/ZIP字节。

## 5. 领域功能与实现

| 领域 | 功能与实现方式 | 首读文档 |
| --- | --- | --- |
| system | 登录、企业目录、租户/组织/角色、M2M/PAT；Filter+Session/JWT+CertificateFilter/服务断言 | [系统架构](../../system/Description/architecture.md) |
| application | 应用/模块、workspace、研发问题/日志、Git/快照/归档/导入恢复/发布；统一写事务与revision/generation/回执 | [应用架构](../../application/Description/architecture.md) |
| resource | DataService、ER共享草稿、三方结构、元数据/字典/规则、资源事务/连接池 | [资源架构](../../resource/Description/architecture.md) |
| page | Schema组件/上下文、ActionChain、PC/移动/React、草稿发布与运行 | [页面架构](../../page/Description/architecture.md) |
| dde | Gateway图与算子注册、API元数据、strict SQL/数据范围、JobRun、集成治理工具 | [DDE架构](../../dde/Description/architecture.md) |
| workflow | 定义版本、实例/节点、审批宏、超时/重试、业务绑定和投影；发布使用数据库行锁 | [工作流架构](../../workflow/Description/architecture.md) |
| ontology | 业务语义、诊断、工件绑定/生成/漂移，独立运行时与收益范围见backlog | [本体架构](../../ontology/Description/architecture.md) |
| frontend | 宿主、PluginContext贡献、命令/历史、VFS客户端、预览、跨包i18n/UI/性能 | [前端架构](../../frontend/Description/architecture.md) |
| shenbi | 开发任务编排、来源/上下文投影、Skills、委派、恢复、分层验收 | [ShenBi](../../shenbi/README.md) |
| mcp | 外部开发stdio工具、连接、工件stage/commit及原生回执 | [MCP](../../mcp/README.md) |
| business-assistant | 应用内AgentBubble问答/导航/查询/待办/补参/办理/统计；Node编排、Java授权执行 | [业务助手](../../business-assistant/README.md) |
| im | 当前共享消息/会话、应用与编辑器IM入口、后端数据 | [IM](../../im/README.md) |
| sop | 过程/skill协作与试点建议，当前不按旧计划宣称已实现完整SOP产品 | [SOP](../../sop/README.md) |
| operations | 配置、构建、启动、部署、日志/监控与故障恢复 | [运维](../../operations/README.md) |
| guides/product | 任务指南、当前能力介绍与展示材料；不作为底层格式真源 | [指南](../../guides/README.md)、[产品](../../product/README.md) |

DDE运行链路为动态路由/调试/定时 → RunOptApiImpl → BizOptFlowImpl → 注册算子 → 数据源/领域服务 → DataOptResult/日志。算子清单、Gateway合同、fixture与AI描述四源门禁在schema/contracts/gateway维护，文档不另维护数量全集。

JobRun使用PENDING/RUNNING/终态及CAS/dedupeKey，支持依赖barrier、backfill、断点重试与协作取消；普通DDE jobControl不提供pause/resume。基础数据迁移有自己隔离的任务控制机制。治理事实由被研发项目库承载，平台不内置完整业务中台。

## 6. AI的四条相关链路

外部locode-mcp与浏览器ShenBi Runtime都是开发助手入口，共用工件合同但传输/宿主不同；DDE `/dde/meta/mcp-tools`是按授权发现已发布业务API的HTTP元数据，控制器不是stdio Server；AgentBubble使用应用内Runtime和Java业务接口，不另设外部业务MCP。

业务能力按用户/租户/应用动态发现，浏览器缓存是可重建授权视图，Node按需重验，Java执行最终鉴权。全发布页面、菜单推荐与任务参数各自核定，不因接入助手统一收紧匿名公开页面或本人一次性页的不同用途。

ShenBi B01–B15与I01–I06已有当期收口/部署证据，strict全场景和公司/本机样例分母仍独立。业务助手原P系列实现/覆盖也单独说明；不由一次API POST、Mock或构建通过推断所有真实业务场景完成。见 [工具治理](tool-governance.md) 与对应领域testing/backlog。

## 7. 文档与运行资产

仓库document只保存说明/阅读示例。运行Schema、bootstrap、部署SQL、Skills、自动化fixture和校验工具归代码位置；生产、构建和测试不依赖文档目录。根README → 模块README → 对应合同/开发 → 代码/测试 → backlog是渐进检索路径。
