# 平台架构与跨领域合同

初次了解 Locode AI 版先读[总体架构](Description/architecture.md)。一次应用研发会经过工作区、各类工件、发布引擎和业务入口。以下文档分别解释这些环节怎样衔接。

| 要解决的问题 | 从哪里读 |
| --- | --- |
| 从哪里进入文档中心、模板中心、研发中心和领域中心？5173、8080 和 3100 怎样分工？ | [四大基础模块与统一入口](Description/architecture.md#四大基础模块与统一入口) |
| 页面、表、API、流程与可选本体怎样表达业务？ | [工件模型](Description/artifact-model.md) · [跨工件依赖](Description/cross-artifact-dependencies.md) |
| 编辑器显示“已保存”后，服务端和业务用户能看到哪个版本？ | [工件生命周期](Description/artifact-lifecycle.md) · [工作区文件同步与本机备份](Description/workspace-file-sync.md) |
| 开发者、业务用户、外部工具分别以谁的身份访问？ | [权限分层](Description/permission-model.md) · [开发与业务工具边界](Description/tool-governance.md) |
| IDE 开发对话、业务助手私人会话、右侧页签和未发送输入各归谁管？ | [两类助手与资料归属](Description/tool-governance.md#两类助手与资料归属)按使用入口指向 ShenBi、业务助手、IM 和应用框架的现行合同。 |
| Max、Mini、专用子代理、外部 Agent、手机端和应用内助手各自承担什么？ | [平台中的智能助手和协作角色](Description/tool-governance.md#平台中的智能助手和协作角色) |
| 业务助手已经能做什么，哪些场景需要现场验收或评审？ | [业务助手能力建设方案](../business-assistant/process/capability-plan.md) · [领域待办](../business-assistant/backlog.md) |
| 一次登录同时打开多个租户的应用，请求里的 `topUnit` 从哪里取？ | [应用请求的租户上下文](Description/permission-model.md#应用请求的租户上下文) |
| 8890 的页面怎样取得当前应用，浏览器保存了哪些用户信息和设置？ | [应用运行时上下文与浏览器本地存储](Description/application-runtime-storage.md) |
| 同一用户同时打开不同租户的应用，admin、IDE、业务助手和 ShenBi 应怎样隔离本地数据？ | [现有存储与分步隔离方案](Description/browser-storage-isolation.md) |
| 修改平台后，哪些结果需要验证？ | [工程约定](Description/development.md) · [跨领域验证](Description/testing.md) |
| 怎样维护文档、选择下一项改进？ | [文档归属规则](Description/documentation-structure.md) · [跨领域待办](backlog.md) · [全平台改进清单](../unimplemented.md) |

领域自己的行为与代码入口从[文档中心](../README.md)查阅。历史文档迁移与本次全目录核对分别见[2026-10-14](process/documentation-review-20261014.md)和[2026-11-10](process/documentation-review-20261110.md)的记录。
