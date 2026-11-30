# Locode AI 版文档中心

Locode AI 版（内部代号 ShenBi）把应用设计、AI 辅助研发和业务运行放在同一平台。开发者可以和 ShenBi 开发助手一起设计表、页面、Gateway API 和工作流，在对应设计器中修改和验证，再按各工件的规则发布。应用上线后，业务用户通过应用页面或业务助手使用已授权的业务能力。

## 从这里开始

| 我想做什么 | 从哪里读 |
| --- | --- |
| 第一次认识平台 | 先读[平台介绍](product/overview.md)，再看[总体架构](platform/Description/architecture.md)中的分层、工件和执行引擎。 |
| 区分 ShenBi 开发助手、应用内业务助手、助手框架和聊天记录 | 从[两类助手与资料归属](platform/Description/tool-governance.md#两类助手与资料归属)按问题找到权威文档。要讨论业务助手的下一步，读[能力建设方案](business-assistant/process/capability-plan.md)。 |
| 用平台开发一个应用 | 从[应用研发指南](app-development/README.md)选择资源、数据库、接口、页面或工作流操作。需要和 ShenBi 约定分工、审核与测试时，读[研发计划与 SOP](app-development/sop/README.md)。 |
| 从需求理清业务对象、状态与动作 | 看[业务本体](ontology/README.md)，了解可选的建模工件如何给开发助手提供需求上下文。比较建模、计划和规格驱动开发的用途，读[研发方法](methods/README.md)。 |
| 修改平台或诊断问题 | 用下表找到所属领域。在该领域 README 中选择现行合同、源码和对应的验证记录。跨工件的问题从[工件生命周期](platform/Description/artifact-lifecycle.md)查起。 |
| 制订下一步开发计划 | 按问题来源选读[前期遗留工作](blueprint/process/legacy-improvement-plan.md)、[竞品能力改进](blueprint/process/competitive-capability-plan.md)或 [SDD 能力补齐](methods/process/sdd-capability-plan.md)。[行动总览](blueprint/Description/direction.md)列出上一轮验收状态和共同约定。 |
| 比较产品方向或评估投入 | 从[产品定位与研发方向研究](blueprint/README.md)进入行业资料、平台对标、[战略取舍](blueprint/Description/strategy.md)和六个演进假设，再用[改进清单](unimplemented.md)核对实际缺口和既有决定。 |

## 平台能力按领域查阅

| 领域 | 要查的内容 |
| --- | --- |
| [平台架构](platform/README.md) | 跨工件身份、依赖、权限、发布与恢复 |
| [身份与组织](system/README.md) | 登录、租户、机构、角色、SSO、M2M 和 PAT |
| [应用与工作区](application/README.md) | 应用、业务模块、workspace、Git、版本与发布，以及运行端助手框架和业务页签 |
| [模板中心](template/README.md) | 应用模板申请、审核、Git 同步、浏览和跨项目导入 |
| [数据资源](resource/README.md) | 数据服务、ER、表草稿与元数据、DDL、字典、规则和事务 |
| [页面](page/README.md) | PageSchema、ActionChain、PC / 移动 / React 页面、草稿和运行 |
| [接口与数据编排](dde/README.md) | Gateway、DDE 算子、SQL、数据范围、JobRun 和数据集成 |
| [工作流](workflow/README.md) | 流程定义与实例、业务绑定、审批、待办和流水 |
| [业务本体](ontology/README.md) | 模型编辑、对象与动作、生成上下文、诊断和快照 |
| [全局领域知识库](domain-knowledge/README.md) | `/specialty` 匿名检索、成条标准、数据结构与存储、外部 MCP 维护，以及二期项目贡献与 ShenBi 接入设计 |
| [编辑器与前端](frontend/README.md) | IDE 宿主、插件协议、VFS 客户端、预览与国际化 |
| [文件](file/README.md) | 上传、读取、静态资源、文件库和目录 ZIP |
| [开发助手](shenbi/README.md) | ShenBi 在 IDE 中的上下文、Skills、工件交付、开发会话恢复与评测 |
| [外部开发工具](mcp/README.md) | 外部 Agent 通过 stdio MCP 连接平台、暂存和提交工件 |
| [应用业务助手](business-assistant/README.md) | AgentBubble 的已发布能力发现、带参开页、查询、待办、补参与确认办理 |
| [消息与会话](im/README.md) | 应用和编辑器中的 IM、共享消息和通知，以及业务助手私人会话的持久化与读取 |
| [部署与运维](operations/README.md) | 环境配置、构建、服务启停、代理、部署和故障恢复 |

## 如何判断一项能力的状态

现行行为查所属领域的合同和源码，实际跑通过的场景查该领域的验证记录及其范围。研究方案、试点计划和[产品展示材料](product/README.md)各有用途，其中提到的目标须有对应实现才能列入当前能力。跨领域规划从[未实现事项](unimplemented.md)进入，详细决策和进度由各领域维护。文档归属、证据与更新方式见[目录维护规则](platform/Description/documentation-structure.md)。

需要追溯此次整理的范围、代码核对点、归档件与链接检查结果时，参阅[全目录复核记录](platform/process/documentation-review-20261110.md)。
