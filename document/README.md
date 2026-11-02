# Locode文档中心

按能力领域阅读当前实现、合同、代码入口、验证范围与遗留工作。仓库文档不是服务运行或自动化测试输入；Schema、SQL、Skills、夹具和工具的唯一源在对应代码目录。

## 阅读路径

1. 跨域任务先读 [总体架构](platform/Description/architecture.md)。
2. 从下表进入所属模块README，再按任务阅读contracts/development/testing或专题。
3. 修改前核对文档链接的代码/资源真源；未完成事项只在模块backlog登记。

| 领域                                               | 功能与实现范围                                                         |
| -------------------------------------------------- | ---------------------------------------------------------------------- |
| [platform](platform/README.md)                     | 总体架构、跨工件模型/引用/权限/生命周期和工程规则                      |
| [system](system/README.md)                         | 登录、租户/机构/角色、企业SSO、M2M/PAT                                 |
| [application](application/README.md)               | 应用/业务模块、workspace、目录与身份、Git/版本/导入恢复/发布、问题日志 |
| [resource](resource/README.md)                     | 数据服务、ER、共享表草稿、元数据、字典/规则、权限表达式和资源事务      |
| [page](page/README.md)                             | PageSchema、上下文/动作、PC/移动/React、草稿发布和运行                 |
| [dde](dde/README.md)                               | Gateway、API/算子、SQL/数据范围、JobRun、数据集成与治理底座            |
| [workflow](workflow/README.md)                     | 定义/实例、审批、业务/页面绑定、待办/流水、可靠性                      |
| [ontology](ontology/README.md)                     | 本体模型、对象/动作/来源、绑定/生成/诊断/漂移                          |
| [frontend](frontend/README.md)                     | 编辑器宿主、插件协议、VFS客户端、预览、i18n/UI/性能                    |
| [file](file/README.md)                             | 文件上传/读取、静态资源引用、文件库与目录管理、ZIP 往返重构方案        |
| [shenbi](shenbi/README.md)                         | 开发Agent、上下文、Skills、任务/委派/恢复与分层评测                    |
| [mcp](mcp/README.md)                               | 外部开发stdio连接、工具请求/暂存/提交/回执                             |
| [business-assistant](business-assistant/README.md) | AgentBubble业务问答/导航/查询/待办/补参/办理/统计                      |
| [im](im/README.md)                                 | 当前共享消息、会话、通知与应用/编辑器IM                                |
| [sop](sop/README.md)                               | 普通 MD 计划的 SOP 指导、IDE 连续开发、本地恢复实现与试点              |
| [operations](operations/README.md)                 | 环境/配置、构建启停、代理、镜像部署、监控与恢复                        |
| [guides](guides/README.md)                         | 按任务的操作/研发阅读指南，链接领域规范                                |
| [product](product/README.md)                       | 当前介绍/展示材料，宣传文件不作研发事实真源                            |

## 按任务检索

登录/验证码/企业目录/PAT→system；应用/模块/workspace/版本/恢复→application；数据库/ER/DDL/字典/资源事务→resource；页面/ActionChain/移动/React→page；Gateway/算子/extProps/JobRun/数据治理→dde；审批/待办/实例→workflow；本体/绑定→ontology。

编辑器/PluginContext/VFS缓存/性能→frontend；开发Agent/Skills/材料/委派→shenbi；Codex外部接入/stdio/stage/commit→mcp；AgentBubble业务运行→business-assistant；服务启动/构建/代理/部署→operations。

## 维护与验证

- [统一目录与维护规则](platform/Description/documentation-structure.md)
- [本轮整理结果与验证范围](platform/Description/testing.md)

各模块 README 链接唯一 backlog；Description 只保存最终规范和说明，方案、评审、执行与验收记录写入同模块 process，并标明时间、范围及限制。当前合同、候选设计、历史验收、真实部署分别表述；公司/本机/strict/必要范围不能混算。代码目录README、AGENTS/CLAUDE/MEMORY和Skills保留自身职责，不复制到文档中心。
